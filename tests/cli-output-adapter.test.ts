// @vitest-environment node
/**
 * Tests for the local-only CLI-output adapter.
 *
 * All payloads are synthetic canaries. No real CLI output, credential,
 * `.env*` content or network access is involved. The tests prove:
 *   - the adapter maps every approved success structure to the extractor's
 *     fixed-safe JSON result;
 *   - non-zero exit withholds all CLI text;
 *   - unknown output is withheld wholesale by the extractor;
 *   - only the approved output grammar (ADAPTER_RESULT failure lines or the
 *     extractor JSON) can ever be emitted;
 *   - credential-shaped canaries never appear in adapter output;
 *   - malformed, non-canonical, oversized and invalid-UTF-8 envelopes fail
 *     closed with fixed codes;
 *   - the adapter and entrypoint never invoke the Supabase CLI, spawn a
 *     process, read the environment, add a database driver import, or weaken
 *     any boundary.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { AdapterOutcome, ExtractCliOutput, ParsedEnvelope } from "./supabase/support/cli-output-adapter";
import { adapterMainWith, parseEnvelope } from "./supabase/support/cli-output-adapter";
import { extractCliOutput } from "./supabase/support/cli-output-extractor";

// ---------------------------------------------------------------------------
// Synthetic canaries (assembled from fragments; none is a real credential)
// ---------------------------------------------------------------------------
const j = (...p: string[]): string => p.join("");
const CRED_URL = j("postgresql", "://", "syn-user", ":", "syn-pass99", "@", "db.syn-host.test", ":5432", "/postgres");
const CRED_USER = "syn-user";
const CRED_PASS = "syn-pass99";
const CRED_HOST = "db.syn-host.test";
const SQL_CANARY = "SELECT syn_col FROM syn_secret_table WHERE syn_val = 'syn-data'";
const ERROR_DETAIL = "syn-error-detail-9f3a";
const ESC = "\x1b";
const ANSI_BOLD = j(ESC, "[1m");
const ANSI_RESET = j(ESC, "[0m");

const V1 = "20261229135531";

// ---------------------------------------------------------------------------
// Envelope builder (mirrors the documented user-side capture snippet)
// ---------------------------------------------------------------------------
function b64(text: string): string {
  return Buffer.from(text, "utf8").toString("base64");
}
function envelope(exitCode: number, stdout: string, stderr: string): string {
  return `EXIT ${exitCode}\nSTDOUT ${b64(stdout)}\nSTDERR ${b64(stderr)}\n`;
}

function run(input: string): AdapterOutcome {
  return adapterMainWith(extractCliOutput, input);
}
function lineOf(o: AdapterOutcome): string {
  return o.line;
}

// Strict grammar for every possible adapter output line.
const ADAPTER_LINE_RE =
  /^(?:ADAPTER_RESULT fail:[a-z0-9-]+|\{"ok":(?:true|false)(?:,"outcome":"(?:UP_TO_DATE|DRY_RUN_PENDING|DRY_RUN_NO_PENDING|FINISHED|LISTED|OUTPUT_WITHHELD)")?(?:,"versions":\[(?:"\d{14}"(?:,"\d{14}")*)?\])?(?:,"unexpected":\{"hasRoles":(?:true|false),"hasSeeds":(?:true|false),"hasVault":(?:true|false),"hasExtraMigrations":(?:true|false)\})?(?:,"reason":"(?:nonzero-exit|stdout-unrecognised|stderr-unrecognised|credential-pattern|size-exceeded|parse-error|output-withheld)")?\})$/;

function assertGrammar(o: AdapterOutcome): void {
  expect(lineOf(o)).toMatch(ADAPTER_LINE_RE);
}
function assertNoCanary(text: string): void {
  for (const c of [CRED_URL, CRED_PASS, CRED_USER, CRED_HOST, SQL_CANARY, ERROR_DETAIL]) {
    expect(text).not.toContain(c);
  }
}

// ---------------------------------------------------------------------------
// 1. Approved success structures map to extractor results
// ---------------------------------------------------------------------------
describe("approved success structures", () => {
  it("maps an UP_TO_DATE envelope (empty stderr payload)", () => {
    const o = run(envelope(0, "Remote database is up to date.\n", ""));
    expect(o.ok).toBe(true);
    expect(JSON.parse(lineOf(o))).toEqual({
      ok: true,
      outcome: "UP_TO_DATE",
      versions: [],
      unexpected: { hasRoles: false, hasSeeds: false, hasVault: false, hasExtraMigrations: false },
    });
    assertGrammar(o);
  });

  it("maps a DRY_RUN_PENDING envelope with the migration bullet", () => {
    const stderr =
      "DRY RUN: migrations will *not* be pushed to the database.\n" +
      "Would push these migrations:\n" +
      ` \u2022 ${V1}_private_schema_and_helpers.sql\n`;
    const o = run(envelope(0, "Finished supabase db push.\n", stderr));
    expect(o.ok).toBe(true);
    const parsed = JSON.parse(lineOf(o));
    expect(parsed.outcome).toBe("DRY_RUN_PENDING");
    expect(parsed.versions).toEqual([V1]);
    assertGrammar(o);
  });

  it("maps a LISTED envelope (migration-list JSON stdout, empty stderr)", () => {
    const stdout = JSON.stringify({
      migrations: [{ local: V1, remote: V1, time: "2026-12-29 13:55:31" }],
      message: "Migrations listed",
    });
    const o = run(envelope(0, stdout, ""));
    expect(o.ok).toBe(true);
    expect(JSON.parse(lineOf(o)).versions).toEqual([V1]);
    assertGrammar(o);
  });

  it("maps a FINISHED envelope with applying and consent lines", () => {
    const stderr =
      `Applying migration ${V1}_private_schema_and_helpers.sql...\n` +
      "Confirmed by --yes: Apply 1 migration on custom Postgres (db.host.test:5432)";
    const o = run(envelope(0, "Finished supabase db push.", stderr));
    expect(o.ok).toBe(true);
    expect(JSON.parse(lineOf(o)).versions).toEqual([V1]);
    assertGrammar(o);
  });

  it("preserves legitimate empty stderr for a FINISHED response", () => {
    const o = run(envelope(0, "Finished supabase db push.", ""));
    expect(o.ok).toBe(true);
    expect(JSON.parse(lineOf(o)).outcome).toBe("FINISHED");
    assertGrammar(o);
  });

  it("round-trips ANSI-decorated success output through the envelope", () => {
    const stdout = j(ANSI_BOLD, "Remote database is up to date.", ANSI_RESET, "\n");
    const o = run(envelope(0, stdout, ""));
    expect(o.ok).toBe(true);
    assertGrammar(o);
  });
});

// ---------------------------------------------------------------------------
// 2. Non-zero exit withholds all CLI text; unknown output withheld wholesale
// ---------------------------------------------------------------------------
describe("failure paths through the extractor", () => {
  it("withholds everything on a non-zero exit even when stdout looks like success", () => {
    const o = run(envelope(1, "Remote database is up to date.\n", ""));
    expect(o.ok).toBe(false);
    expect(lineOf(o)).toBe('{"ok":false,"reason":"nonzero-exit"}');
    assertGrammar(o);
  });

  it("withholds unknown stdout wholesale at exit zero", () => {
    const o = run(envelope(0, "Completely unrecognised CLI banner\n", ""));
    expect(o.ok).toBe(false);
    expect(JSON.parse(lineOf(o)).reason).toBe("stdout-unrecognised");
    assertGrammar(o);
  });

  it("withholds credential-bearing stdout at exit zero", () => {
    const o = run(envelope(0, CRED_URL, ""));
    expect(JSON.parse(lineOf(o)).reason).toBe("credential-pattern");
    assertGrammar(o);
    assertNoCanary(lineOf(o));
  });

  it("projects only approved extractor fields and withholds extractor exceptions", () => {
    const contaminated = {
      ok: true as const,
      outcome: "UP_TO_DATE" as const,
      versions: [],
      unexpected: { hasRoles: false, hasSeeds: false, hasVault: false, hasExtraMigrations: false },
      secret: CRED_PASS,
    };
    const projected = adapterMainWith(
      (() => contaminated) as ExtractCliOutput,
      envelope(0, "", ""),
    );
    expect(projected.line).not.toContain(CRED_PASS);
    expect(JSON.parse(projected.line)).toEqual({
      ok: true,
      outcome: "UP_TO_DATE",
      versions: [],
      unexpected: { hasRoles: false, hasSeeds: false, hasVault: false, hasExtraMigrations: false },
    });

    const thrown = adapterMainWith(
      (() => { throw new Error(CRED_PASS); }) as ExtractCliOutput,
      envelope(0, "", ""),
    );
    expect(thrown).toEqual({ ok: false, line: "ADAPTER_RESULT fail:unexpected", exit: 1 });
    assertNoCanary(thrown.line);
  });
});

// ---------------------------------------------------------------------------
// 3. Envelope validation fails closed with fixed codes
// ---------------------------------------------------------------------------
describe("envelope validation", () => {
  const cases: Array<{ label: string; input: string; code: string }> = [
    { label: "wrong first-line prefix", input: "BAD 0\nSTDOUT QQ==\nSTDERR QQ==\n", code: "envelope-shape" },
    { label: "wrong stdout prefix", input: "EXIT 0\nOUT QQ==\nSTDERR QQ==\n", code: "envelope-shape" },
    { label: "wrong stderr prefix", input: "EXIT 0\nSTDOUT QQ==\nERR QQ==\n", code: "envelope-shape" },
    { label: "missing trailing newline", input: "EXIT 0\nSTDOUT QQ==\nSTDERR QQ==", code: "envelope-shape" },
    { label: "extra fourth line", input: "EXIT 0\nSTDOUT QQ==\nSTDERR QQ==\nextra\n", code: "envelope-shape" },
    { label: "non-numeric exit code", input: "EXIT x\nSTDOUT QQ==\nSTDERR QQ==\n", code: "envelope-exit-code" },
    { label: "empty exit token", input: "EXIT \nSTDOUT QQ==\nSTDERR QQ==\n", code: "envelope-shape" },
    { label: "base64 charset violation", input: "EXIT 0\nSTDOUT QQ!:\nSTDERR QQ==\n", code: "envelope-base64" },
    { label: "base64 length not multiple of four", input: "EXIT 0\nSTDOUT QQQ\nSTDERR QQ==\n", code: "envelope-base64" },
    { label: "non-canonical base64 re-encoding", input: "EXIT 0\nSTDOUT QR==\nSTDERR QQ==\n", code: "envelope-base64" },
    { label: "invalid UTF-8 bytes decode to U+FFFD", input: "EXIT 0\nSTDOUT //8=\nSTDERR QQ==\n", code: "stream-utf8" },
  ];

  for (const { label, input, code } of cases) {
    it(`fails closed on ${label}`, () => {
      const parsed: ParsedEnvelope = parseEnvelope(input);
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.code).toBe(code);
      const o = run(input);
      expect(o.ok).toBe(false);
      expect(lineOf(o)).toBe(`ADAPTER_RESULT fail:${code}`);
      assertGrammar(o);
    });
  }

  it("fails closed on an oversized envelope before decoding anything", () => {
    const huge = "EXIT 0\nSTDOUT " + "A".repeat(300000) + "\nSTDERR QQ==\n";
    const parsed = parseEnvelope(huge);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.code).toBe("envelope-oversize");
    const o = run(huge);
    expect(lineOf(o)).toBe("ADAPTER_RESULT fail:envelope-oversize");
    assertGrammar(o);
  });

  it("accepts empty stream payloads for both streams", () => {
    const parsed = parseEnvelope("EXIT 0\nSTDOUT \nSTDERR \n");
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.exitCode).toBe(0);
      expect(parsed.stdout).toBe("");
      expect(parsed.stderr).toBe("");
    }
  });

  it("rejects negative, non-canonical and out-of-range exit statuses", () => {
    for (const token of ["-1", "00", "256"]) {
      const parsed = parseEnvelope(`EXIT ${token}\nSTDOUT \nSTDERR \n`);
      expect(parsed).toEqual({ ok: false, code: "envelope-exit-code" });
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Only approved grammar is ever emitted; canaries never leak
// ---------------------------------------------------------------------------
describe("output grammar and canary containment", () => {
  const payloads: Array<{ label: string; stdout: string; stderr: string; exit: number }> = [
    { label: "credential URL in stdout", stdout: CRED_URL, stderr: "", exit: 0 },
    { label: "credential URL in stderr", stdout: "Remote database is up to date.\n", stderr: CRED_URL, exit: 0 },
    { label: "SQL canary in stderr failure", stdout: "", stderr: `ERROR: ${SQL_CANARY}\n`, exit: 1 },
    { label: "error detail in stderr failure", stdout: "", stderr: `Detail: ${ERROR_DETAIL}\n`, exit: 1 },
    { label: "ANSI-wrapped credential in stdout", stdout: j(ANSI_BOLD, CRED_URL, ANSI_RESET), stderr: "", exit: 0 },
    { label: "percent-encoded userinfo in stdout", stdout: j("postgresql://", "user", "%40", CRED_HOST, "/db"), stderr: "", exit: 0 },
    { label: "password query parameter in stderr", stdout: "", stderr: j("conn?", "password", "=", CRED_PASS), exit: 0 },
    { label: "malformed JSON stdout with embedded secret-looking value", stdout: `{"credential": "${CRED_PASS}"}`, stderr: "", exit: 0 },
    { label: "unknown banner with host-shaped text", stdout: `custom Postgres (${CRED_HOST}:5432)`, stderr: "", exit: 0 },
  ];

  for (const p of payloads) {
    it(`emits only approved grammar and no canary for: ${p.label}`, () => {
      const o = run(envelope(p.exit, p.stdout, p.stderr));
      assertGrammar(o);
      assertNoCanary(lineOf(o));
      assertNoCanary(JSON.stringify(o));
    });
  }
});

// ---------------------------------------------------------------------------
// 5. Source guards: the adapter never invokes the CLI, spawns, reads env or
//    imports pg; it consumes the extractor as its single source of truth.
// ---------------------------------------------------------------------------
describe("adapter source guards", () => {
  const read = (rel: string): string =>
    readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
  const readEntry = (): string =>
    read("./supabase/support/cli-output-adapter.entry.mjs");

  it("adapter and entrypoint contain no execution, environment or network surface", () => {
    for (const src of [
      read("./supabase/support/cli-output-adapter.ts"),
      readEntry(),
    ]) {
      expect(src).not.toMatch(/child_process/);
      expect(src).not.toMatch(/\bspawn\s*\(/);
      expect(src).not.toMatch(/\bexec(?:File|Sync)?\s*\(/);
      expect(src).not.toMatch(/node:net/);
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toMatch(/node:process/);
      // Real process-API member access only; prose uses of the word pass.
      expect(src).not.toMatch(/\bprocess\s*\.\s*(env|argv|stdout|stderr|exit|exitCode|version|cwd|pid|binding)\b/);
      expect(src).not.toMatch(/process\s*\[/);
      expect(src).not.toMatch(/import\.meta\.env/);
      expect(src).not.toMatch(/from\s+"pg"/);
      expect(src).not.toMatch(/require\s*\(/);
      // No credential-shaped URL literal and no secret-name read anywhere.
      expect(src).not.toMatch(/:[^/@\s]+@/);
    }
  });

  it("adapter wires the extractor as an explicit parameter rather than duplicating its logic", () => {
    const src = read("./supabase/support/cli-output-adapter.ts");
    expect(src).toContain("adapterMainWith(extract: ExtractCliOutput, input: string)");
    expect(src).toMatch(/import type \{ CliExtractResult, CliRunResult(?:, RedactionCode)? \} from "\.\/cli-output-extractor"/);
    // No value import of the extractor: the entrypoint supplies it at runtime.
    expect(src).not.toMatch(/from "\.\/cli-output-extractor\.ts"/);
    expect(src).not.toMatch(/Remote database is up to date/);
  });

  it("entrypoint wires the extractor and adapter with explicit .ts specifiers and reads fd 0 only", () => {
    const src = readEntry();
    expect(src).toContain('from "./cli-output-extractor.ts"');
    expect(src).toContain('from "./cli-output-adapter.ts"');
    expect(src).toContain("adapterMainWith(extractCliOutput, input)");
    expect(src).toContain("readSync(0");
    expect(src).not.toMatch(/readSync\([^0]/);
  });

  it("entrypoint has only fixed output sites and fails closed with a fixed error", () => {
    const src = readEntry();
    const logs = src.match(/console\.log\(/g) ?? [];
    expect(logs.length).toBe(3);
    expect(src).toContain('console.log("ADAPTER_RESULT fail:stdin-unreadable")');
    expect(src).toContain('console.log("ADAPTER_RESULT fail:envelope-oversize")');
    expect(src).toContain("console.log(outcome.line)");
    expect(src).toContain('throw new Error("adapter-failed")');
  });

  it("entrypoint never references the CLI, credentials, the environment or network", () => {
    const src = readEntry();
    expect(src).not.toMatch(/supabase\s+(db|migration|gen|login|link)\b/);
    expect(src).not.toMatch(/child_process/);
    expect(src).not.toMatch(/\bfetch\s*\(/);
    expect(src).not.toMatch(/node:net/);
    expect(src).not.toMatch(/process\s*\.\s*(env|argv|stdout|stderr|exit|exitCode|version|cwd|pid|binding)\b/);
    expect(src).not.toMatch(/:[^/@\s]+@/);
  });
});

// ---------------------------------------------------------------------------
// 6. Entrypoint contract (source-level; runtime behaviour was probed directly
//    with node and synthetic envelopes during implementation and recorded in
//    the implementation notes. Spawning processes from this test file is prohibited
//    by the Tier 1 connection rule for files under tests/, so the entrypoint
//    is verified here by its source contract instead.)
// ---------------------------------------------------------------------------
describe("entrypoint contract", () => {
  const readEntry = (): string =>
    readFileSync(fileURLToPath(new URL("./supabase/support/cli-output-adapter.entry.mjs", import.meta.url)), "utf8");

  it("delegates to adapterMainWith and reads bounded standard input only", () => {
    const src = readEntry();
    expect(src).toContain('import { adapterMainWith, MAX_ENVELOPE_BYTES } from "./cli-output-adapter.ts"');
    expect(src).toContain("readSync(0");
    expect(src).not.toMatch(/readSync\([^0]/);
    expect(src).toContain("MAX_ENVELOPE_BYTES + 1 - total");
  });

  it("never references the CLI, credentials, the environment or network", () => {
    const src = readEntry();
    expect(src).not.toMatch(/supabase\s+(db|migration|gen|login|link)\b/);
    expect(src).not.toMatch(/child_process/);
    expect(src).not.toMatch(/\bfetch\s*\(/);
    expect(src).not.toMatch(/node:net/);
    expect(src).not.toMatch(/:[^/@\s]+@/);
  });

  it("routes malformed input through the fixed adapter failure path", () => {
    const outcome = run("EXIT 0\nSTDOUT invalid!\nSTDERR \n");
    expect(outcome).toEqual({
      ok: false,
      line: "ADAPTER_RESULT fail:envelope-base64",
      exit: 1,
    });
    assertGrammar(outcome);
  });
});
