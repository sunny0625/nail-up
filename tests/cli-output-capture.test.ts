// @vitest-environment node
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { AdapterOutcome, ExtractCliOutput } from "./supabase/support/cli-output-adapter";
import {
  MAX_CAPTURE_STREAM_BYTES,
  captureChildOutputWith,
  type CaptureChild,
  type CaptureReadable,
} from "./supabase/support/cli-output-capture";
import { extractCliOutput } from "./supabase/support/cli-output-extractor";

const j = (...parts: string[]): string => parts.join("");
const CRED = j("postgresql", "://", "syn-user", ":", "syn-pass99", "@", "db.syn-host.test", "/postgres");
const CRED_PASS = "syn-pass99";
const VERSION = "20261229135531";

class SyntheticReadable extends EventEmitter implements CaptureReadable {}

class SyntheticChild extends EventEmitter implements CaptureChild {
  readonly stdout = new SyntheticReadable();
  readonly stderr = new SyntheticReadable();
  readonly kill = vi.fn((signal: "SIGKILL") => signal === "SIGKILL");

  close(code: number | null, signal: string | null = null): void {
    this.emit("close", code, signal);
  }
}

function scheduledChild(
  stdout: readonly Uint8Array[],
  stderr: readonly Uint8Array[],
  code: number | null,
  signal: string | null = null,
): { readonly child: SyntheticChild; readonly start: () => SyntheticChild } {
  const child = new SyntheticChild();
  return {
    child,
    start: () => {
      queueMicrotask(() => {
        for (const chunk of stdout) child.stdout.emit("data", chunk);
        for (const chunk of stderr) child.stderr.emit("data", chunk);
        child.close(code, signal);
      });
      return child;
    },
  };
}

function text(value: string): Buffer {
  return Buffer.from(value, "utf8");
}

function line(outcome: AdapterOutcome): string {
  return outcome.line;
}

function expectSafeLine(outcome: AdapterOutcome, reason?: string): void {
  expect(line(outcome)).toMatch(
    /^(?:ADAPTER_RESULT fail:[a-z0-9-]+|\{"ok":(?:true|false)(?:,"outcome":"(?:UP_TO_DATE|DRY_RUN_PENDING|DRY_RUN_NO_PENDING|FINISHED|LISTED)")?(?:,"versions":\[(?:"\d{14}"(?:,"\d{14}")*)?\])?(?:,"unexpected":\{"hasRoles":(?:true|false),"hasSeeds":(?:true|false),"hasVault":(?:true|false),"hasExtraMigrations":(?:true|false)\})?(?:,"reason":"(?:nonzero-exit|stdout-unrecognised|stderr-unrecognised|credential-pattern|size-exceeded|parse-error|output-withheld)")?\})$/,
  );
  if (reason !== undefined) expect(JSON.parse(line(outcome)).reason).toBe(reason);
  expect(line(outcome)).not.toContain(CRED_PASS);
  expect(line(outcome)).not.toContain(CRED);
}

describe("in-memory process capture bridge", () => {
  const cases: Array<{ name: string; stdout: string; stderr: string; outcome: string }> = [
    {
      name: "UP_TO_DATE with empty stderr",
      stdout: "Remote database is up to date.\n",
      stderr: "",
      outcome: "UP_TO_DATE",
    },
    {
      name: "DRY_RUN_PENDING with source-confirmed finished stdout",
      stdout: "Finished supabase db push.\n",
      stderr:
        "DRY RUN: migrations will *not* be pushed to the database.\n" +
        "Would push these migrations:\n" +
        ` • ${VERSION}_create_test.sql\n`,
      outcome: "DRY_RUN_PENDING",
    },
    {
      name: "LISTED with empty stderr",
      stdout: JSON.stringify({
        migrations: [{ local: VERSION, remote: VERSION, time: "2026-12-29 13:55:31" }],
        message: "Migrations listed",
      }),
      stderr: "",
      outcome: "LISTED",
    },
    {
      name: "FINISHED with empty stderr",
      stdout: "Finished supabase db push.",
      stderr: "",
      outcome: "FINISHED",
    },
  ];

  for (const fixture of cases) {
    it(`extracts only the approved result for ${fixture.name}`, async () => {
      const { start } = scheduledChild([text(fixture.stdout)], [text(fixture.stderr)], 0);
      const outcome = await captureChildOutputWith(start, extractCliOutput);
      expect(outcome.ok).toBe(true);
      expect(JSON.parse(line(outcome)).outcome).toBe(fixture.outcome);
      expectSafeLine(outcome);
    });
  }

  it("passes non-zero status to the extractor and withholds both streams", async () => {
    const { start } = scheduledChild([text(CRED)], [text(`ERROR ${CRED_PASS}`)], 2);
    const outcome = await captureChildOutputWith(start, extractCliOutput);
    expectSafeLine(outcome, "nonzero-exit");
    expect(outcome.exit).toBe(1);
  });

  it.each([
    ["unrecognized output", "Unexpected synthetic banner", "stdout-unrecognised"],
    ["malformed output", '{"migrations":[{"local":"bad"}', "stdout-unrecognised"],
  ])("withholds %s", async (_label, stdout, reason) => {
    const { start } = scheduledChild([text(stdout)], [], 0);
    const outcome = await captureChildOutputWith(start, extractCliOutput);
    expectSafeLine(outcome, reason);
  });

  it("rejects 65,537-byte stdout and requests immediate termination", async () => {
    const { child, start } = scheduledChild([Buffer.alloc(MAX_CAPTURE_STREAM_BYTES + 1, 0x78)], [], 0);
    const outcome = await captureChildOutputWith(start, extractCliOutput);
    expect(outcome).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:capture-output-oversize",
      exit: 1,
    });
    expect(child.kill).toHaveBeenCalledWith("SIGKILL");
    expectSafeLine(outcome);
  });

  it("bounds combined envelope size while accepting each stream at its cap", async () => {
    const max = Buffer.alloc(MAX_CAPTURE_STREAM_BYTES, 0x78);
    const { start } = scheduledChild([max], [max], 0);
    const outcome = await captureChildOutputWith(start, extractCliOutput);
    expectSafeLine(outcome, "stdout-unrecognised");
    expect(outcome.line).not.toContain("envelope-oversize");
  });

  it("withholds credential canaries from either captured stream", async () => {
    for (const [stdout, stderr] of [[CRED, ""], ["", CRED]] as const) {
      const { start } = scheduledChild([text(stdout)], [text(stderr)], 0);
      const outcome = await captureChildOutputWith(start, extractCliOutput);
      expectSafeLine(outcome, "credential-pattern");
    }
  });

  it("returns fixed failures for launch, process, stream and abnormal-close errors", async () => {
    const launchError = await captureChildOutputWith(() => {
      throw new Error(CRED_PASS);
    }, extractCliOutput);
    expect(launchError.line).toBe("ADAPTER_RESULT fail:capture-launch");

    const processError = new SyntheticChild();
    const processResult = captureChildOutputWith(() => processError, extractCliOutput);
    processError.emit("error", new Error(CRED_PASS));
    expect((await processResult).line).toBe("ADAPTER_RESULT fail:capture-process");
    expect(processError.kill).toHaveBeenCalledWith("SIGKILL");

    const streamError = new SyntheticChild();
    const streamResult = captureChildOutputWith(() => streamError, extractCliOutput);
    streamError.stdout.emit("error", new Error(CRED_PASS));
    expect((await streamResult).line).toBe("ADAPTER_RESULT fail:capture-stream");
    expect(streamError.kill).toHaveBeenCalledWith("SIGKILL");

    const abnormal = new SyntheticChild();
    const abnormalResult = captureChildOutputWith(() => abnormal, extractCliOutput);
    abnormal.close(null, "SIGTERM");
    expect((await abnormalResult).line).toBe("ADAPTER_RESULT fail:capture-abnormal-exit");
  });

  it("does not expose extractor exceptions or their messages", async () => {
    const { start } = scheduledChild([text("unrecognized")], [], 0);
    const throwingExtractor = (() => {
      throw new Error(CRED_PASS);
    }) as ExtractCliOutput;
    const outcome = await captureChildOutputWith(start, throwingExtractor);
    expect(outcome.line).toBe("ADAPTER_RESULT fail:unexpected");
    expectSafeLine(outcome);
  });

  it("contains no file, logging or process-launch implementation", () => {
    const source = readFileSync(
      fileURLToPath(new URL("./supabase/support/cli-output-capture.ts", import.meta.url)),
      "utf8",
    );
    expect(source).not.toMatch(/node:fs|console\.|writeFile|appendFile|node:child_process/);
    expect(source).not.toMatch(/\bspawn\s*\(|\bexec(?:File|Sync)?\s*\(/);
  });
});
