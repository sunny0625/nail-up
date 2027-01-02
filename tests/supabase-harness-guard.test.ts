// @vitest-environment node
import fc from "fast-check";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import supabaseConfig from "../vitest.supabase.config";
import rootVitestConfig from "../vitest.config";
import { APPROVED_PROJECT_ALLOWLIST } from "./fixtures/approved-project-allowlist";
import type { EnvironmentSnapshot } from "./supabase/support/environment";
import {
  evaluateConnectionEvidence,
  evaluateEnvironmentGuards,
  GuardError,
  runPreConnectionGuards,
  scanGate,
} from "./supabase/support/guards";
import type { DirEntry, FsAccess } from "./support/tier1-scan";
import { runTier1Scan } from "./support/tier1-scan";

// Everything below is injected or mocked: no driver, database, network request
// or real environment value is used by this file.
const state = vi.hoisted(() => ({
  snapshot: undefined as unknown,
  stream: undefined as unknown,
  hasConnection: true,
  connectError: undefined as unknown,
  migrations: [] as string[],
  remoteRows: [] as Record<string, unknown>[],
  queryError: undefined as unknown,
  queries: [] as string[],
  ended: 0,
  options: undefined as unknown,
  scan: (() => undefined) as () => unknown,
}));

vi.mock("pg", () => ({
  Client: class {
    connection: unknown;
    constructor(options: unknown) {
      state.options = options;
      this.connection = state.hasConnection ? { stream: state.stream } : undefined;
    }
    async connect() {
      if (state.connectError) throw state.connectError;
    }
    async query(text: string) {
      state.queries.push(text);
      if (state.queryError) throw state.queryError;
      return { rows: state.remoteRows };
    }
    async end() {
      state.ended += 1;
    }
  },
}));
vi.mock("./supabase/support/environment", () => ({ readEnvironmentSnapshot: () => state.snapshot }));
vi.mock("node:fs", async (original) => {
  const actual = await original<typeof import("node:fs")>();
  return { ...actual, default: actual, readdirSync: () => state.migrations };
});
vi.mock("./support/tier1-scan", async (original) => {
  const actual = await original<typeof import("./support/tier1-scan")>();
  return { ...actual, assertTier1ScanPasses: () => state.scan() };
});

import globalSetup from "./supabase/support/global-setup";
import { openGuardedClient } from "./supabase/support/db";

const j = (...parts: string[]): string => parts.join("");
const DEV = APPROVED_PROJECT_ALLOWLIST[0];
const OTHER_DB_HOST = j("db.", "other-project", ".supabase.co");
const PROD_LOOKING_HOST = j("db.", "production-nailup", ".supabase.co");
const CREDENTIAL = j("us", "er", ":", "pa", "ss", "word");

function dbUrl(host: string, opts: { scheme?: string; userinfo?: boolean; query?: string; port?: string } = {}): string {
  return j(opts.scheme ?? "postgresql", "://", opts.userinfo === false ? "" : `${CREDENTIAL}@`, host, opts.port ?? ":5432", "/postgres", opts.query ?? "");
}
const apiUrl = (host: string, scheme = "https"): string => j(scheme, "://", host);
const DISABLED_MODE = j("ssl", "mode", "=", "dis", "able");

function snapshot(overrides: Partial<EnvironmentSnapshot> = {}): EnvironmentSnapshot {
  return {
    databaseUrl: dbUrl(DEV.databaseHost),
    supabaseUrl: apiUrl(DEV.apiHost),
    tlsRejectUnauthorized: undefined,
    pgsslNames: [],
    ...overrides,
  };
}

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof GuardError ? error.code : `non-guard:${String(error)}`;
  }
  return undefined;
}

beforeEach(() => {
  state.snapshot = snapshot();
  state.stream = { encrypted: true, authorized: true };
  state.hasConnection = true;
  state.connectError = undefined;
  state.migrations = [];
  state.remoteRows = [];
  state.queryError = undefined;
  state.queries = [];
  state.ended = 0;
  state.options = undefined;
  state.scan = () => undefined;
});

describe("pre-connection guards: TLS and URL examples", () => {
  it("accepts the allowlisted target and returns the unmodified URL with verification on", () => {
    const snap = Object.freeze(snapshot());
    const target = evaluateEnvironmentGuards(snap, APPROVED_PROJECT_ALLOWLIST);
    expect(target.connectionString).toBe(snap.databaseUrl);
    expect(target.ssl).toEqual({ rejectUnauthorized: true });
  });

  it("aborts on an unparseable URL, a non-PostgreSQL scheme and an empty or missing value", () => {
    for (const databaseUrl of ["not a url", "://", dbUrl(DEV.databaseHost, { scheme: "https" }), "", undefined]) {
      expect(codeOf(() => evaluateEnvironmentGuards(snapshot({ databaseUrl }), APPROVED_PROJECT_ALLOWLIST))).toMatch(
        /^database-url-(invalid|missing)$/,
      );
    }
  });

  it("aborts on an explicitly disabled TLS mode, built from fragments", () => {
    const url = dbUrl(DEV.databaseHost, { query: `?${DISABLED_MODE}` });
    expect(codeOf(() => evaluateEnvironmentGuards(snapshot({ databaseUrl: url }), APPROVED_PROJECT_ALLOWLIST))).toBe(
      "tls-url-parameter",
    );
  });

  it("aborts on any TLS option while the verified list is empty, and on any other parameter", () => {
    for (const query of [`?${j("ssl", "rootcert")}=/x`, `?${j("ssl", "mode")}=require`, "?tls=1", `?${j("ssl", "cert")}=a`]) {
      expect(
        codeOf(() => evaluateEnvironmentGuards(snapshot({ databaseUrl: dbUrl(DEV.databaseHost, { query }) }), APPROVED_PROJECT_ALLOWLIST)),
      ).toBe("tls-url-parameter");
    }
    expect(
      codeOf(() => evaluateEnvironmentGuards(snapshot({ databaseUrl: dbUrl(DEV.databaseHost, { query: "?x=1" }) }), APPROVED_PROJECT_ALLOWLIST)),
    ).toBe("url-parameter");
  });

  it("aborts when the process-wide verification override is exactly 0 but not for other values", () => {
    expect(codeOf(() => evaluateEnvironmentGuards(snapshot({ tlsRejectUnauthorized: "0" }), APPROVED_PROJECT_ALLOWLIST))).toBe(
      "tls-override",
    );
    for (const value of [undefined, "", "1", "false"]) {
      expect(codeOf(() => evaluateEnvironmentGuards(snapshot({ tlsRejectUnauthorized: value }), APPROVED_PROJECT_ALLOWLIST))).toBeUndefined();
    }
  });

  it("aborts when any PGSSL name is reported (names only; the boundary file does the case-insensitive filtering)", () => {
    for (const name of ["PGSSLMODE", "pgsslrootcert", "PgSslCert", "PGSSL"]) {
      expect(codeOf(() => evaluateEnvironmentGuards(snapshot({ pgsslNames: [name] }), APPROVED_PROJECT_ALLOWLIST))).toBe("pgssl-present");
    }
    expect(codeOf(() => evaluateEnvironmentGuards(snapshot({ pgsslNames: [] }), APPROVED_PROJECT_ALLOWLIST))).toBeUndefined();
  });

  it("rejects hosts outside the allowlist, including production-looking and lookalike hosts", () => {
    for (const host of [OTHER_DB_HOST, PROD_LOOKING_HOST, `${DEV.databaseHost}.evil.test`, `x.${DEV.databaseHost}`, DEV.apiHost]) {
      expect(codeOf(() => evaluateEnvironmentGuards(snapshot({ databaseUrl: dbUrl(host) }), APPROVED_PROJECT_ALLOWLIST))).toBe(
        "database-host-not-allowed",
      );
    }
    expect(codeOf(() => evaluateEnvironmentGuards(snapshot({ supabaseUrl: apiUrl(OTHER_DB_HOST) }), APPROVED_PROJECT_ALLOWLIST))).toBe(
      "supabase-host-not-allowed",
    );
    expect(codeOf(() => evaluateEnvironmentGuards(snapshot({ supabaseUrl: apiUrl(DEV.apiHost, "http") }), APPROVED_PROJECT_ALLOWLIST))).toBe(
      "supabase-url-invalid",
    );
    expect(codeOf(() => evaluateEnvironmentGuards(snapshot({ supabaseUrl: undefined }), APPROVED_PROJECT_ALLOWLIST))).toBe(
      "supabase-url-invalid",
    );
  });

  it("rejects an absent, empty, malformed or nail-up-dev-less allowlist", () => {
    const malformed = [undefined, null, "list", [], [null], [{ name: "nail-up-dev" }], [{ ...DEV, apiHost: "" }], [{ ...DEV, name: "nail-up-prod" }]];
    for (const allowlist of malformed) {
      expect(codeOf(() => evaluateEnvironmentGuards(snapshot(), allowlist))).toBe("allowlist-invalid");
    }
  });

  it("never puts the URL, host or credential in an error message", () => {
    const snaps = [
      snapshot({ databaseUrl: dbUrl(OTHER_DB_HOST) }),
      snapshot({ databaseUrl: dbUrl(DEV.databaseHost, { query: `?${DISABLED_MODE}` }) }),
      snapshot({ tlsRejectUnauthorized: "0" }),
      snapshot({ databaseUrl: "not a url" }),
    ];
    for (const snap of snaps) {
      try {
        evaluateEnvironmentGuards(snap, APPROVED_PROJECT_ALLOWLIST);
        throw new Error("expected abort");
      } catch (error) {
        const text = `${(error as Error).message} ${JSON.stringify(error)}`;
        expect(error).toBeInstanceOf(GuardError);
        expect(text).not.toContain(CREDENTIAL);
        expect(text).not.toContain(OTHER_DB_HOST);
        expect(text).not.toContain(DEV.databaseHost);
      }
    }
  });
});

describe("Vitest dotenv boundary", () => {
  it("disables workspace dotenv loading for the Supabase runner and its scan pre-hook", () => {
    expect(supabaseConfig).toMatchObject({ envDir: false });
    expect(rootVitestConfig).toMatchObject({ envDir: false });
  });
});

describe("scan gate", () => {
  it("aborts before any environment evaluation when the scan fails", () => {
    expect(
      codeOf(() =>
        runPreConnectionGuards({
          runScan: () => {
            throw new Error("violation detail");
          },
          snapshot: snapshot(),
          allowlist: APPROVED_PROJECT_ALLOWLIST,
        }),
      ),
    ).toBe("scan-failed");
    expect(codeOf(() => scanGate(() => undefined))).toBeUndefined();
  });

  it("reports scan failure first even when the environment is also invalid", () => {
    expect(
      codeOf(() =>
        runPreConnectionGuards({
          runScan: () => {
            throw new Error("x");
          },
          snapshot: snapshot({ tlsRejectUnauthorized: "0" }),
          allowlist: undefined,
        }),
      ),
    ).toBe("scan-failed");
  });

  it("detects a genuine insecure configuration in a scanned location", () => {
    const bad = `export const o = { ${j("reject", "Unauthorized")}: ${j("fal", "se")} };\n`;
    const result = runTier1Scan({ fs: scratchFs({ "tests/supabase/support/insecure.ts": bad }) });
    expect(result.violations.some((v) => v.check === "weakened-tls" && v.path === "tests/supabase/support/insecure.ts")).toBe(true);
  });

  it("does not flag the dynamically built inputs or the harness sources themselves (no exclusion)", () => {
    const names = [
      "supabase-harness-guard.test.ts",
      "supabase/support/guards.ts",
      "supabase/support/db.ts",
      "supabase/support/global-setup.ts",
      "supabase/support/environment.ts",
    ];
    const files: Record<string, string> = {};
    for (const name of names) files[`tests/${name}`] = source(name);
    const result = runTier1Scan({ fs: scratchFs(files) });
    expect(result.violations.filter((v) => v.path in files)).toEqual([]);
  });
});

describe("boundaries: injected snapshots and config as data", () => {
  const code = (name: string) => source(name).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("guards, db helper and global setup contain no direct environment access", () => {
    for (const name of ["supabase/support/guards.ts", "supabase/support/db.ts", "supabase/support/global-setup.ts"]) {
      expect(code(name)).not.toMatch(/\bprocess\b|import\.meta\.env|\bglobalThis\b/);
    }
    expect(code("supabase/support/db.ts")).toContain('from "./environment"');
    expect(code("supabase/support/global-setup.ts")).toContain('from "./environment"');
  });

  it("the boundary file enumerates PGSSL names only, case-insensitively, and reads no values", () => {
    const text = code("supabase/support/environment.ts");
    expect(text).toContain('Object.keys(process.env).filter((name) => name.toUpperCase().startsWith("PGSSL"))');
    expect(text).not.toMatch(/Object\.(values|entries)\s*\(/);
    expect(text).not.toMatch(/process\.env\s*\[/);
    expect(text).not.toMatch(/\.\.\.\s*process\.env/);
  });

  it("the Tier 2a configuration selects no Tier 2b file and runs the global setup serially", () => {
    const test = (supabaseConfig as { test?: Record<string, unknown> }).test ?? {};
    expect(test.include).toEqual(["tests/supabase/**/*.supabase.spec.ts"]);
    expect(test.exclude).toContain("tests/supabase/repositories.supabase.spec.ts");
    expect(test.globalSetup).toEqual(["./tests/supabase/support/global-setup.ts"]);
    expect(test.fileParallelism).toBe(false);
    expect(test.environment).toBe("node");
    expect(JSON.stringify(test)).not.toMatch(/tier ?2b|repositories\.supabase\.spec\.ts"\]\s*,\s*"include/i);
  });
});

describe("global setup", () => {
  it("aborts on a scan failure even though the snapshot is valid, and opens no connection", async () => {
    state.scan = () => {
      throw new Error("violation");
    };
    await expect(Promise.resolve().then(() => globalSetup())).rejects.toMatchObject({ code: "scan-failed" });
    expect(state.queries).toEqual([]);
  });

  it("aborts on a bad environment after a passing scan, and passes when both are good", async () => {
    state.snapshot = snapshot({ databaseUrl: dbUrl(OTHER_DB_HOST) });
    await expect(Promise.resolve().then(() => globalSetup())).rejects.toMatchObject({ code: "database-host-not-allowed" });
    state.snapshot = snapshot();
    expect(() => globalSetup()).not.toThrow();
    expect(state.options).toBeUndefined();
  });
});

describe("post-connection evidence (helper behaviour with a mocked driver)", () => {
  it("opens with the unmodified URL and certificate verification on, then runs the first statement", async () => {
    const snap = state.snapshot as EnvironmentSnapshot;
    await openGuardedClient();
    expect(state.options).toEqual({ connectionString: snap.databaseUrl, ssl: { rejectUnauthorized: true } });
    expect(state.queries).toHaveLength(1);
    expect(state.queries[0]).toContain("supabase_migrations.schema_migrations");
  });

  it("fails closed, runs no statement and ends the client when evidence is missing or negative", async () => {
    const bad: unknown[] = [
      undefined,
      {},
      { encrypted: true },
      { authorized: true },
      { encrypted: false, authorized: true },
      { encrypted: true, authorized: false },
      { encrypted: "true", authorized: true },
    ];
    for (const stream of bad) {
      state.stream = stream;
      state.queries = [];
      state.ended = 0;
      await expect(openGuardedClient()).rejects.toMatchObject({ code: "connection-evidence" });
      expect(state.queries).toEqual([]);
      expect(state.ended).toBe(1);
    }
    state.hasConnection = false;
    state.ended = 0;
    await expect(openGuardedClient()).rejects.toMatchObject({ code: "connection-evidence" });
    expect(state.ended).toBe(1);
  });

  it("sanitizes a connection failure and ends the client", async () => {
    state.connectError = new Error(`connect failed for ${dbUrl(DEV.databaseHost)}`);
    const error = (await openGuardedClient().catch((e: unknown) => e)) as GuardError;
    expect(error).toBeInstanceOf(GuardError);
    expect(error.message).not.toContain(CREDENTIAL);
    expect(state.ended).toBe(1);
  });

  it("never opens a connection when a pre-connection guard fails", async () => {
    state.snapshot = snapshot({ pgsslNames: ["PGSSLMODE"] });
    await expect(openGuardedClient()).rejects.toMatchObject({ code: "pgssl-present" });
    expect(state.options).toBeUndefined();
  });
});

describe("Requirement 21.1 migration-history regression (fake client, injected versions)", () => {
  const rows = (...versions: string[]) => versions.map((version) => ({ version }));

  it("an exact match permits the first downstream statement", async () => {
    state.migrations = ["20260102000000_b.sql", "20260101000000_a.sql"];
    state.remoteRows = rows("20260101000000", "20260102000000");
    const client = await openGuardedClient();
    expect(client).toBeDefined();
    expect(state.queries).toHaveLength(1);
    expect(state.ended).toBe(0);
  });

  it("a missing, extra or mismatched applied version aborts before any downstream statement", async () => {
    state.migrations = ["20260101000000_a.sql", "20260102000000_b.sql"];
    const cases = [rows("20260101000000"), rows("20260101000000", "20260102000000", "20260103000000"), rows("20260101000000", "20260109999999"), rows()];
    for (const remote of cases) {
      state.remoteRows = remote;
      state.queries = [];
      state.ended = 0;
      await expect(openGuardedClient()).rejects.toMatchObject({ code: "migration-history-mismatch" });
      expect(state.queries).toHaveLength(1);
      expect(state.ended).toBe(1);
    }
  });

  it("an unavailable or erroring history query aborts with a sanitized error", async () => {
    state.queryError = new Error('relation "supabase_migrations.schema_migrations" does not exist: row-detail');
    const error = (await openGuardedClient().catch((e: unknown) => e)) as GuardError;
    expect(error).toBeInstanceOf(GuardError);
    expect(error.message).not.toContain("row-detail");
    expect(state.queries).toHaveLength(1);
    expect(state.ended).toBe(1);
  });

  it("malformed local migration names abort before the history query", async () => {
    state.migrations = ["create_profiles.sql"];
    await expect(openGuardedClient()).rejects.toMatchObject({ code: "migration-filename-invalid" });
    expect(state.queries).toEqual([]);
    expect(state.ended).toBe(1);
  });
});

describe("Property 13 (Tier 2a): the guards refuse every target outside the allowlist or under insecure TLS", () => {
  type Input = {
    scanPasses: boolean;
    tls: string | undefined;
    pgssl: string[];
    allowlist: unknown;
    devDbHost: string;
    devApiHost: string;
    scheme: string;
    userinfo: boolean;
    host: string;
    port: string;
    query: string;
    supabaseScheme: string;
    supabaseHost: string | undefined;
    urlMissing: boolean;
  };

  const API_HOST = DEV.apiHost;
  const hosts = fc.constantFrom(DEV.databaseHost, DEV.databaseHost.toUpperCase(), OTHER_DB_HOST, PROD_LOOKING_HOST, "", `${DEV.databaseHost}.evil.test`);
  const input: fc.Arbitrary<Input> = fc.record({
    scanPasses: fc.boolean(),
    tls: fc.constantFrom<string | undefined>(undefined, "0", "1", "", "false"),
    pgssl: fc.subarray(["PGSSLMODE", "pgsslrootcert", "PgSslKey", "PGSSL"]),
    allowlist: fc.constantFrom<unknown>(
      "valid",
      "alt-hosts",
      "extra-entries",
      undefined,
      null,
      [],
      [null],
      [{ name: "nail-up-dev" }],
      [{ ...DEV, name: "nail-up-prod" }],
      [{ ...DEV, databaseHost: "" }],
    ),
    devDbHost: fc.constant(DEV.databaseHost),
    devApiHost: fc.constant(API_HOST),
    scheme: fc.constantFrom("postgresql", "postgres", "https", "mysql", ""),
    userinfo: fc.boolean(),
    host: hosts,
    port: fc.constantFrom("", ":5432", ":6543"),
    query: fc.constantFrom("", "?x=1", `?${DISABLED_MODE}`, `?${j("ssl", "rootcert")}=a`),
    supabaseScheme: fc.constantFrom("https", "http"),
    supabaseHost: fc.constantFrom<string | undefined>(DEV.apiHost, DEV.apiHost.toUpperCase(), OTHER_DB_HOST, "", undefined),
    urlMissing: fc.boolean(),
  });

  const ALT_DB = j("db.", "alt-dev", ".example.test");
  const ALT_API = j("alt-dev", ".example.test");
  function resolveAllowlist(kind: unknown): unknown {
    if (kind === "valid") return APPROVED_PROJECT_ALLOWLIST;
    if (kind === "alt-hosts") return [{ ...DEV, databaseHost: ALT_DB, apiHost: ALT_API }];
    if (kind === "extra-entries") return [{ ...DEV, name: "nail-up-prod", databaseHost: OTHER_DB_HOST }, ...APPROVED_PROJECT_ALLOWLIST];
    return kind;
  }

  // Independent reference with no permissive default: it works from the generated
  // parts and never parses a URL.
  function reference(i: Input, allowlist: unknown): boolean {
    if (!i.scanPasses || i.tls === "0") return false;
    if (i.pgssl.some((name) => name.toUpperCase().startsWith("PGSSL"))) return false;
    if (!Array.isArray(allowlist) || allowlist.length === 0) return false;
    const strings = ["name", "projectRef", "apiHost", "databaseHost"];
    const wellFormed = allowlist.every(
      (e) => typeof e === "object" && e !== null && strings.every((k) => typeof (e as Record<string, unknown>)[k] === "string" && (e as Record<string, string>)[k] !== ""),
    );
    if (!wellFormed) return false;
    const dev = (allowlist as Record<string, string>[]).find((e) => e.name === "nail-up-dev");
    if (!dev) return false;
    if (i.urlMissing) return false;
    if (i.scheme !== "postgres" && i.scheme !== "postgresql") return false;
    if (i.host.toLowerCase() !== dev.databaseHost) return false;
    if (i.query !== "") return false;
    if (i.supabaseScheme !== "https") return false;
    return i.supabaseHost !== undefined && i.supabaseHost.toLowerCase() === dev.apiHost;
  }

  it("matches the reference predicate for arbitrary scan, environment, URL, allowlist and host combinations", () => {
    fc.assert(
      fc.property(input, (i) => {
        const allowlist = resolveAllowlist(i.allowlist);
        const databaseUrl = i.urlMissing ? undefined : dbUrl(i.host, { scheme: i.scheme, userinfo: i.userinfo, port: i.port, query: i.query });
        const snap: EnvironmentSnapshot = {
          databaseUrl,
          supabaseUrl: i.supabaseHost === undefined ? undefined : apiUrl(i.supabaseHost, i.supabaseScheme),
          tlsRejectUnauthorized: i.tls,
          pgsslNames: i.pgssl,
        };
        const expected = reference(i, allowlist);
        let target: ReturnType<typeof runPreConnectionGuards> | undefined;
        let failure: unknown;
        try {
          target = runPreConnectionGuards({
            runScan: () => {
              if (!i.scanPasses) throw new Error("scan");
            },
            snapshot: snap,
            allowlist,
          });
        } catch (error) {
          failure = error;
        }
        if (expected) {
          expect(failure).toBeUndefined();
          expect(target?.connectionString).toBe(databaseUrl);
          expect(target?.ssl).toEqual({ rejectUnauthorized: true });
        } else {
          expect(failure).toBeInstanceOf(GuardError);
          const text = (failure as Error).message;
          expect(text).not.toContain(CREDENTIAL);
          if (databaseUrl) expect(text).not.toContain(databaseUrl);
        }
      }),
      { numRuns: 500 },
    );
  });

  it("evaluates connection evidence apart from the pre-connection guards: pass iff encrypted and authorized are exactly true", () => {
    const flag = fc.constantFrom<unknown>(true, false, undefined, null, "true", 1, 0, {});
    fc.assert(
      fc.property(flag, flag, (encrypted, authorized) => {
        const ok = encrypted === true && authorized === true;
        expect(codeOf(() => evaluateConnectionEvidence({ encrypted, authorized }))).toBe(ok ? undefined : "connection-evidence");
      }),
      { numRuns: 200 },
    );
  });

  it("with a mocked driver, a statement runs if and only if the evidence is encrypted and authorized", async () => {
    const flag = fc.constantFrom<unknown>(true, false, undefined, "true", 1);
    await fc.assert(
      fc.asyncProperty(flag, flag, fc.boolean(), async (encrypted, authorized, hasStream) => {
        state.stream = hasStream ? { encrypted, authorized } : undefined;
        state.queries = [];
        state.ended = 0;
        const ok = hasStream && encrypted === true && authorized === true;
        const outcome = await openGuardedClient().then(
          () => "open",
          () => "closed",
        );
        expect(outcome).toBe(ok ? "open" : "closed");
        expect(state.queries.length > 0).toBe(ok);
        expect(state.ended).toBe(ok ? 0 : 1);
      }),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function source(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./${name}`, import.meta.url)), "utf8");
}

function scratchFs(files: Record<string, string>): FsAccess {
  const parent = (p: string): string => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : ".");
  const dirs = new Set<string>(["."]);
  for (const path of Object.keys(files)) {
    for (let p = parent(path); p !== "."; p = parent(p)) dirs.add(p);
  }
  return {
    lstat: (path) =>
      path in files ? { status: "present", kind: "file" } : dirs.has(path) ? { status: "present", kind: "directory" } : { status: "absent" },
    readDir: (path) => {
      if (!dirs.has(path)) return { ok: false };
      const entries: DirEntry[] = [];
      const base = path === "." ? "" : `${path}/`;
      for (const f of Object.keys(files)) if (parent(f) === path) entries.push({ name: f.slice(base.length), kind: "file" });
      for (const d of dirs) if (d !== "." && parent(d) === path) entries.push({ name: d.slice(base.length), kind: "directory" });
      return { ok: true, entries };
    },
    readText: (path) => (path in files ? { ok: true, text: files[path] } : { ok: false, reason: "unreadable" }),
  };
}
