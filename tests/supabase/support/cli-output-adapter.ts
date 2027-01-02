// Local-only output-processing adapter for a future user-executed RMAP command.
//
// Contract (design.md section H and the Task 18.2 operational plan):
//   * The USER runs the approved Supabase CLI command in their own terminal.
//   * The user pipes a three-line envelope into the adapter entrypoint
//     (cli-output-adapter.entry.mjs), which wires the extractor in:
//         EXIT <exit-code>
//         STDOUT <base64 of the captured stdout bytes>
//         STDERR <base64 of the captured stderr bytes>
//   * The adapter decodes the envelope IN MEMORY and hands the decoded
//     streams plus the exit status to the existing pure fail-closed extractor
//     supplied by the caller, yielding exactly one output line: the JSON
//     encoding of the extractor's CliExtractResult. Nothing else is emitted.
//   * Raw CLI text is never persisted, displayed, logged or forwarded. The
//     decoded buffers exist only for the duration of the adapter entrypoint.
//   * The adapter never invokes the Supabase CLI or any child process, never
//     reads the environment, never accepts a credential or a URL argument, and
//     never touches the network or a database.
//
// This module is pure and environment-free: it takes the extractor function as
// an explicit parameter (type-only import below), so TypeScript checks it
// without import-extension restrictions, Vitest wires it directly, and the
// Node entrypoint wires it at runtime with explicit .ts specifiers. The
// extractor remains the single source of truth for every fail-closed rule.
//
// Failure behaviour is fail-closed: any malformed envelope, oversized input,
// non-canonical base64, invalid UTF-8 (U+FFFD replacement detected) or an
// unexpected internal condition yields only the fixed line
//     ADAPTER_RESULT fail:<code>
// with a non-zero exit status. No decoded or encoded input text appears in any
// output.

import type { CliExtractResult, CliRunResult, RedactionCode } from "./cli-output-extractor";

export type ExtractCliOutput = (result: CliRunResult) => CliExtractResult;

// Hard input cap: 256 KiB of envelope text is far above any expected stream
// pair at this project's size, and bounds adapter memory unconditionally.
export const MAX_ENVELOPE_BYTES = 262144;

const B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

/** Fixed adapter failure codes. No input-derived text is ever included. */
export type AdapterFailCode =
  | "stdin-unreadable"
  | "envelope-oversize"
  | "envelope-shape"
  | "envelope-exit-code"
  | "envelope-base64"
  | "stream-utf8"
  | "capture-launch"
  | "capture-process"
  | "capture-stream"
  | "capture-abnormal-exit"
  | "capture-output-oversize"
  | "capture-unexpected"
  | "starter-platform"
  | "starter-target"
  | "target-url"
  | "target-config"
  | "target-scheme"
  | "target-host"
  | "target-port"
  | "target-database"
  | "target-credentials"
  | "target-query"
  | "target-sslmode"
  | "target-ca"
  | "starter-input"
  | "starter-runtime"
  | "starter-executable"
  | "starter-config"
  | "starter-ca-preflight"
  | "starter-migrations"
  | "starter-cleanup"
  | "starter-output"
  | "no-pending-migrations"
  | "unexpected";

export type AdapterOutcome =
  | { readonly ok: true; readonly line: string; readonly exit: 0 }
  | { readonly ok: false; readonly line: string; readonly exit: 1 };

function envelopeFail(code: AdapterFailCode): AdapterOutcome {
  return { ok: false, line: `ADAPTER_RESULT fail:${code}`, exit: 1 };
}

export function adapterFailure(code: AdapterFailCode): AdapterOutcome {
  return envelopeFail(code);
}

export type ParsedEnvelope =
  | {
      readonly ok: true;
      readonly exitCode: number;
      readonly stdout: string;
      readonly stderr: string;
    }
  | { readonly ok: false; readonly code: AdapterFailCode };

/**
 * Parses and validates the envelope, returning the decoded streams and exit
 * code, or a fixed failure code. Pure: no I/O, and no input text is output.
 */
export function parseEnvelope(input: string): ParsedEnvelope {
  try {
    if (input.length > MAX_ENVELOPE_BYTES) return { ok: false, code: "envelope-oversize" };

    // Exactly three lines terminated by one trailing newline.
    const lines = input.split("\n");
    if (lines.length !== 4 || lines[3] !== "") return { ok: false, code: "envelope-shape" };
    const [exitLine, stdoutLine, stderrLine] = lines as [string, string, string];

    if (!exitLine.startsWith("EXIT ") || exitLine.length === 5) return { ok: false, code: "envelope-shape" };
    const exitText = exitLine.slice(5);
    if (!/^(?:0|[1-9]\d{0,2})$/.test(exitText)) return { ok: false, code: "envelope-exit-code" };
    const exitCode = Number.parseInt(exitText, 10);
    if (exitCode > 255) return { ok: false, code: "envelope-exit-code" };

    // Each stream line must carry its prefix; the payload may legitimately be
    // empty (for example an empty stderr stream on a successful command).
    if (
      typeof stdoutLine !== "string" || !stdoutLine.startsWith("STDOUT ") ||
      typeof stderrLine !== "string" || !stderrLine.startsWith("STDERR ")
    ) {
      return { ok: false, code: "envelope-shape" };
    }

    const stdoutB64 = stdoutLine.slice("STDOUT ".length);
    const stderrB64 = stderrLine.slice("STDERR ".length);

    // Strict base64: charset, length % 4 == 0, and canonical re-encoding must
    // reproduce the input byte-for-byte (rejects trailing-bit garbage and every
    // non-canonical spelling). An empty payload means an empty stream.
    const decoded: string[] = [];
    for (const b64 of [stdoutB64, stderrB64]) {
      if (b64.length === 0) {
        decoded.push("");
        continue;
      }
      if (b64.length % 4 !== 0 || !B64_RE.test(b64)) {
        return { ok: false, code: "envelope-base64" };
      }
      const buf = Buffer.from(b64, "base64");
      if (buf.toString("base64") !== b64) return { ok: false, code: "envelope-base64" };
      const text = buf.toString("utf8");
      // A U+FFFD replacement character means the bytes were not valid UTF-8;
      // fail closed rather than pass silently-mangled text to the extractor.
      if (text.includes("\uFFFD")) return { ok: false, code: "stream-utf8" };
      decoded.push(text);
    }

    return { ok: true, exitCode, stdout: decoded[0]!, stderr: decoded[1]! };
  } catch {
    return { ok: false, code: "unexpected" };
  }
}

/**
 * Runs the adapter over an envelope string using the caller-supplied extractor
 * and returns the single output line plus the exit status the entrypoint
 * should produce. Pure and synchronous.
 */
export function adapterMainWith(extract: ExtractCliOutput, input: string): AdapterOutcome {
  const parsed = parseEnvelope(input);
  if (!parsed.ok) return envelopeFail(parsed.code);
  try {
    const result = toSafeExtractResult(extract({
      exitCode: parsed.exitCode,
      stdout: parsed.stdout,
      stderr: parsed.stderr,
    }));
    if (result === null) return envelopeFail("unexpected");
    const line = JSON.stringify(result);
    return result.ok
      ? { ok: true, line, exit: 0 }
      : { ok: false, line, exit: 1 };
  } catch {
    return envelopeFail("unexpected");
  }
}

function toSafeExtractResult(value: unknown): CliExtractResult | null {
  if (typeof value !== "object" || value === null) return null;
  const result = value as Record<string, unknown>;

  if (result.ok === false) {
    const reasons: readonly RedactionCode[] = [
      "nonzero-exit",
      "stdout-unrecognised",
      "stderr-unrecognised",
      "credential-pattern",
      "size-exceeded",
      "parse-error",
      "output-withheld",
    ] as const;
    if (typeof result.reason !== "string" || !reasons.includes(result.reason as RedactionCode)) {
      return null;
    }
    return { ok: false, reason: result.reason as RedactionCode };
  }

  const outcomes = [
    "UP_TO_DATE",
    "DRY_RUN_PENDING",
    "DRY_RUN_NO_PENDING",
    "FINISHED",
    "LISTED",
  ] as const;
  const versions: string[] = [];
  if (
    result.ok !== true ||
    typeof result.outcome !== "string" ||
    !outcomes.includes(result.outcome as (typeof outcomes)[number]) ||
    !Array.isArray(result.versions) ||
    typeof result.unexpected !== "object" ||
    result.unexpected === null
  ) {
    return null;
  }

  for (const version of result.versions) {
    if (typeof version !== "string" || !/^\d{14}$/.test(version)) return null;
    versions.push(version);
  }

  const unexpected = result.unexpected as Record<string, unknown>;
  if (
    typeof unexpected.hasRoles !== "boolean" ||
    typeof unexpected.hasSeeds !== "boolean" ||
    typeof unexpected.hasVault !== "boolean" ||
    typeof unexpected.hasExtraMigrations !== "boolean"
  ) {
    return null;
  }

  return {
    ok: true,
    outcome: result.outcome as Extract<CliExtractResult, { ok: true }>["outcome"],
    versions,
    unexpected: {
      hasRoles: unexpected.hasRoles,
      hasSeeds: unexpected.hasSeeds,
      hasVault: unexpected.hasVault,
      hasExtraMigrations: unexpected.hasExtraMigrations,
    },
  };
}
