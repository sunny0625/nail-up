/**
 * Fail-closed CLI output allowlist extractor.
 *
 * Purpose: before any raw CLI output reaches the conversation, logs, or any
 * persisted record, this module extracts only an explicitly approved set of
 * safe information from the success paths verified by the v3.8.0 source
 * investigation. Everything else — including every failure message, every
 * unrecognised line, and every output on a non-zero exit — is withheld.
 *
 * Design decision recorded in design.md "Output-redaction design" section,
 * approved 2026-12-29 (Path 2). Key boundaries from that approval:
 *
 * 1. Raw stdout/stderr never appear in any returned value or diagnostic.
 * 2. Failure messages are withheld wholesale; selective redaction is not used.
 * 3. Non-zero exit always produces OUTPUT_WITHHELD, regardless of output content.
 * 4. Any unrecognised, malformed, truncated, or uncertain output is withheld.
 * 5. Only structures verified by the v3.8.0 source investigation are extracted.
 * 6. No raw content in RedactionCode diagnostics — only fixed string codes.
 * 7. Synthetic fixtures validate the fail-closed contract and approved success
 *    structures only. They do not prove the complete real CLI grammar; the
 *    target-announcement stream, `--output-format json` behaviour for db push
 *    stderr, failure-output format and Windows encoding remain unestablished.
 *
 * Requirements: 23.5, OD-26 record (Task 7.2).
 */

// Maximum byte length accepted per stream. Output exceeding this is withheld.
const MAX_STREAM_BYTES = 65_536; // 64 KB

/** Fixed outcome tokens. OUTPUT_WITHHELD is the fail-closed result for every
 *  non-success path: non-zero exit, unrecognised output, parse failure, etc. */
export type CliOutcome =
  | "UP_TO_DATE"
  | "DRY_RUN_PENDING"
  | "DRY_RUN_NO_PENDING"
  | "FINISHED"
  | "LISTED"
  | "OUTPUT_WITHHELD";

/** Fixed diagnostic codes. No raw content (URL, host, SQL, exception message)
 *  appears in any code or in any value derived from it. */
export type RedactionCode =
  | "nonzero-exit"
  | "stdout-unrecognised"
  | "stderr-unrecognised"
  | "credential-pattern"
  | "size-exceeded"
  | "parse-error"
  | "output-withheld";

/** Unexpected-change indicators derived from allowlisted dry-run lines only.
 *
 *  `hasExtraMigrations` is always `false` in the value returned by
 *  `extractCliOutput`. It is a placeholder for caller-side comparison: the
 *  caller must compare `versions` against the local `supabase/migrations/`
 *  file list and treat any version absent from that list as an unexpected
 *  migration. The extractor cannot perform that comparison because it has no
 *  access to the local file system. This is documented in the design decision
 *  ("derived from allowlisted dry-run lines only") and the RMAP step 3
 *  dry-run review. */
export type UnexpectedChanges = {
  readonly hasRoles: boolean;
  readonly hasSeeds: boolean;
  readonly hasVault: boolean;
  readonly hasExtraMigrations: boolean;
};

/** The raw result from running a CLI process. Callers capture output without
 *  forwarding raw content. These strings are discarded after extraction. */
export type CliRunResult = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
};

/** Safe extracted information. The `ok: true` branch never contains raw CLI
 *  text. The `ok: false` branch carries only a fixed RedactionCode. */
export type CliExtractResult =
  | {
      readonly ok: true;
      readonly outcome: CliOutcome;
      readonly versions: readonly string[];
      readonly unexpected: UnexpectedChanges;
    }
  | { readonly ok: false; readonly reason: RedactionCode };

// ---------------------------------------------------------------------------
// ANSI stripping
// ---------------------------------------------------------------------------

// Built from fragments so the escape character itself does not appear as a
// literal in scanned source (Requirement 24.23). \x1b is ESC.
const ESC = "\x1b";
// Matches ESC [ ... final-byte sequences (CSI) and ESC char sequences.
const ANSI_RE = new RegExp(
  ESC + "(?:\\[(?:[0-9;]*)[a-zA-Z]|[^\\[])",
  "g",
);

function stripAnsi(text: string): string {
  return text.replace(ANSI_RE, "");
}

// ---------------------------------------------------------------------------
// Credential-pattern detection
// ---------------------------------------------------------------------------
// Fragments are joined at runtime so prohibited literals do not appear in
// source (Requirement 24.23). These patterns detect credential-bearing text
// that must never reach output.

// Matches :// (URL scheme separator followed by authority)
const CRED_SCHEME = new RegExp(":" + "/" + "/");
// Matches user:password@ (userinfo with password in URL authority)
const CRED_USERINFO = new RegExp(":[^/@\\s]+" + "@");
// Matches ?password= or &password= (query-parameter password)
const CRED_QUERY = new RegExp("[?&]" + "password" + "=", "i");
// Matches percent-encoded @ (%40) or : (%3A) used to escape userinfo
const CRED_PCT_AT = new RegExp("%" + "40", "i");
const CRED_PCT_COLON = new RegExp("%" + "3[Aa]");

function containsCredentialPattern(text: string): boolean {
  return (
    CRED_SCHEME.test(text) ||
    CRED_USERINFO.test(text) ||
    CRED_QUERY.test(text) ||
    CRED_PCT_AT.test(text) ||
    CRED_PCT_COLON.test(text)
  );
}

// ---------------------------------------------------------------------------
// 14-digit version validation
// ---------------------------------------------------------------------------

const VERSION_RE = /^\d{14}$/;

function isValidVersion(v: string): boolean {
  return VERSION_RE.test(v);
}

// ---------------------------------------------------------------------------
// Success-path matchers
// (All string literals are from the v3.8.0 source investigation in design.md)
// ---------------------------------------------------------------------------

// db push — stdout success lines (exact, after ANSI strip and trim)
const STDOUT_UP_TO_DATE = "Remote database is up to date.";
const STDOUT_FINISHED = "Finished supabase db push.";

// db push dry-run — stderr indicators (substring, from push.integration.test.ts)
const STDERR_DRY_RUN = "DRY RUN: migrations will *not* be pushed to the database.";
const STDERR_WOULD_PUSH = "Would push these migrations:";

// Unexpected-change stderr indicators from push.integration.test.ts lines 1224-1227
const STDERR_WOULD_ROLES = "Would create custom roles";
const STDERR_WOULD_SEEDS = "Would seed these files:";
// Vault: "Skipping migrations" appears when vault differs but we treat any
// unrecognised vault mention as an unexpected-change indicator
const STDERR_SKIP_VAULT = "Skipping migrations";

// migration list — JSON structure verified in list.integration.test.ts lines 260-271
// Rows have shape: { local: string; remote: string; time: string }
const LIST_MESSAGE = "Migrations listed";
const TIME_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const VERSION_OR_EMPTY_RE = /^(\d{14})?$/;

// Migration bullet line in dry-run stderr: " • <name>.sql"
// (from db-push-core.ts confirmPushAll lines 35-36)
const MIGRATION_BULLET_RE = /^ \u2022 (\d{14}_[a-z0-9_]+\.sql)$/;

// ---------------------------------------------------------------------------
// No-unexpected-changes baseline
// ---------------------------------------------------------------------------
const NO_UNEXPECTED: UnexpectedChanges = {
  hasRoles: false,
  hasSeeds: false,
  hasVault: false,
  hasExtraMigrations: false,
};

// ---------------------------------------------------------------------------
// Size guard
// ---------------------------------------------------------------------------
function withinSizeCap(result: CliRunResult): boolean {
  return (
    result.stdout.length <= MAX_STREAM_BYTES &&
    result.stderr.length <= MAX_STREAM_BYTES
  );
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Extracts safe, allowlisted information from a CLI run result.
 *
 * Returns `{ ok: false, reason: "nonzero-exit" }` for any non-zero exit code,
 * regardless of output content — failure text is never inspected or returned.
 *
 * Returns `{ ok: false, reason: <code> }` for every error path. No raw CLI
 * text, exception message, URL fragment, host name, or SQL text ever appears
 * in a returned value.
 */
export function extractCliOutput(result: CliRunResult): CliExtractResult {
  // Rule 3: non-zero exit always withheld — no inspection of output.
  if (result.exitCode !== 0) {
    return { ok: false, reason: "nonzero-exit" };
  }

  // Size guard — withholds oversized output before any content inspection.
  if (!withinSizeCap(result)) {
    return { ok: false, reason: "size-exceeded" };
  }

  try {
    // Strip ANSI from both streams before any comparison.
    const rawStdout = stripAnsi(result.stdout);
    const rawStderr = stripAnsi(result.stderr);

    // Credential-pattern check on stripped streams. Any match withholds all.
    if (containsCredentialPattern(rawStdout) || containsCredentialPattern(rawStderr)) {
      return { ok: false, reason: "credential-pattern" };
    }

    // --- Attempt: migration list (JSON stdout) ---
    const listResult = tryExtractMigrationList(rawStdout, rawStderr);
    if (listResult !== null) return listResult;

    // --- Attempt: db push dry-run ---
    const dryRunResult = tryExtractDryRun(rawStdout, rawStderr);
    if (dryRunResult !== null) return dryRunResult;

    // --- Attempt: db push apply success ---
    const pushResult = tryExtractPushSuccess(rawStdout, rawStderr);
    if (pushResult !== null) return pushResult;

    // Nothing matched — withhold.
    return { ok: false, reason: "stdout-unrecognised" };
  } catch {
    // Any parse exception is withheld. The exception message is not included.
    return { ok: false, reason: "parse-error" };
  }
}

// ---------------------------------------------------------------------------
// Individual extractors — each returns null if the structure does not match
// ---------------------------------------------------------------------------

function tryExtractMigrationList(stdout: string, stderr: string): CliExtractResult | null {
  // The verified structure (list.integration.test.ts lines 260-271):
  // stdout is a JSON object { migrations: [{local, remote, time}], message: "Migrations listed" }
  // stderr is expected to be empty or contain only non-credential lines
  const trimmed = stdout.trim();
  if (!trimmed.startsWith("{")) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null; // Not valid JSON — not this format
  }

  // Validate the structure strictly
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("migrations" in parsed) ||
    !("message" in parsed)
  ) {
    return { ok: false, reason: "stdout-unrecognised" };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.message !== LIST_MESSAGE) {
    return { ok: false, reason: "stdout-unrecognised" };
  }

  if (!Array.isArray(obj.migrations)) {
    return { ok: false, reason: "stdout-unrecognised" };
  }

  const versions: string[] = [];
  for (const row of obj.migrations as unknown[]) {
    if (typeof row !== "object" || row === null) {
      return { ok: false, reason: "stdout-unrecognised" };
    }
    const r = row as Record<string, unknown>;
    if (
      typeof r.local !== "string" ||
      typeof r.remote !== "string" ||
      typeof r.time !== "string"
    ) {
      return { ok: false, reason: "stdout-unrecognised" };
    }
    // local and remote must be a 14-digit version or empty string
    if (!VERSION_OR_EMPTY_RE.test(r.local) || !VERSION_OR_EMPTY_RE.test(r.remote)) {
      return { ok: false, reason: "stdout-unrecognised" };
    }
    // time must match YYYY-MM-DD HH:MM:SS
    if (r.time !== "" && !TIME_RE.test(r.time)) {
      return { ok: false, reason: "stdout-unrecognised" };
    }
    // Collect non-empty local versions (applied migrations)
    if (r.local !== "") versions.push(r.local);
  }

  // stderr for migration list should be empty (or only whitespace); any
  // content we don't recognise is a withhold.
  if (stderr.trim() !== "") {
    return { ok: false, reason: "stderr-unrecognised" };
  }

  return {
    ok: true,
    outcome: "LISTED",
    versions,
    unexpected: { ...NO_UNEXPECTED },
  };
}

function tryExtractDryRun(stdout: string, stderr: string): CliExtractResult | null {
  // Dry-run indicator must be present in stderr
  if (!stderr.includes(STDERR_DRY_RUN)) return null;

  // v3.8.0 prints an up-to-date status for no work, or a finished status after a plan.
  const stdoutTrimmed = stdout.trimEnd();
  const reportsUpToDate = stdoutTrimmed === STDOUT_UP_TO_DATE;
  const reportsFinished = stdoutTrimmed === STDOUT_FINISHED;
  if (!reportsUpToDate && !reportsFinished) {
    return { ok: false, reason: "stdout-unrecognised" };
  }

  // Parse stderr lines
  const lines = stderr.split("\n").map((l) => l.trimEnd());
  const versions: string[] = [];
  let seenDryRunLine = false;
  let seenWouldPush = false;
  let hasRoles = false;
  let hasSeeds = false;
  let hasVault = false;

  for (const line of lines) {
    if (line === "" || line === STDERR_DRY_RUN) {
      seenDryRunLine = seenDryRunLine || line === STDERR_DRY_RUN;
      continue;
    }
    if (line === STDERR_WOULD_PUSH) {
      seenWouldPush = true;
      continue;
    }
    // Migration bullet line: " • <14-digit>_<name>.sql"
    const bulletMatch = MIGRATION_BULLET_RE.exec(line);
    if (bulletMatch) {
      const fileName = bulletMatch[1];
      const version = fileName.slice(0, 14);
      if (!isValidVersion(version)) {
        return { ok: false, reason: "stderr-unrecognised" };
      }
      versions.push(version);
      continue;
    }
    if (line.includes(STDERR_WOULD_ROLES)) { hasRoles = true; continue; }
    if (line.includes(STDERR_WOULD_SEEDS)) { hasSeeds = true; continue; }
    if (line.includes(STDERR_SKIP_VAULT)) { hasVault = true; continue; }

    // Any unrecognised non-empty line withholds the whole output
    return { ok: false, reason: "stderr-unrecognised" };
  }

  if (!seenDryRunLine) {
    return { ok: false, reason: "stderr-unrecognised" };
  }

  // "Would push these migrations:" must appear if there are versions,
  // must be absent if there are none
  if (seenWouldPush && versions.length === 0) {
    return { ok: false, reason: "stderr-unrecognised" };
  }
  if (!seenWouldPush && versions.length > 0) {
    return { ok: false, reason: "stderr-unrecognised" };
  }

  if (reportsUpToDate) {
    if (versions.length > 0 || seenWouldPush || hasRoles || hasSeeds || hasVault) {
      return { ok: false, reason: "stdout-unrecognised" };
    }
    return {
      ok: true,
      outcome: "DRY_RUN_NO_PENDING",
      versions: [],
      unexpected: { ...NO_UNEXPECTED },
    };
  }

  if (versions.length === 0 && !hasRoles && !hasSeeds && !hasVault) {
    return { ok: false, reason: "stderr-unrecognised" };
  }

  return {
    ok: true,
    outcome: "DRY_RUN_PENDING",
    versions,
    unexpected: {
      hasRoles,
      hasSeeds,
      hasVault,
      // Always false: the extractor has no local file list. The caller must
      // compare `versions` against supabase/migrations/ and treat any absent
      // version as an extra migration (see UnexpectedChanges JSDoc).
      hasExtraMigrations: false,
    },
  };
}

function tryExtractPushSuccess(stdout: string, stderr: string): CliExtractResult | null {
  const stdoutTrimmed = stdout.trimEnd();

  // "Remote database is up to date." — no migrations pending
  if (stdoutTrimmed === STDOUT_UP_TO_DATE) {
    if (stderr.trim() !== "") {
      return { ok: false, reason: "stderr-unrecognised" };
    }
    return {
      ok: true,
      outcome: "UP_TO_DATE",
      versions: [],
      unexpected: { ...NO_UNEXPECTED },
    };
  }

  // "Finished supabase db push." — migration(s) applied
  if (stdoutTrimmed === STDOUT_FINISHED) {
    // Parse stderr for the applying-migration lines and consent line.
    // Verified from push.integration.test.ts line 377:
    //   "Applying migration <14-digit>_<name>.sql..."
    const APPLYING_RE = /^Applying migration (\d{14}_[a-z0-9_]+\.sql)\.\.\./;
    // Consent line verified from hosted-consent.ts lines 109-113 and
    // push.integration.test.ts lines 717-719:
    //   "Confirmed by --yes: Apply 1 migration on custom Postgres (<host>:<port>)"
    // We validate the prefix only; the host:port part is not echoed in output.
    const CONSENT_PREFIX = "Confirmed by --yes:";

    const lines = stderr.split("\n").map((l) => l.trimEnd());
    const versions: string[] = [];
    for (const line of lines) {
      if (line === "") continue;
      const applyMatch = APPLYING_RE.exec(line);
      if (applyMatch) {
        const version = applyMatch[1].slice(0, 14);
        if (!isValidVersion(version)) {
          return { ok: false, reason: "stderr-unrecognised" };
        }
        versions.push(version);
        continue;
      }
      if (line.startsWith(CONSENT_PREFIX)) {
        // The rest of the consent line contains host:port; we do not echo it.
        continue;
      }
      // Unrecognised stderr line during a push — withhold
      return { ok: false, reason: "stderr-unrecognised" };
    }

    return {
      ok: true,
      outcome: "FINISHED",
      versions,
      unexpected: { ...NO_UNEXPECTED },
    };
  }

  return null; // Not a recognised push success
}
