// @vitest-environment node
import { EventEmitter } from "node:events";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { AdapterOutcome } from "./supabase/support/cli-output-adapter";
import {
  isPinnedExecutablePath,
  resolvePinnedSupabaseCliBinary,
  runNailUpDevDryRunWith,
  type StarterSpawn,
  type StarterSpawnOptions,
} from "./supabase/support/cli-output-starter";
import type { CaptureChild, CaptureReadable } from "./supabase/support/cli-output-capture";

const joinText = (...parts: string[]): string => parts.join("");
const SYNTHETIC_URL = joinText(
  "postgresql",
  "://",
  "synthetic-user",
  ":",
  "synthetic-pass-73",
  "@",
  "db.heedhjdqzkfdspaufagx.supabase.co",
  ":5432/postgres",
);
const SYNTHETIC_PASSWORD = "synthetic-pass-73";
const syntheticUrl = (host: string, suffix: string): string =>
  joinText("postgresql://", "synthetic", ":", "secret", "@", host, suffix);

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
    /^(?:ADAPTER_RESULT fail:[a-z0-9-]+|\{"ok":(?:true|false)(?:,"outcome":"(?:UP_TO_DATE|DRY_RUN_PENDING|FINISHED|LISTED)")?(?:,"versions":\[(?:"\d{14}"(?:,"\d{14}")*)?\])?(?:,"unexpected":\{"hasRoles":(?:true|false),"hasSeeds":(?:true|false),"hasVault":(?:true|false),"hasExtraMigrations":(?:true|false)\})?(?:,"reason":"(?:nonzero-exit|stdout-unrecognised|stderr-unrecognised|credential-pattern|size-exceeded|parse-error|output-withheld)")?\})$/,
  );
  expect(outcome.line).not.toContain(SYNTHETIC_URL);
  expect(outcome.line).not.toContain(SYNTHETIC_PASSWORD);
}

describe("fixed Supabase CLI starter", () => {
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

  it("constructs only the approved target operation and restricted spawn configuration", async () => {
    const child = new FakeChild();
    let capturedOptions: StarterSpawnOptions | undefined;
    const start: StarterSpawn = vi.fn((executable, args, options) => {
      capturedOptions = options;
      expect(executable).toBe(awaitableExecutable);
      expect(args).toEqual(["db", "push", "--dry-run", `--remote=${SYNTHETIC_URL}`]);
      expect(options.shell).toBe(false);
      expect(options.stdio).toEqual(["ignore", "pipe", "pipe"]);
      expect(options.windowsHide).toBe(true);
      expect(options.cwd).toBe(options.env.HOME);
      expect(readdirSync(options.cwd).sort()).toEqual(["supabase", "tmp"]);
      expect(readdirSync(join(options.cwd, "supabase")).sort()).toEqual(["config.toml", "migrations"]);
      expect(Object.keys(options.env).sort()).toEqual(["HOME", "NODE_ENV", "NO_COLOR", "PATH", "TERM", "TMPDIR"]);
      expect(options.env.NODE_ENV).toBe("production");
      expect(options.env.PATH).toBe("/usr/bin:/bin");
      expect(options.env.NO_COLOR).toBe("1");
      expect(options.env.TERM).toBe("dumb");
      expect(options.env.TMPDIR.startsWith(`${options.cwd}/`)).toBe(true);
      expect(existsSync(options.env.HOME)).toBe(true);
      expect(existsSync(options.env.TMPDIR)).toBe(true);
      emitClose(child, [bytes("Remote database is up to date.\n")], [], 0);
      return child;
    });
    const awaitableExecutable = await resolvePinnedSupabaseCliBinary();

    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let result: AdapterOutcome;
    try {
      result = await runNailUpDevDryRunWith(SYNTHETIC_URL, start);
    } finally {
      log.mockRestore();
      error.mockRestore();
    }

    expect(result.ok).toBe(true);
    expect(JSON.parse(result.line).outcome).toBe("UP_TO_DATE");
    safeLine(result);
    expect(start).toHaveBeenCalledTimes(1);
    expect(capturedOptions).toBeDefined();
    expect(capturedOptions && existsSync(capturedOptions.env.HOME)).toBe(false);
    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    ["unexpected hostname", syntheticUrl("other.supabase.co", "/postgres")],
    ["unexpected port", syntheticUrl("db.heedhjdqzkfdspaufagx.supabase.co", ":6543/postgres")],
    [
      "query options",
      syntheticUrl(
        "db.heedhjdqzkfdspaufagx.supabase.co",
        joinText("/postgres?", "ssl", "mode", "=", "dis", "able"),
      ),
    ],
    ["empty query", syntheticUrl("db.heedhjdqzkfdspaufagx.supabase.co", "/postgres?")],
    ["fragment", syntheticUrl("db.heedhjdqzkfdspaufagx.supabase.co", "/postgres#fragment")],
    ["wrong database path", syntheticUrl("db.heedhjdqzkfdspaufagx.supabase.co", "/other")],
    ["malformed URL", "not-a-database-url"],
  ])("rejects %s without starting a child", async (_label, url) => {
    const start = vi.fn<StarterSpawn>(() => {
      throw new Error(SYNTHETIC_PASSWORD);
    });
    const outcome = await runNailUpDevDryRunWith(url, start);
    expect(outcome).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:starter-target",
      exit: 1,
    });
    expect(start).not.toHaveBeenCalled();
    safeLine(outcome);
  });

  it("keeps legitimate empty stdout on a synthetic dry-run result", async () => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(child, [], [bytes("DRY RUN: migrations will *not* be pushed to the database.\n")], 0);
      return child;
    };
    const outcome = await runNailUpDevDryRunWith(SYNTHETIC_URL, start);
    expect(outcome.ok).toBe(true);
    expect(JSON.parse(outcome.line).outcome).toBe("DRY_RUN_PENDING");
    safeLine(outcome);
  });

  it("withholds both synthetic streams on nonzero exit", async () => {
    const child = new FakeChild();
    const start: StarterSpawn = () => {
      emitClose(child, [bytes(SYNTHETIC_URL)], [bytes(SYNTHETIC_PASSWORD)], 2);
      return child;
    };
    const outcome = await runNailUpDevDryRunWith(SYNTHETIC_URL, start);
    expect(JSON.parse(outcome.line).reason).toBe("nonzero-exit");
    safeLine(outcome);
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
    const outcome = await runNailUpDevDryRunWith(SYNTHETIC_URL, start);
    expect(JSON.parse(outcome.line).reason).toBe(reason);
    safeLine(outcome);
  });

  it("returns fixed output for launch errors without leaking the error message", async () => {
    const outcome = await runNailUpDevDryRunWith(SYNTHETIC_URL, () => {
      throw new Error(SYNTHETIC_PASSWORD);
    });
    expect(outcome.line).toBe("ADAPTER_RESULT fail:capture-launch");
    safeLine(outcome);
  });

  it.each(["process", "stdout", "stderr"] as const)(
    "returns fixed output for %s errors",
    async (source) => {
      const child = new FakeChild();
      const outcomePromise = runNailUpDevDryRunWith(SYNTHETIC_URL, () => {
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
    const abnormalOutcome = await runNailUpDevDryRunWith(SYNTHETIC_URL, () => {
      queueMicrotask(() => abnormal.close(null, "SIGTERM"));
      return abnormal;
    });
    expect(abnormalOutcome.line).toBe("ADAPTER_RESULT fail:capture-abnormal-exit");
    safeLine(abnormalOutcome);

    const oversized = new FakeChild();
    const overflowOutcome = await runNailUpDevDryRunWith(SYNTHETIC_URL, () => {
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
