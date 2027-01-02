// @vitest-environment node
import { EventEmitter } from "node:events";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { AdapterOutcome } from "./supabase/support/cli-output-adapter";
import { APPROVED_CA_PATH, type CaPreflightVerifier } from "./supabase/support/cli-ca-preflight";
import {
  isApprovedCaPath,
  isPinnedExecutablePath,
  hasExpectedMigrationInventoryAt,
  matchesExpectedMigrationVersions,
  normalizeNailUpDevApplyOutcome,
  normalizeNailUpDevDryRunOutcome,
  normalizeNailUpDevMigrationHistoryOutcome,
  normalizeNailUpDevMigration2ApplyOutcome,
  normalizeNailUpDevMigration2DryRunOutcome,
  normalizeNailUpDevMigration2HistoryOutcome,
  resolvePinnedSupabaseCliBinary,
  runNailUpDevApplyWith as runNailUpDevApplyWithImplementation,
  runNailUpDevDryRunWith as runNailUpDevDryRunWithImplementation,
  runNailUpDevMigrationHistoryWith as runNailUpDevMigrationHistoryWithImplementation,
  type StarterSpawn,
  type StarterSpawnOptions,
  type PinnedCliBinaryResolver,
} from "./supabase/support/cli-output-starter";
import type { CaptureChild, CaptureReadable } from "./supabase/support/cli-output-capture";
import { runConnectionUrlInputWith } from "./supabase/support/cli-output-stdin";

const joinText = (...parts: string[]): string => parts.join("");
const TLS_QUERY = `?sslmode=verify-full&sslrootcert=${encodeURIComponent(APPROVED_CA_PATH)}`;
const DRY_RUN_FINISHED_STDOUT = "Finished supabase db push.\n";
const SYNTHETIC_URL_BASE = joinText(
  "postgresql",
  "://",
  "synthetic%40user",
  ":",
  "synthetic%3Apass%2F73",
  "@",
  "db.heedhjdqzkfdspaufagx.supabase.co",
  ":5432/postgres",
);
const SYNTHETIC_URL = `${SYNTHETIC_URL_BASE}${TLS_QUERY}&application_name=nail-up%20test&connect_timeout=10`;
const PREPARED_SYNTHETIC_URL = `${SYNTHETIC_URL_BASE}${TLS_QUERY}&application_name=nail-up+test&connect_timeout=10`;
const SYNTHETIC_TARGET_ANNOUNCEMENT =
  "Target: custom Postgres (db.heedhjdqzkfdspaufagx.supabase.co:5432)\n";
const SYNTHETIC_PASSWORD = "synthetic-pass-73";
const acceptSyntheticCa: CaPreflightVerifier = async () => ({ ok: true });
const migrationFixtureRoot = realpathSync(
  mkdtempSync(join(tmpdir(), "nailup-cli-output-starter-")),
);
const migrationFixtureDirectory = join(migrationFixtureRoot, "migrations");
mkdirSync(migrationFixtureDirectory);
writeFileSync(
  join(migrationFixtureDirectory, "20261229135531_private_schema_and_helpers.sql"),
  "-- synthetic inventory fixture\n",
);

afterAll(() => {
  rmSync(migrationFixtureRoot, { recursive: true, force: true });
});

function runNailUpDevDryRunWith(
  connectionUrl: string,
  startChild: StarterSpawn,
  verifyCa: CaPreflightVerifier = acceptSyntheticCa,
  resolveBinary?: PinnedCliBinaryResolver,
): Promise<AdapterOutcome> {
  return runNailUpDevDryRunWithImplementation(
    connectionUrl,
    startChild,
    verifyCa,
    resolveBinary,
    migrationFixtureDirectory,
  );
}

function runNailUpDevApplyWith(
  connectionUrl: string,
  startChild: StarterSpawn,
  verifyCa: CaPreflightVerifier = acceptSyntheticCa,
  resolveBinary?: PinnedCliBinaryResolver,
): Promise<AdapterOutcome> {
  return runNailUpDevApplyWithImplementation(
    connectionUrl,
    startChild,
    verifyCa,
    resolveBinary,
    migrationFixtureDirectory,
  );
}

function runNailUpDevMigrationHistoryWith(
  connectionUrl: string,
  startChild: StarterSpawn,
  verifyCa: CaPreflightVerifier = acceptSyntheticCa,
  resolveBinary?: PinnedCliBinaryResolver,
): Promise<AdapterOutcome> {
  return runNailUpDevMigrationHistoryWithImplementation(
    connectionUrl,
    startChild,
    verifyCa,
    resolveBinary,
    migrationFixtureDirectory,
  );
}

const runWithSyntheticCa = (
  connectionUrl: string,
  startChild: StarterSpawn,
): Promise<AdapterOutcome> =>
  runNailUpDevDryRunWith(connectionUrl, startChild, acceptSyntheticCa);
const runApplyWithSyntheticCa = (
  connectionUrl: string,
  startChild: StarterSpawn,
  resolveBinary?: PinnedCliBinaryResolver,
): Promise<AdapterOutcome> =>
  runNailUpDevApplyWith(
    connectionUrl,
    startChild,
    acceptSyntheticCa,
    resolveBinary,
  );
const syntheticUrl = (host: string, suffix: string, query = TLS_QUERY): string =>
  joinText("postgresql://", "synthetic", ":", "secret", "@", host, suffix, query);

class FakeReadable extends EventEmitter implements CaptureReadable {}

class FakeChild extends EventEmitter implements CaptureChild {
  readonly stdout = new FakeReadable();
  readonly stderr = new FakeReadable();
  readonly kill = vi.fn((signal: "SIGKILL") => signal === "SIGKILL");

  close(code: number | null, signal: string | null = null): void {
    this.emit("close", code, signal);
  }
}

function bytes(value: string): Buffer {
  return Buffer.from(value, "utf8");
}

function emitClose(
  child: FakeChild,
  stdout: readonly Uint8Array[],
  stderr: readonly Uint8Array[],
  code: number | null,
  signal: string | null = null,
): void {
  queueMicrotask(() => {
    for (const chunk of stdout) child.stdout.emit("data", chunk);
    for (const chunk of stderr) child.stderr.emit("data", chunk);
    child.close(code, signal);
  });
}

function safeLine(outcome: AdapterOutcome): void {
  expect(outcome.line).toMatch(
    /^(?:ADAPTER_RESULT (?:ok:(?:applied|history-matched):20261229135531|fail:[a-z0-9-]+)|\{"ok":(?:true|false)(?:,"outcome":"(?:UP_TO_DATE|DRY_RUN_PENDING|DRY_RUN_NO_PENDING|FINISHED|LISTED)")?(?:,"versions":\[(?:"\d{14}"(?:,"\d{14}")*)?\])?(?:,"unexpected":\{"hasRoles":(?:true|false),"hasSeeds":(?:true|false),"hasVault":(?:true|false),"hasExtraMigrations":(?:true|false)\})?(?:,"reason":"(?:nonzero-exit|stdout-unrecognised|stderr-unrecognised|credential-pattern|size-exceeded|parse-error|output-withheld)")?\})$/,
  );
  expect(outcome.line).not.toContain(SYNTHETIC_URL);
  expect(outcome.line).not.toContain(SYNTHETIC_PASSWORD);
}

async function expectPreparedConnectionUrl(inputUrl: string, expectedUrl: string): Promise<void> {
  const child = new FakeChild();
  const start: StarterSpawn = vi.fn((_executable, args) => {
    expect(args).toEqual(["db", "push", "--dry-run", `--remote=${expectedUrl}`]);
    emitClose(
      child,
      [bytes(DRY_RUN_FINISHED_STDOUT)],
      [
        bytes(
          SYNTHETIC_TARGET_ANNOUNCEMENT +
            "DRY RUN: migrations will *not* be pushed to the database.\n" +
            "Would push these migrations:\n" +
            " • 20261229135531_private_schema_and_helpers.sql\n",
        ),
      ],
      0,
    );
    return child;
  });
  const resolveBinary: PinnedCliBinaryResolver = vi.fn(async () => "/synthetic/supabase");
  const outcome = await runNailUpDevDryRunWith(inputUrl, start, acceptSyntheticCa, resolveBinary);

  expect(outcome.ok).toBe(true);
  expect(start).toHaveBeenCalledTimes(1);
  expect(resolveBinary).toHaveBeenCalledTimes(1);
  safeLine(outcome);
}

describe("safe dry-run terminal result", () => {
  const successLine = JSON.stringify({
    ok: true,
    outcome: "DRY_RUN_PENDING",
    versions: ["20261229135531"],
    unexpected: {
      hasRoles: false,
      hasSeeds: false,
      hasVault: false,
      hasExtraMigrations: false,
    },
  });

  it("converts the exact internal success JSON into the fixed terminal result", () => {
    expect(
      normalizeNailUpDevDryRunOutcome({ ok: true, line: successLine, exit: 0 }),
    ).toEqual({
      ok: true,
      line: "ADAPTER_RESULT ok:dry-run-pending:20261229135531",
      exit: 0,
    });
  });

  it("converts the source-confirmed no-pending result into a fixed non-success", () => {
    const noPendingLine = JSON.stringify({
      ok: true,
      outcome: "DRY_RUN_NO_PENDING",
      versions: [],
      unexpected: {
        hasRoles: false,
        hasSeeds: false,
        hasVault: false,
        hasExtraMigrations: false,
      },
    });
    expect(
      normalizeNailUpDevDryRunOutcome({ ok: true, line: noPendingLine, exit: 0 }),
    ).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:no-pending-migrations",
      exit: 1,
    });
  });

  it("converts the observed extractor JSON failure into a fixed adapter result", () => {
    const internalFailure = JSON.stringify({ ok: false, reason: "stdout-unrecognised" });
    expect(
      normalizeNailUpDevDryRunOutcome({ ok: false, line: internalFailure, exit: 1 }),
    ).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:stdout-unrecognised",
      exit: 1,
    });
  });

  it("withholds otherwise valid internal success when any unexpected indicator is true", () => {
    const unexpected = JSON.parse(successLine);
    unexpected.unexpected.hasRoles = true;
    expect(
      normalizeNailUpDevDryRunOutcome({
        ok: true,
        line: JSON.stringify(unexpected),
        exit: 0,
      }),
    ).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:output-withheld",
      exit: 1,
    });
  });

  it("accepts a fixed adapter failure with a nonzero exit status", () => {
    const failed = {
      ok: false,
      line: "ADAPTER_RESULT fail:starter-ca-preflight",
      exit: 1,
    };
    expect(normalizeNailUpDevDryRunOutcome(failed)).toEqual(failed);
  });

  it("converts a missing result, including a startup failure before a result, to a fixed failure", () => {
    expect(normalizeNailUpDevDryRunOutcome(undefined)).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:starter-output",
      exit: 1,
    });
  });

  it.each([
    ["malformed JSON", { ok: true, line: "{not-json", exit: 0 }],
    ["unexpected JSON failure", { ok: false, line: '{"ok":false,"reason":"synthetic-private"}', exit: 1 }],
    ["missing line", { ok: true, line: "", exit: 0 }],
    ["fixed failure with embedded newline", { ok: false, line: "ADAPTER_RESULT fail:starter-target\nextra", exit: 1 }],
    ["wrong migration", {
      ok: true,
      line: JSON.stringify({
        ok: true,
        outcome: "DRY_RUN_PENDING",
        versions: ["20261229135532"],
        unexpected: { hasRoles: false, hasSeeds: false, hasVault: false, hasExtraMigrations: false },
      }),
      exit: 0,
    }],
    ["success line with failure status", { ok: true, line: successLine, exit: 1 }],
    ["failure line with success status", { ok: false, line: "ADAPTER_RESULT fail:starter-target", exit: 0 }],
    ["extra output line", { ok: true, line: `${successLine}\nextra`, exit: 0 }],
  ])("rejects %s", (_label, outcome) => {
    expect(normalizeNailUpDevDryRunOutcome(outcome)).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:starter-output",
      exit: 1,
    });
  });
});

describe("safe apply terminal result", () => {
  const successLine = JSON.stringify({
    ok: true,
    outcome: "FINISHED",
    versions: ["20261229135531"],
    unexpected: {
      hasRoles: false,
      hasSeeds: false,
      hasVault: false,
      hasExtraMigrations: false,
    },
  });

  it("converts only the exact expected applied migration into a fixed success", () => {
    expect(
      normalizeNailUpDevApplyOutcome({ ok: true, line: successLine, exit: 0 }),
    ).toEqual({
      ok: true,
      line: "ADAPTER_RESULT ok:applied:20261229135531",
      exit: 0,
    });
  });

  it("rejects dry-run results and no-pending results as apply success", () => {
    const dryRunLine = JSON.stringify({
      ...JSON.parse(successLine),
      outcome: "DRY_RUN_PENDING",
    });
    expect(
      normalizeNailUpDevApplyOutcome({ ok: true, line: dryRunLine, exit: 0 }).ok,
    ).toBe(false);

    const noPendingLine = JSON.stringify({
      ...JSON.parse(successLine),
      outcome: "UP_TO_DATE",
      versions: [],
    });
    expect(
      normalizeNailUpDevApplyOutcome({ ok: true, line: noPendingLine, exit: 0 }),
    ).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:no-pending-migrations",
      exit: 1,
    });
  });

  it.each([
    ["wrong migration", JSON.stringify({ ...JSON.parse(successLine), versions: ["20261229135532"] })],
    [
      "unexpected seed changes",
      JSON.stringify({
        ...JSON.parse(successLine),
        unexpected: { ...JSON.parse(successLine).unexpected, hasSeeds: true },
      }),
    ],
    ["success with nonzero status", successLine],
    ["malformed structured output", '{"ok":true,"outcome":"FINISHED"'],
    ["arbitrary failure reason", '{"ok":false,"reason":"synthetic-private"}'],
  ])("rejects %s", (_label, line) => {
    const exit = _label === "success with nonzero status" ? 1 : 0;
    expect(
      normalizeNailUpDevApplyOutcome({ ok: true, line, exit }),
    ).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:starter-output",
      exit: 1,
    });
  });

  it("allows only fixed redacted failure results", () => {
    expect(
      normalizeNailUpDevApplyOutcome({
        ok: false,
        line: "ADAPTER_RESULT fail:target-host",
        exit: 1,
      }),
    ).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:target-host",
      exit: 1,
    });
    expect(
      normalizeNailUpDevApplyOutcome({
        ok: false,
        line: "ADAPTER_RESULT fail:synthetic-private",
        exit: 1,
      }).line,
    ).toBe("ADAPTER_RESULT fail:starter-output");
  });
});

describe("migration 2 result normalizers", () => {
  it("accepts only the exact migration 2 success structures", () => {
    const dry = {
      ok: true,
      line: JSON.stringify({
        ok: true,
        outcome: "DRY_RUN_PENDING",
        versions: ["20270101131605"],
        unexpected: { hasRoles: false, hasSeeds: false, hasVault: false, hasExtraMigrations: false },
      }),
      exit: 0,
    };
    expect(normalizeNailUpDevMigration2DryRunOutcome(dry)).toEqual({
      ok: true,
      line: "ADAPTER_RESULT ok:dry-run-pending:20270101131605",
      exit: 0,
    });

    const apply = {
      ok: true,
      line: JSON.stringify({
        ok: true,
        outcome: "FINISHED",
        versions: ["20270101131605"],
        unexpected: { hasRoles: false, hasSeeds: false, hasVault: false, hasExtraMigrations: false },
      }),
      exit: 0,
    };
    expect(normalizeNailUpDevMigration2ApplyOutcome(apply).line).toBe(
      "ADAPTER_RESULT ok:applied:20270101131605",
    );

    const history = {
      ok: true,
      line: JSON.stringify({
        ok: true,
        outcome: "LISTED",
        versions: ["20261229135531", "20270101131605"],
        unexpected: { hasRoles: false, hasSeeds: false, hasVault: false, hasExtraMigrations: false },
      }),
      exit: 0,
    };
    expect(normalizeNailUpDevMigration2HistoryOutcome(history).line).toBe(
      "ADAPTER_RESULT ok:history-matched:20270101131605",
    );
  });

  it("rejects reordered, duplicate, missing and unexpected migration 2 outcomes", () => {
    for (const versions of [
      ["20270101131605", "20261229135531"],
      ["20270101131605", "20270101131605"],
      ["20261229135531"],
      ["20261229135531", "20270101131605", "20270101131606"],
    ]) {
      expect(normalizeNailUpDevMigration2HistoryOutcome({
        ok: true,
        line: JSON.stringify({
          ok: true,
          outcome: "LISTED",
          versions,
          unexpected: { hasRoles: false, hasSeeds: false, hasVault: false, hasExtraMigrations: false },
        }),
        exit: 0,
      }).ok).toBe(false);
    }
  });

  it("rejects role, seed, vault and extra-migration indicators for migration 2 dry-run", () => {
    for (const key of ["hasRoles", "hasSeeds", "hasVault", "hasExtraMigrations"] as const) {
      const unexpected = { hasRoles: false, hasSeeds: false, hasVault: false, hasExtraMigrations: false };
      unexpected[key] = true;
      expect(normalizeNailUpDevMigration2DryRunOutcome({
        ok: true,
        line: JSON.stringify({
          ok: true,
          outcome: "DRY_RUN_PENDING",
          versions: ["20270101131605"],
          unexpected,
        }),
        exit: 0,
      }).line).toBe("ADAPTER_RESULT fail:output-withheld");
    }
  });
});

describe("fixed Supabase CLI starter", () => {
  const historyJson = (migrations: unknown, target = {
    kind: "db-url",
    host: "db.heedhjdqzkfdspaufagx.supabase.co",
    port: 5432,
  }): string => `${JSON.stringify({
    migrations,
    message: "Migrations listed",
    target,
  })}\n`;
  const matchingHistory = [
    { local: "20261229135531", remote: "20261229135531", time: "2026-12-29 13:55:31" },
  ];

  it("uses only the fixed read-only history command and accepts exact local/remote agreement", async () => {
    const child = new FakeChild();
    const resolveBinary: PinnedCliBinaryResolver = vi.fn(async () => "/synthetic/supabase");
    const start: StarterSpawn = vi.fn((executable, args, options) => {
      expect(executable).toBe("/synthetic/supabase");
      expect(args).toEqual([
        "migration",
        "list",
        `--remote=${PREPARED_SYNTHETIC_URL}`,
        "--output-format",
        "json",
      ]);
      expect(options.shell).toBe(false);
      expect(options.env).not.toHaveProperty("SUPABASE_DB_PASSWORD");
      emitClose(
        child,
        [bytes(historyJson(matchingHistory))],
        [bytes(SYNTHETIC_TARGET_ANNOUNCEMENT)],
        0,
      );
      return child;
    });

    const result = await runNailUpDevMigrationHistoryWith(
      SYNTHETIC_URL,
      start,
      acceptSyntheticCa,
      resolveBinary,
    );
    expect(normalizeNailUpDevMigrationHistoryOutcome(result)).toEqual({
      ok: true,
      line: "ADAPTER_RESULT ok:history-matched:20261229135531",
      exit: 0,
    });
    expect(resolveBinary).toHaveBeenCalledExactlyOnceWith();
    expect(start).toHaveBeenCalledTimes(1);
    safeLine(normalizeNailUpDevMigrationHistoryOutcome(result));
  });

  it.each([
    ["missing local and remote row", []],
    ["missing remote version", [{ local: "20261229135531", remote: "", time: "2026-12-29 13:55:31" }]],
    ["duplicate version row", [...matchingHistory, ...matchingHistory]],
    [
      "unexpected remote version",
      [{ local: "20261229135531", remote: "20261229135532", time: "2026-12-29 13:55:32" }],
    ],
    [
      "unexpected local version",
      [{ local: "20261229135532", remote: "20261229135532", time: "2026-12-29 13:55:32" }],
    ],
    [
      "malformed timestamp",
      [{ local: "20261229135531", remote: "20261229135531", time: "not-a-time" }],
    ],
  ])("withholds %s from migration history", async (_label, rows) => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(
        child,
        [bytes(historyJson(rows))],
        [bytes(SYNTHETIC_TARGET_ANNOUNCEMENT)],
        0,
      );
      return child;
    };
    const result = await runNailUpDevMigrationHistoryWith(SYNTHETIC_URL, start, acceptSyntheticCa);
    expect(result.ok).toBe(false);
    expect(normalizeNailUpDevMigrationHistoryOutcome(result).line).toMatch(
      /^ADAPTER_RESULT fail:(?:stdout-unrecognised|output-withheld)$/,
    );
    safeLine(normalizeNailUpDevMigrationHistoryOutcome(result));
  });

  it("rejects malformed, extra, and wrong-target CLI history output", async () => {
    const malformedCases = [
      ["malformed JSON", '{"migrations":['],
      ["extra stdout", `${historyJson(matchingHistory)}unexpected\n`],
      [
        "unexpected target",
        historyJson(matchingHistory, {
          kind: "db-url",
          host: "other.example.invalid",
          port: 5432,
        }),
      ],
      [
        "extra row field",
        historyJson([
          {
            ...matchingHistory[0],
            extra: "unexpected",
          },
        ]),
      ],
    ] as const;
    for (const [label, stdout] of malformedCases) {
      const child = new FakeChild();
      const start: StarterSpawn = () => {
        emitClose(child, [bytes(stdout)], [bytes(SYNTHETIC_TARGET_ANNOUNCEMENT)], 0);
        return child;
      };
      const result = await runNailUpDevMigrationHistoryWith(
        SYNTHETIC_URL,
        start,
        acceptSyntheticCa,
      );
      expect(result.ok, label).toBe(false);
      safeLine(result);
    }
  });

  it("fails closed on nonzero status, unexpected stderr, and capture overflow", async () => {
    const cases = [
      { stdout: historyJson(matchingHistory), stderr: SYNTHETIC_TARGET_ANNOUNCEMENT, exit: 1 },
      {
        stdout: historyJson(matchingHistory),
        stderr: `${SYNTHETIC_TARGET_ANNOUNCEMENT}unexpected diagnostic\n`,
        exit: 0,
      },
    ] as const;
    for (const testCase of cases) {
      const child = new FakeChild();
      const start: StarterSpawn = () => {
        emitClose(
          child,
          [bytes(testCase.stdout)],
          [bytes(testCase.stderr)],
          testCase.exit,
        );
        return child;
      };
      const result = await runNailUpDevMigrationHistoryWith(
        SYNTHETIC_URL,
        start,
        acceptSyntheticCa,
      );
      expect(normalizeNailUpDevMigrationHistoryOutcome(result).ok).toBe(false);
      safeLine(normalizeNailUpDevMigrationHistoryOutcome(result));
    }

    const oversizedChild = new FakeChild();
    const oversizedStart: StarterSpawn = () => {
      queueMicrotask(() => oversizedChild.stdout.emit("data", Buffer.alloc(65_537, 0x78)));
      return oversizedChild;
    };
    const oversized = await runNailUpDevMigrationHistoryWith(
      SYNTHETIC_URL,
      oversizedStart,
      acceptSyntheticCa,
    );
    expect(oversized.line).toBe("ADAPTER_RESULT fail:capture-output-oversize");
    safeLine(oversized);

    const erroredChild = new FakeChild();
    const erroredStart: StarterSpawn = () => {
      queueMicrotask(() => erroredChild.stderr.emit("error", new Error(SYNTHETIC_PASSWORD)));
      return erroredChild;
    };
    const captureError = await runNailUpDevMigrationHistoryWith(
      SYNTHETIC_URL,
      erroredStart,
      acceptSyntheticCa,
    );
    expect(captureError.line).toBe("ADAPTER_RESULT fail:capture-stream");
    expect(captureError.line).not.toContain(SYNTHETIC_PASSWORD);
    safeLine(captureError);
  });

  it("rejects a wrong URL target before CA preflight, CLI resolution, or child startup", async () => {
    const verifyCa: CaPreflightVerifier = vi.fn(async () => ({ ok: true as const }));
    const resolveBinary: PinnedCliBinaryResolver = vi.fn(async () => "/synthetic/supabase");
    const start = vi.fn<StarterSpawn>(() => {
      throw new Error(SYNTHETIC_PASSWORD);
    });
    const result = await runNailUpDevMigrationHistoryWith(
      syntheticUrl("other.supabase.co", "/postgres"),
      start,
      verifyCa,
      resolveBinary,
    );
    expect(result.line).toBe("ADAPTER_RESULT fail:target-host");
    expect(verifyCa).not.toHaveBeenCalled();
    expect(resolveBinary).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    safeLine(result);
  });

  it("uses only the fixed apply argv and accepts the exact pinned success structure", async () => {
    const child = new FakeChild();
    const resolveBinary: PinnedCliBinaryResolver = vi.fn(async () => "/synthetic/supabase");
    const start: StarterSpawn = vi.fn((executable, args, options) => {
      expect(executable).toBe("/synthetic/supabase");
      expect(args).toEqual([
        "db",
        "push",
        "--yes",
        `--remote=${SYNTHETIC_URL_BASE}${TLS_QUERY}`,
      ]);
      expect(options.shell).toBe(false);
      expect(options.env).not.toHaveProperty("SUPABASE_DB_PASSWORD");
      emitClose(
        child,
        [bytes("Finished supabase db push.\n")],
        [
          bytes(
            SYNTHETIC_TARGET_ANNOUNCEMENT +
              "Confirmed by --yes: Apply 1 migration on custom Postgres (db.heedhjdqzkfdspaufagx.supabase.co:5432)\n" +
              "Applying migration 20261229135531_private_schema_and_helpers.sql...\n",
          ),
        ],
        0,
      );
      return child;
    });

    const dashboardUrl = `${SYNTHETIC_URL_BASE}?sslmode=require`;
    const result = await runApplyWithSyntheticCa(dashboardUrl, start, resolveBinary);

    expect(result.ok).toBe(true);
    expect(JSON.parse(result.line)).toEqual({
      ok: true,
      outcome: "FINISHED",
      versions: ["20261229135531"],
      unexpected: {
        hasRoles: false,
        hasSeeds: false,
        hasVault: false,
        hasExtraMigrations: false,
      },
    });
    expect(normalizeNailUpDevApplyOutcome(result)).toEqual({
      ok: true,
      line: "ADAPTER_RESULT ok:applied:20261229135531",
      exit: 0,
    });
    expect(resolveBinary).toHaveBeenCalledExactlyOnceWith();
    expect(start).toHaveBeenCalledTimes(1);
    safeLine(normalizeNailUpDevApplyOutcome(result));
  });

  it.each([
    ["unexpected stderr", "Finished supabase db push.\n", "unexpected synthetic warning\n", 0, "stderr-unrecognised"],
    ["nonzero exit", "Finished supabase db push.\n", "", 1, "nonzero-exit"],
    ["unknown stdout", "not the pinned success line\n", "", 0, "stdout-unrecognised"],
    ["non-canonical stdout whitespace", "Finished supabase db push. \n", "", 0, "stdout-unrecognised"],
  ])("fails closed on apply %s", async (_label, stdout, stderrExtra, exitCode, reason) => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(
        child,
        [bytes(stdout === "" ? "Finished supabase db push.\n" : stdout)],
        [
          bytes(
            SYNTHETIC_TARGET_ANNOUNCEMENT +
              "Confirmed by --yes: Apply 1 migration on custom Postgres (db.heedhjdqzkfdspaufagx.supabase.co:5432)\n" +
              "Applying migration 20261229135531_private_schema_and_helpers.sql...\n" +
              stderrExtra,
          ),
        ],
        exitCode,
      );
      return child;
    };

    const result = await runApplyWithSyntheticCa(SYNTHETIC_URL, start);
    expect(normalizeNailUpDevApplyOutcome(result)).toEqual({
      ok: false,
      line: `ADAPTER_RESULT fail:${reason}`,
      exit: 1,
    });
    safeLine(normalizeNailUpDevApplyOutcome(result));
  });

  it("rejects a target mismatch before CA preflight, CLI resolution, or child startup", async () => {
    const verifyCa: CaPreflightVerifier = vi.fn(async () => ({ ok: true as const }));
    const resolveBinary: PinnedCliBinaryResolver = vi.fn(async () => "/synthetic/supabase");
    const start = vi.fn<StarterSpawn>(() => {
      throw new Error(SYNTHETIC_PASSWORD);
    });

    const result = await runNailUpDevApplyWith(
      syntheticUrl("other.supabase.co", "/postgres"),
      start,
      verifyCa,
      resolveBinary,
    );

    expect(result.line).toBe("ADAPTER_RESULT fail:target-host");
    expect(verifyCa).not.toHaveBeenCalled();
    expect(resolveBinary).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    safeLine(result);
  });

  it("fails closed on apply capture overflow without leaking captured bytes", async () => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      queueMicrotask(() =>
        child.stdout.emit("data", Buffer.alloc(65_537, 0x78)),
      );
      return child;
    };

    const result = await runApplyWithSyntheticCa(SYNTHETIC_URL, start);
    expect(result).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:capture-output-oversize",
      exit: 1,
    });
    safeLine(result);
  });

  it("never places URL-shaped output in apply diagnostics", async () => {
    const child = new FakeChild();
    const canaryUrl = joinText(
      "postgresql",
      "://",
      "synthetic-user",
      ":",
      "synthetic-secret",
      "@",
      "host.invalid/postgres",
    );
    const start: StarterSpawn = () => {
      emitClose(child, [bytes(canaryUrl)], [bytes(canaryUrl)], 0);
      return child;
    };

    const result = await runApplyWithSyntheticCa(SYNTHETIC_URL, start);
    expect(result.line).not.toContain(canaryUrl);
    expect(result.line).not.toContain("synthetic-secret");
    expect(normalizeNailUpDevApplyOutcome(result).line).not.toContain(canaryUrl);
    safeLine(normalizeNailUpDevApplyOutcome(result));
  });

  it("does not allow dry-run completion to be reported as applied", async () => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(
        child,
        [bytes(DRY_RUN_FINISHED_STDOUT)],
        [
          bytes(
            SYNTHETIC_TARGET_ANNOUNCEMENT +
              "DRY RUN: migrations will *not* be pushed to the database.\n" +
              "Would push these migrations:\n" +
              " • 20261229135531_private_schema_and_helpers.sql\n",
          ),
        ],
        0,
      );
      return child;
    };

    const result = await runApplyWithSyntheticCa(SYNTHETIC_URL, start);
    expect(result.ok).toBe(false);
    expect(normalizeNailUpDevApplyOutcome(result)).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:stderr-unrecognised",
      exit: 1,
    });
  });

  it("compares migration inventories as unique, well-formed exact sets", () => {
    const expected = ["20261229135531"];
    expect(matchesExpectedMigrationVersions(["20261229135531"], expected)).toBe(true);
    for (const invalid of [
      [],
      ["20261229135531", "20261229135532"],
      ["20261229135531", "20261229135531"],
      ["not-a-version"],
      ["20261229135532"],
      ["20261229135531", "malformed"],
    ]) {
      expect(matchesExpectedMigrationVersions(invalid, expected)).toBe(false);
    }
    expect(matchesExpectedMigrationVersions(["20261229135531"], ["20261229135531", "20261229135531"])).toBe(false);
    expect(matchesExpectedMigrationVersions(["20261229135531"], ["malformed"])).toBe(false);
  });

  it("rejects symlinked migration directories and files", async () => {
    const temporaryRoot = realpathSync(mkdtempSync(join(tmpdir(), "nailup-migration-test-")));
    const migrations = join(temporaryRoot, "migrations");
    const external = join(temporaryRoot, "external");
    const migrationName = "20261229135531_private_schema_and_helpers.sql";
    try {
      mkdirSync(migrations);
      writeFileSync(join(migrations, migrationName), "synthetic migration");
      expect(await hasExpectedMigrationInventoryAt(migrations, ["20261229135531"])).toBe(true);
      expect(
        await hasExpectedMigrationInventoryAt(
          migrations,
          ["20261229135531"],
          [migrationName],
        ),
      ).toBe(true);
      expect(
        await hasExpectedMigrationInventoryAt(
          migrations,
          ["20261229135531"],
          ["20261229135531_other.sql"],
        ),
      ).toBe(false);
      writeFileSync(join(migrations, "20261229135532_unexpected.sql"), "synthetic migration");
      expect(
        await hasExpectedMigrationInventoryAt(
          migrations,
          ["20261229135531"],
          [migrationName],
        ),
      ).toBe(false);
      rmSync(join(migrations, "20261229135532_unexpected.sql"));

      symlinkSync(migrations, join(temporaryRoot, "linked-migrations"), "dir");
      expect(
        await hasExpectedMigrationInventoryAt(join(temporaryRoot, "linked-migrations"), [
          "20261229135531",
        ]),
      ).toBe(false);

      writeFileSync(external, "synthetic external file");
      rmSync(join(migrations, migrationName));
      symlinkSync(external, join(migrations, migrationName), "file");
      expect(await hasExpectedMigrationInventoryAt(migrations, ["20261229135531"])).toBe(false);
      expect(lstatSync(join(migrations, migrationName)).isSymbolicLink()).toBe(true);
    } finally {
      rmSync(temporaryRoot, { recursive: true, force: true });
    }
  });

  it("resolves only the pinned absolute Darwin arm64 package binary", async () => {
    const executable = await resolvePinnedSupabaseCliBinary();
    const expected = resolve(
      dirname(fileURLToPath(import.meta.url)),
      "..",
      "node_modules",
      "@supabase",
      "cli-darwin-arm64",
      "bin",
      "supabase",
    );
    expect(executable).toBe(expected);
    expect(isPinnedExecutablePath(expected, executable)).toBe(true);
    expect(isPinnedExecutablePath(expected, `${expected}.unapproved`)).toBe(false);
    expect(isPinnedExecutablePath("relative/supabase", executable)).toBe(false);
  });

  it("accepts only the exact absolute approved CA path without reading the file", () => {
    expect(isApprovedCaPath(APPROVED_CA_PATH)).toBe(true);
    expect(isApprovedCaPath(`${APPROVED_CA_PATH}.other`)).toBe(false);
    expect(isApprovedCaPath("~/.supabase/nail-up-dev/prod-ca-2021.crt")).toBe(false);
  });

  it("fails closed before child startup when CA preflight fails", async () => {
    const errorCanary = "synthetic filesystem detail";
    const verifyCa: CaPreflightVerifier = vi.fn<CaPreflightVerifier>(async () => ({
      ok: false,
      code: "ca-fingerprint",
    }));
    const resolveBinary: PinnedCliBinaryResolver = vi.fn(async () => {
      throw new Error(errorCanary);
    });
    const start = vi.fn<StarterSpawn>(() => {
      throw new Error(SYNTHETIC_PASSWORD);
    });

    const outcome = await runNailUpDevDryRunWith(SYNTHETIC_URL, start, verifyCa, resolveBinary);

    expect(verifyCa).toHaveBeenCalledExactlyOnceWith(APPROVED_CA_PATH);
    expect(outcome).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:starter-ca-preflight",
      exit: 1,
    });
    expect(outcome.line).not.toContain(errorCanary);
    expect(start).not.toHaveBeenCalled();
    expect(resolveBinary).not.toHaveBeenCalled();
    safeLine(outcome);
  });

  it("accepts one verify-full mode with the approved CA and constructs only the fixed operation", async () => {
    const child = new FakeChild();
    let capturedOptions: StarterSpawnOptions | undefined;
    const start: StarterSpawn = vi.fn((executable, args, options) => {
      capturedOptions = options;
      expect(executable).toBe(awaitableExecutable);
      expect(args).toEqual(["db", "push", "--dry-run", `--remote=${PREPARED_SYNTHETIC_URL}`]);
      expect(options.shell).toBe(false);
      expect(options.stdio).toEqual(["ignore", "pipe", "pipe"]);
      expect(options.windowsHide).toBe(true);
      expect(options.cwd).toBe(options.env.HOME);
      expect(readdirSync(options.cwd).sort()).toEqual(["supabase", "tmp"]);
      expect(readdirSync(join(options.cwd, "supabase")).sort()).toEqual(["migrations"]);
      expect(existsSync(join(options.cwd, "supabase", "config.toml"))).toBe(false);
      expect(readlinkSync(join(options.cwd, "supabase", "migrations"))).toBe(
        migrationFixtureDirectory,
      );
      expect(Object.keys(options.env).sort()).toEqual(["HOME", "NODE_ENV", "NO_COLOR", "PATH", "TERM", "TMPDIR"]);
      expect(options.env.NODE_ENV).toBe("production");
      expect(options.env.PATH).toBe("/usr/bin:/bin");
      expect(options.env.NO_COLOR).toBe("1");
      expect(options.env.TERM).toBe("dumb");
      expect(options.env.TMPDIR.startsWith(`${options.cwd}/`)).toBe(true);
      expect(existsSync(options.env.HOME)).toBe(true);
      expect(existsSync(options.env.TMPDIR)).toBe(true);
      emitClose(
        child,
        [bytes(DRY_RUN_FINISHED_STDOUT)],
        [
          bytes(
            SYNTHETIC_TARGET_ANNOUNCEMENT +
              "DRY RUN: migrations will *not* be pushed to the database.\n" +
              "Would push these migrations:\n" +
              " • 20261229135531_private_schema_and_helpers.sql\n",
          ),
        ],
        0,
      );
      return child;
    });
    const awaitableExecutable = await resolvePinnedSupabaseCliBinary();

    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let result: AdapterOutcome;
    try {
      result = await runWithSyntheticCa(SYNTHETIC_URL, start);
    } finally {
      log.mockRestore();
      error.mockRestore();
    }

    expect(result.ok).toBe(true);
    expect(JSON.parse(result.line).outcome).toBe("DRY_RUN_PENDING");
    expect(JSON.parse(result.line).versions).toEqual(["20261229135531"]);
    expect(normalizeNailUpDevDryRunOutcome(result)).toEqual({
      ok: true,
      line: "ADAPTER_RESULT ok:dry-run-pending:20261229135531",
      exit: 0,
    });
    safeLine(result);
    expect(start).toHaveBeenCalledTimes(1);
    expect(capturedOptions).toBeDefined();
    expect(capturedOptions && existsSync(capturedOptions.env.HOME)).toBe(false);
    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("accepts the default port and allowlisted harmless PostgreSQL query parameters", async () => {
    const child = new FakeChild();
    const host = "db.heedhjdqzkfdspaufagx.supabase.co";
    const url = syntheticUrl(
      host,
      "/postgres",
      `${TLS_QUERY}&application_name=nail-up%20test&connect_timeout=10`,
    );
    const expectedUrl = syntheticUrl(
      host,
      "/postgres",
      `${TLS_QUERY}&application_name=nail-up+test&connect_timeout=10`,
    );
    const start: StarterSpawn = vi.fn(() => {
      emitClose(
        child,
        [bytes(DRY_RUN_FINISHED_STDOUT)],
        [
          bytes(
            SYNTHETIC_TARGET_ANNOUNCEMENT +
              "DRY RUN: migrations will *not* be pushed to the database.\n" +
              "Would push these migrations:\n" +
              " • 20261229135531_private_schema_and_helpers.sql\n",
          ),
        ],
        0,
      );
      return child;
    });

    const outcome = await runWithSyntheticCa(url, start);
    expect(outcome.ok).toBe(true);
    expect(start).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      ["db", "push", "--dry-run", `--remote=${expectedUrl}`],
      expect.objectContaining({ shell: false }),
    );
    safeLine(outcome);
  });

  it.each([
    ["Dashboard require mode", "?sslmode=require", `${SYNTHETIC_URL_BASE}${TLS_QUERY}`],
    [
      "missing sslmode and wrong existing CA",
      `?sslrootcert=${encodeURIComponent("/tmp/other-ca.crt")}`,
      `${SYNTHETIC_URL_BASE}${TLS_QUERY}`,
    ],
    ["missing sslrootcert", "?sslmode=verify-full", `${SYNTHETIC_URL_BASE}${TLS_QUERY}`],
    ["already-correct TLS values", TLS_QUERY, `${SYNTHETIC_URL_BASE}${TLS_QUERY}`],
    [
      "encoded credentials and supported optional values",
      `?sslmode=require&sslrootcert=${encodeURIComponent("/tmp/other-ca.crt")}&application_name=nail-up%20test&connect_timeout=10`,
      PREPARED_SYNTHETIC_URL,
    ],
  ])("prepares %s in memory before strict target validation", async (_label, query, expectedUrl) => {
    const inputUrl = `${SYNTHETIC_URL_BASE}${query}`;
    await expectPreparedConnectionUrl(inputUrl, expectedUrl);
  });

  it.each([
    ["malformed URL", "not-a-database-url", "target-url"],
    ["wrong scheme", syntheticUrl("db.heedhjdqzkfdspaufagx.supabase.co", "/postgres").replace("postgresql:", "https:"), "target-scheme"],
    ["wrong hostname", syntheticUrl("other.supabase.co", "/postgres"), "target-host"],
    ["wrong port", syntheticUrl("db.heedhjdqzkfdspaufagx.supabase.co", ":6543/postgres"), "target-port"],
    ["wrong database", syntheticUrl("db.heedhjdqzkfdspaufagx.supabase.co", "/other"), "target-database"],
    [
      "missing credentials",
      joinText("postgresql", "://", "db.heedhjdqzkfdspaufagx.supabase.co", ":5432/postgres"),
      "target-credentials",
    ],
    [
      "malformed percent escape in credentials",
      joinText("postgresql", "://", "user%ZZ", ":", "pass", "@", "db.heedhjdqzkfdspaufagx.supabase.co", ":5432/postgres"),
      "target-credentials",
    ],
    ["fragment", syntheticUrl("db.heedhjdqzkfdspaufagx.supabase.co", "/postgres#fragment"), "target-query"],
    ["literal whitespace", `${SYNTHETIC_URL} `, "target-url"],
  ])("rejects %s before preflight and executable resolution", async (_label, url, reason) => {
    const verifyCa: CaPreflightVerifier = vi.fn<CaPreflightVerifier>(async () => ({ ok: true }));
    const resolveBinary: PinnedCliBinaryResolver = vi.fn(async () => {
      throw new Error(SYNTHETIC_PASSWORD);
    });
    const start = vi.fn<StarterSpawn>(() => {
      throw new Error(SYNTHETIC_PASSWORD);
    });
    const outcome = await runNailUpDevDryRunWith(url, start, verifyCa, resolveBinary);
    expect(outcome).toEqual({
      ok: false,
      line: `ADAPTER_RESULT fail:${reason}`,
      exit: 1,
    });
    expect(verifyCa).not.toHaveBeenCalled();
    expect(resolveBinary).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    safeLine(outcome);
  });

  it.each([
    ["duplicate sslmode", `${TLS_QUERY}&sslmode=verify-full`, "target-query"],
    ["duplicate CA path", `${TLS_QUERY}&sslrootcert=${encodeURIComponent(APPROVED_CA_PATH)}`, "target-query"],
    ["unsupported query parameter", `${TLS_QUERY}&service=unexpected`, "target-query"],
    ["credential query parameter", `${TLS_QUERY}&password=synthetic-canary`, "target-query"],
    ["source selector query parameter", `${TLS_QUERY}&options=project%3Dother`, "target-query"],
    ["empty query segment", `${TLS_QUERY}&&connect_timeout=10`, "target-query"],
    ["duplicate application name", `${TLS_QUERY}&application_name=one&application_name=two`, "target-query"],
    ["invalid application name", `${TLS_QUERY}&application_name=%0A`, "target-query"],
    ["invalid connect timeout", `${TLS_QUERY}&connect_timeout=61`, "target-query"],
  ])("rejects duplicate or unsupported query configuration: %s", async (_label, query, reason) => {
    const start = vi.fn<StarterSpawn>(() => {
      throw new Error(SYNTHETIC_PASSWORD);
    });
    const url = syntheticUrl(
      "db.heedhjdqzkfdspaufagx.supabase.co",
      "/postgres",
      query,
    );
    const verifyCa: CaPreflightVerifier = vi.fn<CaPreflightVerifier>(async () => ({ ok: true }));
    const resolveBinary: PinnedCliBinaryResolver = vi.fn(async () => {
      throw new Error(SYNTHETIC_PASSWORD);
    });
    const outcome = await runNailUpDevDryRunWith(url, start, verifyCa, resolveBinary);
    expect(outcome).toEqual({
      ok: false,
      line: `ADAPTER_RESULT fail:${reason}`,
      exit: 1,
    });
    expect(verifyCa).not.toHaveBeenCalled();
    expect(resolveBinary).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    safeLine(outcome);
  });

  it("does not expose a rejected credential-selector URL in output or diagnostics", async () => {
    const canary = "synthetic-private-canary";
    const inputUrl = `${SYNTHETIC_URL_BASE}?password=${canary}&sslmode=require`;
    const start = vi.fn<StarterSpawn>(() => {
      throw new Error(canary);
    });
    const verifyCa: CaPreflightVerifier = vi.fn<CaPreflightVerifier>(async () => ({ ok: true }));
    const resolveBinary: PinnedCliBinaryResolver = vi.fn(async () => "/synthetic/supabase");
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      const outcome = await runConnectionUrlInputWith(
        Buffer.from(`${inputUrl}\n`),
        (url) => runNailUpDevDryRunWith(url, start, verifyCa, resolveBinary),
      );
      expect(outcome).toEqual({
        ok: false,
        line: "ADAPTER_RESULT fail:target-query",
        exit: 1,
      });
      expect(outcome.line).not.toContain(inputUrl);
      expect(outcome.line).not.toContain(canary);
      expect(log).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      expect(verifyCa).not.toHaveBeenCalled();
      expect(resolveBinary).not.toHaveBeenCalled();
      expect(start).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
      error.mockRestore();
    }
  });

  it("withholds a pending plan when finished stdout is missing", async () => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(
        child,
        [],
        [
          bytes(
            "DRY RUN: migrations will *not* be pushed to the database.\n" +
              "Would push these migrations:\n" +
              " • 20261229135531_private_schema_and_helpers.sql\n",
          ),
        ],
        0,
      );
      return child;
    };
    const outcome = await runWithSyntheticCa(SYNTHETIC_URL, start);
    expect(outcome).toEqual({
      ok: false,
      line: JSON.stringify({ ok: false, reason: "stdout-unrecognised" }),
      exit: 1,
    });
    expect(normalizeNailUpDevDryRunOutcome(outcome)).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:stdout-unrecognised",
      exit: 1,
    });
    safeLine(outcome);
  });

  it("strips only the exact pinned CLI target announcement before extraction", async () => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(
        child,
        [bytes(DRY_RUN_FINISHED_STDOUT)],
        [
          bytes(
            SYNTHETIC_TARGET_ANNOUNCEMENT +
              "DRY RUN: migrations will *not* be pushed to the database.\n" +
              "Would push these migrations:\n" +
              " • 20261229135531_private_schema_and_helpers.sql\n",
          ),
        ],
        0,
      );
      return child;
    };

    const outcome = await runWithSyntheticCa(SYNTHETIC_URL, start);
    expect(outcome.ok).toBe(true);
    expect(outcome.line).not.toContain("heedhjdqzkfdspaufagx");
    expect(normalizeNailUpDevDryRunOutcome(outcome)).toEqual({
      ok: true,
      line: "ADAPTER_RESULT ok:dry-run-pending:20261229135531",
      exit: 0,
    });
  });

  it("returns a fixed failure for the pinned CLI no-pending dry-run format", async () => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(
        child,
        [bytes("Remote database is up to date.\n")],
        [
          bytes(
            SYNTHETIC_TARGET_ANNOUNCEMENT +
              "DRY RUN: migrations will *not* be pushed to the database.\n",
          ),
        ],
        0,
      );
      return child;
    };

    const outcome = await runWithSyntheticCa(SYNTHETIC_URL, start);
    expect(outcome).toEqual({
      ok: true,
      line: JSON.stringify({
        ok: true,
        outcome: "DRY_RUN_NO_PENDING",
        versions: [],
        unexpected: {
          hasRoles: false,
          hasSeeds: false,
          hasVault: false,
          hasExtraMigrations: false,
        },
      }),
      exit: 0,
    });
    expect(normalizeNailUpDevDryRunOutcome(outcome)).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:no-pending-migrations",
      exit: 1,
    });
    safeLine(normalizeNailUpDevDryRunOutcome(outcome));
  });

  it.each([
    ["wrong target", "Target: custom Postgres (db.other.supabase.co:5432)\n"],
    ["duplicate target", SYNTHETIC_TARGET_ANNOUNCEMENT + SYNTHETIC_TARGET_ANNOUNCEMENT],
  ])("withholds a %s announcement", async (_label, targetAnnouncement) => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(
        child,
        [bytes(DRY_RUN_FINISHED_STDOUT)],
        [
          bytes(
            targetAnnouncement +
              "DRY RUN: migrations will *not* be pushed to the database.\n" +
              "Would push these migrations:\n" +
              " • 20261229135531_private_schema_and_helpers.sql\n",
          ),
        ],
        0,
      );
      return child;
    };

    const outcome = await runWithSyntheticCa(SYNTHETIC_URL, start);
    expect(JSON.parse(outcome.line)).toEqual({
      ok: false,
      reason: "stderr-unrecognised",
    });
    expect(normalizeNailUpDevDryRunOutcome(outcome)).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:stderr-unrecognised",
      exit: 1,
    });
    safeLine(outcome);
  });

  it.each([
    {
      label: "no pending migrations instead of the expected migration",
      stdout: "Remote database is up to date.\n",
      stderr:
        SYNTHETIC_TARGET_ANNOUNCEMENT +
        "DRY RUN: migrations will *not* be pushed to the database.\n",
    },
    {
      label: "unexpected migration",
      stdout: DRY_RUN_FINISHED_STDOUT,
      stderr:
        "DRY RUN: migrations will *not* be pushed to the database.\n" +
        "Would push these migrations:\n • 20261229135532_other.sql\n",
    },
    {
      label: "duplicate migration",
      stdout: DRY_RUN_FINISHED_STDOUT,
      stderr:
        "DRY RUN: migrations will *not* be pushed to the database.\n" +
        "Would push these migrations:\n • 20261229135531_private_schema_and_helpers.sql\n" +
        " • 20261229135531_private_schema_and_helpers.sql\n",
    },
  ])("withholds $label", async ({ stdout, stderr }) => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(
        child,
        stdout.length === 0 ? [] : [bytes(stdout)],
        stderr.length === 0 ? [] : [bytes(stderr)],
        0,
      );
      return child;
    };
    const outcome = await runWithSyntheticCa(SYNTHETIC_URL, start);
    if (stdout === "Remote database is up to date.\n") {
      expect(normalizeNailUpDevDryRunOutcome(outcome)).toEqual({
        ok: false,
        line: "ADAPTER_RESULT fail:no-pending-migrations",
        exit: 1,
      });
    } else {
      expect(outcome).toEqual({
        ok: false,
        line: '{"ok":false,"reason":"output-withheld"}',
        exit: 1,
      });
    }
    safeLine(outcome);
  });

  it.each([
    ["apply-success output", "Finished supabase db push.\n"],
    ["migration-list output", JSON.stringify({ migrations: [], message: "Migrations listed" })],
  ])("withholds %s from the fixed dry-run operation", async (_label, stdout) => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(child, [bytes(stdout)], [], 0);
      return child;
    };

    const outcome = await runWithSyntheticCa(SYNTHETIC_URL, start);
    expect(outcome).toEqual({
      ok: false,
      line: '{"ok":false,"reason":"output-withheld"}',
      exit: 1,
    });
    safeLine(outcome);
  });

  it("withholds both synthetic streams on nonzero exit", async () => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(child, [bytes(SYNTHETIC_URL)], [bytes(SYNTHETIC_PASSWORD)], 2);
      return child;
    };
    const outcome = await runWithSyntheticCa(SYNTHETIC_URL, start);
    expect(JSON.parse(outcome.line).reason).toBe("nonzero-exit");
    expect(normalizeNailUpDevDryRunOutcome(outcome)).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:nonzero-exit",
      exit: 1,
    });
    safeLine(outcome);
  });

  it.each([
    ["authentication or connection", "synthetic authentication connection detail"],
    ["TLS or CA verification", "synthetic TLS CA verification detail"],
    ["database permission", "synthetic database permission detail"],
    ["migration history mismatch", "synthetic migration history mismatch detail"],
  ])("withholds %s failure text without inspecting it", async (_label, detail) => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(child, [bytes(detail)], [bytes(detail)], 1);
      return child;
    };

    const outcome = await runWithSyntheticCa(SYNTHETIC_URL, start);
    expect(outcome).toEqual({
      ok: false,
      line: '{"ok":false,"reason":"nonzero-exit"}',
      exit: 1,
    });
    expect(outcome.line).not.toContain(detail);
    expect(normalizeNailUpDevDryRunOutcome(outcome)).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:nonzero-exit",
      exit: 1,
    });
  });

  it.each([
    ["unknown output", [bytes("synthetic unexpected banner")], [], "stdout-unrecognised"],
    ["malformed output", [bytes('{"migrations":[{"local":"bad"}')], [], "stdout-unrecognised"],
  ])("withholds %s through the existing extractor", async (_label, stdout, stderr, reason) => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(child, stdout, stderr, 0);
      return child;
    };
    const outcome = await runWithSyntheticCa(SYNTHETIC_URL, start);
    expect(JSON.parse(outcome.line).reason).toBe(reason);
    expect(normalizeNailUpDevDryRunOutcome(outcome)).toEqual({
      ok: false,
      line: `ADAPTER_RESULT fail:${reason}`,
      exit: 1,
    });
    safeLine(outcome);
  });

  it("returns fixed output for launch errors without leaking the error message", async () => {
    const outcome = await runWithSyntheticCa(SYNTHETIC_URL, () => {
      throw new Error(SYNTHETIC_PASSWORD);
    });
    expect(outcome.line).toBe("ADAPTER_RESULT fail:capture-launch");
    safeLine(outcome);
  });

  it.each(["process", "stdout", "stderr"] as const)(
    "returns fixed output for %s errors",
    async (source) => {
      const child = new FakeChild();
      const outcomePromise = runWithSyntheticCa(SYNTHETIC_URL, () => {
        queueMicrotask(() => {
          if (source === "process") child.emit("error", new Error(SYNTHETIC_PASSWORD));
          else child[source].emit("error", new Error(SYNTHETIC_PASSWORD));
        });
        return child;
      });
      const outcome = await outcomePromise;
      expect(outcome.line).toBe(
        source === "process"
          ? "ADAPTER_RESULT fail:capture-process"
          : "ADAPTER_RESULT fail:capture-stream",
      );
      expect(child.kill).toHaveBeenCalledWith("SIGKILL");
      safeLine(outcome);
    },
  );

  it("withholds abnormal close and terminates on output overflow", async () => {
    const abnormal = new FakeChild();
    const abnormalOutcome = await runWithSyntheticCa(SYNTHETIC_URL, () => {
      queueMicrotask(() => abnormal.close(null, "SIGTERM"));
      return abnormal;
    });
    expect(abnormalOutcome.line).toBe("ADAPTER_RESULT fail:capture-abnormal-exit");
    safeLine(abnormalOutcome);

    const oversized = new FakeChild();
    const overflowOutcome = await runWithSyntheticCa(SYNTHETIC_URL, () => {
      queueMicrotask(() => oversized.stdout.emit("data", Buffer.alloc(65_537, 0x78)));
      return oversized;
    });
    expect(overflowOutcome.line).toBe("ADAPTER_RESULT fail:capture-output-oversize");
    expect(oversized.kill).toHaveBeenCalledWith("SIGKILL");
    safeLine(overflowOutcome);
  });

  it("contains no raw-output logging, terminal forwarding or stream persistence", () => {
    const source = readFileSync(
      fileURLToPath(new URL("./supabase/support/cli-output-starter.ts", import.meta.url)),
      "utf8",
    );
    expect(source).not.toMatch(/console\s*\./);
    expect(source).not.toMatch(/process\s*\.\s*(?:stdout|stderr)\b/);
    expect(source).not.toMatch(/writeFile|appendFile|createWriteStream/);
    expect(source).not.toMatch(/process\s*\.\s*env|import\.meta\.env/);
  });
});
