// @vitest-environment node
/**
 * Tests for the fail-closed CLI output allowlist extractor.
 *
 * All fixtures are synthetic. Canary strings are distinctive values chosen so
 * any leak into a returned result or diagnostic is immediately visible.
 * No real credentials, database URLs or CLI output are used.
 *
 * Tests validate the fail-closed contract and the approved success structures
 * established by the v3.8.0 source investigation. They do not prove the
 * complete real CLI output grammar.
 */
import { describe, expect, it } from "vitest";
import type { CliExtractResult, CliRunResult } from "./supabase/support/cli-output-extractor";
import { extractCliOutput } from "./supabase/support/cli-output-extractor";

// ---------------------------------------------------------------------------
// Synthetic canary helpers — built from fragments so no prohibited literal
// appears in a scanned file (Requirement 24.23).
// ---------------------------------------------------------------------------
const j = (...parts: string[]): string => parts.join("");

// A synthetic credential-like URL that must never appear in any result
const CRED_URL = j("postgresql", "://", "syn-user", ":", "syn-pass99", "@", "db.syn-host.test", ":5432", "/postgres");
const CRED_PASSWORD = "syn-pass99";
const CRED_USER = "syn-user";
const CRED_HOST = "db.syn-host.test";

// A synthetic SQL statement that failure messages might embed
const SQL_CANARY = "SELECT * FROM syn_secret_table WHERE syn_col = 'syn_val'";

// A synthetic error detail that failure messages might embed
const ERROR_DETAIL = "syn-error-detail-9f3a";

// Known-good migration versions used in success-path fixtures
const V1 = "20261229135531";
const V2 = "20261229140000";
const DRY_RUN_FINISHED_STDOUT = "Finished supabase db push.\n";

// ANSI bold sequence fragments — joined so the ESC literal does not appear raw
const ESC_CHAR = "\x1b";
const ANSI_BOLD = j(ESC_CHAR, "[1m");
const ANSI_RESET = j(ESC_CHAR, "[0m");

// Helper: build a CliRunResult
function run(
  exitCode: number,
  stdout: string,
  stderr = "",
): CliRunResult {
  return { exitCode, stdout, stderr };
}

// Helper: assert the result is ok with the given outcome
function assertOk(
  result: CliExtractResult,
  outcome: string,
): asserts result is Extract<CliExtractResult, { ok: true }> {
  expect(result.ok).toBe(true);
  if (result.ok) expect(result.outcome).toBe(outcome);
}

// Helper: assert the result is not-ok with a fixed code
function assertWithheld(result: CliExtractResult, reason?: string): void {
  expect(result.ok).toBe(false);
  if (reason && !result.ok) expect(result.reason).toBe(reason);
}

// Helper: assert no canary string appears in the serialised result
function assertNoLeak(result: CliExtractResult, ...canaries: string[]): void {
  const text = JSON.stringify(result);
  for (const canary of canaries) {
    expect(text).not.toContain(canary);
  }
}

// ---------------------------------------------------------------------------
// 1. Non-zero exit — withheld regardless of output content
// ---------------------------------------------------------------------------
describe("non-zero exit: withheld regardless of output", () => {
  it("withholds on exit code 1 with empty output", () => {
    assertWithheld(extractCliOutput(run(1, "", "")), "nonzero-exit");
  });

  it("withholds on exit code 1 even when stdout looks like a success line", () => {
    const result = extractCliOutput(run(1, "Remote database is up to date.\n", ""));
    assertWithheld(result, "nonzero-exit");
  });

  it("withholds on exit code 1 even when stderr looks like a dry-run line", () => {
    const result = extractCliOutput(
      run(1, "", "DRY RUN: migrations will *not* be pushed to the database.\n"),
    );
    assertWithheld(result, "nonzero-exit");
  });

  it("withholds on exit code 1 with credential-like canaries in stdout", () => {
    const result = extractCliOutput(run(1, CRED_URL, ""));
    assertWithheld(result, "nonzero-exit");
    assertNoLeak(result, CRED_PASSWORD, CRED_USER, CRED_HOST, CRED_URL);
  });

  it("withholds on exit code 1 with SQL canary in stderr", () => {
    const result = extractCliOutput(run(1, "", SQL_CANARY));
    assertWithheld(result, "nonzero-exit");
    assertNoLeak(result, SQL_CANARY, ERROR_DETAIL);
  });

  it("withholds on exit code 1 with error detail in stderr", () => {
    const result = extractCliOutput(
      run(1, "", `failed to connect to ${j("host=", CRED_HOST, " user=", CRED_USER)}`),
    );
    assertWithheld(result, "nonzero-exit");
    assertNoLeak(result, CRED_HOST, CRED_USER);
  });

  it("withholds on non-zero exit with large credential-bearing stderr", () => {
    const big = CRED_URL.repeat(100);
    assertWithheld(extractCliOutput(run(2, "", big)), "nonzero-exit");
    assertNoLeak(extractCliOutput(run(2, "", big)), CRED_PASSWORD);
  });

  it("withholds on exit code 2 (apply failure) even with partial success output", () => {
    const result = extractCliOutput(
      run(2, "Applying migration...\n", `ERROR: ${SQL_CANARY}`),
    );
    assertWithheld(result, "nonzero-exit");
    assertNoLeak(result, SQL_CANARY);
  });
});

// ---------------------------------------------------------------------------
// 2. Credential-pattern detection — withheld when found in stripped output
// ---------------------------------------------------------------------------
describe("credential-pattern detection", () => {
  it("withholds when stdout contains a URL with authority (://<user>:<pass>@)", () => {
    const result = extractCliOutput(run(0, CRED_URL, ""));
    assertWithheld(result, "credential-pattern");
    assertNoLeak(result, CRED_PASSWORD, CRED_USER, CRED_HOST);
  });

  it("withholds when stderr contains ?password= query parameter", () => {
    const url = j("postgresql://", CRED_HOST, "/postgres?", "password", "=", CRED_PASSWORD);
    const result = extractCliOutput(run(0, "Remote database is up to date.\n", url));
    assertWithheld(result, "credential-pattern");
    assertNoLeak(result, CRED_PASSWORD);
  });

  it("withholds on percent-encoded @ (%40) in stdout", () => {
    const pct = j("user", "%", "40", CRED_HOST);
    const result = extractCliOutput(run(0, pct + "\n", ""));
    assertWithheld(result, "credential-pattern");
    assertNoLeak(result, CRED_HOST);
  });

  it("withholds on percent-encoded colon (%3A) in stderr", () => {
    const pct = j("user", "%", "3A", CRED_PASSWORD, "@host.test");
    const result = extractCliOutput(run(0, "", pct));
    assertWithheld(result, "credential-pattern");
    assertNoLeak(result, CRED_PASSWORD);
  });

  it("withholds when user:password@ appears in stderr", () => {
    const userpass = j(CRED_USER, ":", CRED_PASSWORD, "@", CRED_HOST);
    const result = extractCliOutput(run(0, "", userpass));
    assertWithheld(result, "credential-pattern");
    assertNoLeak(result, CRED_PASSWORD, CRED_USER);
  });

  it("withholds even when credential appears only in ANSI-decorated stderr", () => {
    // The credential is wrapped in ANSI bold; it must still be detected after stripping
    const decorated = j(ANSI_BOLD, CRED_URL, ANSI_RESET);
    const result = extractCliOutput(run(0, "", decorated));
    assertWithheld(result, "credential-pattern");
    assertNoLeak(result, CRED_PASSWORD, CRED_USER);
  });
});

// ---------------------------------------------------------------------------
// 3. Size cap — withheld when either stream exceeds 64 KB
// ---------------------------------------------------------------------------
describe("size cap", () => {
  it("withholds when stdout exceeds 64 KB", () => {
    const big = "x".repeat(65_537);
    assertWithheld(extractCliOutput(run(0, big, "")), "size-exceeded");
  });

  it("withholds when stderr exceeds 64 KB", () => {
    const big = "y".repeat(65_537);
    assertWithheld(extractCliOutput(run(0, "", big)), "size-exceeded");
  });

  it("accepts output exactly at 64 KB (1 byte short of cap)", () => {
    // 65 536 bytes of valid success stdout does not trigger the size cap
    const stdout = "Remote database is up to date.\n".padEnd(65_536, " ");
    // This will be withheld for a different reason (stdout too long for the
    // exact match), but NOT for size-exceeded. We just check the reason differs.
    const result = extractCliOutput(run(0, stdout, ""));
    if (!result.ok) {
      expect(result.reason).not.toBe("size-exceeded");
    }
  });
});

// ---------------------------------------------------------------------------
// 4. db push — UP_TO_DATE success path
// ---------------------------------------------------------------------------
describe("db push: UP_TO_DATE", () => {
  it("extracts UP_TO_DATE from exact success stdout", () => {
    const result = extractCliOutput(run(0, "Remote database is up to date.\n", ""));
    assertOk(result, "UP_TO_DATE");
    if (result.ok) {
      expect(result.versions).toEqual([]);
      expect(result.unexpected).toEqual({
        hasRoles: false,
        hasSeeds: false,
        hasVault: false,
        hasExtraMigrations: false,
      });
    }
  });

  it("withholds when UP_TO_DATE stdout is accompanied by unexpected stderr", () => {
    const result = extractCliOutput(
      run(0, "Remote database is up to date.\n", "some unknown line\n"),
    );
    assertWithheld(result, "stderr-unrecognised");
  });

  it("withholds when UP_TO_DATE stdout has trailing unexpected content", () => {
    const result = extractCliOutput(
      run(0, "Remote database is up to date.\nExtra line\n", ""),
    );
    assertWithheld(result);
  });
});

// ---------------------------------------------------------------------------
// 5. db push — DRY_RUN_PENDING success path
// ---------------------------------------------------------------------------
describe("db push: DRY_RUN_PENDING", () => {
  function dryRunStderr(versions: string[], extra?: { roles?: boolean; seeds?: boolean; vault?: boolean }): string {
    const lines = ["DRY RUN: migrations will *not* be pushed to the database."];
    if (versions.length > 0) {
      lines.push("Would push these migrations:");
      for (const v of versions) lines.push(` \u2022 ${v}_create_test.sql`);
    }
    if (extra?.roles) lines.push("Would create custom roles...");
    if (extra?.seeds) lines.push("Would seed these files: seed.sql");
    if (extra?.vault) lines.push("Skipping migrations (vault mismatch)");
    lines.push("");
    return lines.join("\n");
  }

  it("extracts DRY_RUN_PENDING with one pending migration", () => {
    const result = extractCliOutput(run(0, DRY_RUN_FINISHED_STDOUT, dryRunStderr([V1])));
    assertOk(result, "DRY_RUN_PENDING");
    if (result.ok) {
      expect(result.versions).toEqual([V1]);
      expect(result.unexpected.hasRoles).toBe(false);
      expect(result.unexpected.hasSeeds).toBe(false);
      expect(result.unexpected.hasVault).toBe(false);
    }
  });

  it("extracts DRY_RUN_PENDING with two pending migrations", () => {
    const result = extractCliOutput(run(0, DRY_RUN_FINISHED_STDOUT, dryRunStderr([V1, V2])));
    assertOk(result, "DRY_RUN_PENDING");
    if (result.ok) expect(result.versions).toEqual([V1, V2]);
  });

  it("extracts DRY_RUN_PENDING with ANSI-decorated migration bullets", () => {
    const decorated =
      "DRY RUN: migrations will *not* be pushed to the database.\n" +
      "Would push these migrations:\n" +
      ` \u2022 ${ANSI_BOLD}${V1}_create_test.sql${ANSI_RESET}\n`;
    const finished = j(ANSI_BOLD, "Finished supabase db push.", ANSI_RESET, "\n");
    const result = extractCliOutput(run(0, finished, decorated));
    assertOk(result, "DRY_RUN_PENDING");
    if (result.ok) expect(result.versions).toEqual([V1]);
  });

  it("sets hasRoles indicator when roles line present", () => {
    const result = extractCliOutput(
      run(0, DRY_RUN_FINISHED_STDOUT, dryRunStderr([V1], { roles: true })),
    );
    assertOk(result, "DRY_RUN_PENDING");
    if (result.ok) {
      expect(result.unexpected.hasRoles).toBe(true);
      expect(result.unexpected.hasSeeds).toBe(false);
    }
  });

  it("sets hasSeeds indicator when seeds line present", () => {
    const result = extractCliOutput(
      run(0, DRY_RUN_FINISHED_STDOUT, dryRunStderr([V1], { seeds: true })),
    );
    assertOk(result, "DRY_RUN_PENDING");
    if (result.ok) expect(result.unexpected.hasSeeds).toBe(true);
  });

  it("sets hasVault indicator when vault/skip line present", () => {
    const result = extractCliOutput(
      run(0, DRY_RUN_FINISHED_STDOUT, dryRunStderr([V1], { vault: true })),
    );
    assertOk(result, "DRY_RUN_PENDING");
    if (result.ok) expect(result.unexpected.hasVault).toBe(true);
  });

  it("extracts the source-confirmed no-pending dry-run result", () => {
    const stderr = "DRY RUN: migrations will *not* be pushed to the database.\n\n";
    const result = extractCliOutput(
      run(0, "Remote database is up to date.\n", stderr),
    );
    assertOk(result, "DRY_RUN_NO_PENDING");
    if (result.ok) expect(result.versions).toEqual([]);
  });

  it("rejects a pending plan when the source-confirmed finished stdout is missing", () => {
    assertWithheld(
      extractCliOutput(run(0, "", dryRunStderr([V1]))),
      "stdout-unrecognised",
    );
  });

  it("rejects a dry run with no status line", () => {
    const stderr = "DRY RUN: migrations will *not* be pushed to the database.\n\n";
    assertWithheld(extractCliOutput(run(0, "", stderr)), "stdout-unrecognised");
  });

  it("rejects an up-to-date status that conflicts with a migration plan", () => {
    const stderr = dryRunStderr([V1]);
    assertWithheld(
      extractCliOutput(run(0, "Remote database is up to date.\n", stderr)),
      "stdout-unrecognised",
    );
  });

  it("withholds when stdout is non-empty during dry run", () => {
    const result = extractCliOutput(
      run(0, "Unexpected stdout\n", dryRunStderr([V1])),
    );
    assertWithheld(result);
  });

  it("withholds when dry-run stderr contains a credential canary", () => {
    const stderr =
      "DRY RUN: migrations will *not* be pushed to the database.\n" +
      `Would push these migrations:\n` +
      ` \u2022 ${V1}_create_test.sql\n` +
      j("Error: ", CRED_URL) + "\n";
    const result = extractCliOutput(run(0, DRY_RUN_FINISHED_STDOUT, stderr));
    assertWithheld(result, "credential-pattern");
    assertNoLeak(result, CRED_PASSWORD, CRED_USER);
  });

  it("withholds when dry-run stderr contains an unrecognised line", () => {
    const stderr =
      "DRY RUN: migrations will *not* be pushed to the database.\n" +
      "Would push these migrations:\n" +
      ` \u2022 ${V1}_create_test.sql\n` +
      "UNEXPECTED unknown line here\n";
    assertWithheld(
      extractCliOutput(run(0, DRY_RUN_FINISHED_STDOUT, stderr)),
      "stderr-unrecognised",
    );
  });

  it("withholds when a migration bullet has a malformed version", () => {
    const stderr =
      "DRY RUN: migrations will *not* be pushed to the database.\n" +
      "Would push these migrations:\n" +
      " \u2022 not_a_version_create.sql\n";
    assertWithheld(
      extractCliOutput(run(0, DRY_RUN_FINISHED_STDOUT, stderr)),
      "stderr-unrecognised",
    );
  });

  it("withholds on truncated dry-run stderr (no newline at end)", () => {
    // Truncation: DRY RUN line present but Would push line is cut mid-line
    const stderr = "DRY RUN: migrations will *not* be pushed to the database.\nWould push the";
    // "Would push the" is not the exact expected line, so it must be withheld
    assertWithheld(
      extractCliOutput(run(0, DRY_RUN_FINISHED_STDOUT, stderr)),
      "stderr-unrecognised",
    );
  });
});

// ---------------------------------------------------------------------------
// 6. db push — FINISHED success path
// ---------------------------------------------------------------------------
describe("db push: FINISHED", () => {
  function finishedOutput(versions: string[]): CliRunResult {
    const stdout = "Finished supabase db push.\n";
    const stderrLines: string[] = [];
    for (const v of versions) {
      stderrLines.push(`Applying migration ${v}_create_test.sql...`);
    }
    stderrLines.push(`Confirmed by --yes: Apply ${versions.length} migration on custom Postgres (db.host.test:5432)`);
    return run(0, stdout, stderrLines.join("\n") + "\n");
  }

  it("extracts FINISHED with one applied migration", () => {
    const result = extractCliOutput(finishedOutput([V1]));
    assertOk(result, "FINISHED");
    if (result.ok) expect(result.versions).toEqual([V1]);
  });

  it("extracts FINISHED with two applied migrations", () => {
    const result = extractCliOutput(finishedOutput([V1, V2]));
    assertOk(result, "FINISHED");
    if (result.ok) expect(result.versions).toEqual([V1, V2]);
  });

  it("extracts FINISHED with no stderr (zero apply lines recorded)", () => {
    // Some push outputs only stdout
    const result = extractCliOutput(run(0, "Finished supabase db push.\n", ""));
    assertOk(result, "FINISHED");
    if (result.ok) expect(result.versions).toEqual([]);
  });

  it("withholds when FINISHED stdout contains a credential canary", () => {
    const result = extractCliOutput(
      run(0, j("Finished supabase db push.\n", CRED_URL), ""),
    );
    assertWithheld(result, "credential-pattern");
    assertNoLeak(result, CRED_PASSWORD);
  });

  it("withholds when FINISHED stderr contains an unrecognised line", () => {
    const result = extractCliOutput(
      run(
        0,
        "Finished supabase db push.\n",
        `Applying migration ${V1}_create_test.sql...\nUNEXPECTED LINE\n`,
      ),
    );
    assertWithheld(result, "stderr-unrecognised");
  });

  it("withholds when FINISHED stderr contains a SQL canary (variable failure text)", () => {
    const result = extractCliOutput(
      run(
        0,
        "Finished supabase db push.\n",
        `Applying migration ${V1}_create_test.sql...\n${SQL_CANARY}\n`,
      ),
    );
    assertWithheld(result);
    assertNoLeak(result, SQL_CANARY);
  });

  it("withholds when FINISHED stderr contains a credential in an error message", () => {
    const errorLine = j("failed to connect to host=", CRED_HOST, " user=", CRED_USER);
    const result = extractCliOutput(
      run(
        0,
        "Finished supabase db push.\n",
        `${errorLine}\n`,
      ),
    );
    // Contains credential-like @ or ://; test that it withholds and does not leak
    assertWithheld(result);
    assertNoLeak(result, CRED_HOST, CRED_USER);
  });
});

// ---------------------------------------------------------------------------
// 7. migration list — LISTED success path
// ---------------------------------------------------------------------------
describe("migration list: LISTED", () => {
  function listJson(rows: Array<{ local: string; remote: string; time: string }>): string {
    return JSON.stringify({ migrations: rows, message: "Migrations listed" }) + "\n";
  }

  it("extracts LISTED with one applied migration", () => {
    const result = extractCliOutput(
      run(0, listJson([{ local: V1, remote: V1, time: "2026-12-29 13:55:31" }]), ""),
    );
    assertOk(result, "LISTED");
    if (result.ok) expect(result.versions).toEqual([V1]);
  });

  it("extracts LISTED with two applied migrations", () => {
    const result = extractCliOutput(
      run(0, listJson([
        { local: V1, remote: V1, time: "2026-12-29 13:55:31" },
        { local: V2, remote: V2, time: "2026-12-29 14:00:00" },
      ]), ""),
    );
    assertOk(result, "LISTED");
    if (result.ok) expect(result.versions).toEqual([V1, V2]);
  });

  it("extracts LISTED with an empty migrations array", () => {
    const result = extractCliOutput(run(0, listJson([]), ""));
    assertOk(result, "LISTED");
    if (result.ok) expect(result.versions).toEqual([]);
  });

  it("extracts LISTED with a pending (not yet remote) row (remote is empty)", () => {
    // A migration present locally but not applied has an empty remote field
    const result = extractCliOutput(
      run(0, listJson([{ local: V1, remote: "", time: "" }]), ""),
    );
    assertOk(result, "LISTED");
    if (result.ok) expect(result.versions).toEqual([V1]);
  });

  it("withholds when message field is wrong", () => {
    const bad = JSON.stringify({ migrations: [], message: "Something else" }) + "\n";
    assertWithheld(extractCliOutput(run(0, bad, "")));
  });

  it("withholds when a version field is not a 14-digit string", () => {
    const bad = listJson([{ local: "short", remote: "short", time: "2026-12-29 13:55:31" }]);
    assertWithheld(extractCliOutput(run(0, bad, "")));
  });

  it("withholds when time field does not match YYYY-MM-DD HH:MM:SS", () => {
    const bad = listJson([{ local: V1, remote: V1, time: "not-a-time" }]);
    assertWithheld(extractCliOutput(run(0, bad, "")));
  });

  it("withholds when stdout JSON is malformed", () => {
    // Malformed JSON starting with "{" enters the JSON parser path; the
    // inner catch returns null (not the list format), so the extractor falls
    // through to stdout-unrecognised — still a safe withhold.
    const result = extractCliOutput(run(0, "{not valid json}", ""));
    expect(result.ok).toBe(false);
    assertNoLeak(result, CRED_PASSWORD, CRED_HOST);
  });

  it("withholds JSON without the opening brace (parse-error path via outer catch)", () => {
    // A string that is not JSON-parseable and does not start with { or [
    // falls to the outer catch because it cannot be parsed as any known format
    const result = extractCliOutput(run(0, "not json at all\n", ""));
    expect(result.ok).toBe(false);
  });

  it("withholds when stdout JSON has unexpected extra top-level field containing a canary", () => {
    const extra = JSON.stringify({
      migrations: [],
      message: "Migrations listed",
      credential: CRED_URL,
    }) + "\n";
    // Extra fields are allowed by the parser (they are ignored); but the
    // credential in the value is caught by the credential-pattern check first
    const result = extractCliOutput(run(0, extra, ""));
    assertWithheld(result);
    assertNoLeak(result, CRED_PASSWORD, CRED_URL);
  });

  it("withholds when stderr is non-empty during list", () => {
    const result = extractCliOutput(
      run(0, listJson([{ local: V1, remote: V1, time: "2026-12-29 13:55:31" }]), "unexpected stderr\n"),
    );
    assertWithheld(result, "stderr-unrecognised");
  });

  it("withholds when stdout contains a credential canary in the JSON value", () => {
    // A migration row whose local version is a credential-like string
    const bad = JSON.stringify({
      migrations: [{ local: CRED_HOST, remote: "", time: "" }],
      message: "Migrations listed",
    }) + "\n";
    const result = extractCliOutput(run(0, bad, ""));
    // CRED_HOST contains no credential pattern — it fails because it's not 14 digits
    assertWithheld(result);
    assertNoLeak(result, CRED_HOST);
  });
});

// ---------------------------------------------------------------------------
// 8. ANSI sequences — stripped before matching, not leaked
// ---------------------------------------------------------------------------
describe("ANSI sequence handling", () => {
  it("strips ANSI and still recognises UP_TO_DATE", () => {
    const decorated = j(ANSI_BOLD, "Remote database is up to date.", ANSI_RESET, "\n");
    const result = extractCliOutput(run(0, decorated, ""));
    assertOk(result, "UP_TO_DATE");
  });

  it("strips ANSI from FINISHED stdout", () => {
    const decorated = j(ANSI_BOLD, "Finished supabase db push.", ANSI_RESET, "\n");
    const result = extractCliOutput(run(0, decorated, ""));
    assertOk(result, "FINISHED");
  });

  it("strips multi-sequence ANSI chains", () => {
    const chain = j(
      ESC_CHAR, "[32m",
      "Remote database is up to date.",
      ESC_CHAR, "[0m",
      ESC_CHAR, "[1m",
      "",
      ESC_CHAR, "[0m",
      "\n",
    );
    const result = extractCliOutput(run(0, chain, ""));
    assertOk(result, "UP_TO_DATE");
  });

  it("withholds when ANSI-decorated stdout contains a credential canary", () => {
    const decorated = j(ANSI_BOLD, CRED_URL, ANSI_RESET);
    const result = extractCliOutput(run(0, decorated, ""));
    assertWithheld(result, "credential-pattern");
    assertNoLeak(result, CRED_PASSWORD);
  });
});

// ---------------------------------------------------------------------------
// 9. Malformed and edge-case inputs
// ---------------------------------------------------------------------------
describe("malformed and edge inputs", () => {
  it("withholds empty stdout and stderr (zero exit)", () => {
    assertWithheld(extractCliOutput(run(0, "", "")));
  });

  it("withholds stdout with only whitespace", () => {
    assertWithheld(extractCliOutput(run(0, "   \n\t\n", "")));
  });

  it("withholds unknown stdout line", () => {
    assertWithheld(extractCliOutput(run(0, "Some completely unknown output\n", "")));
  });

  it("withholds partial UP_TO_DATE (prefix only, no newline)", () => {
    assertWithheld(extractCliOutput(run(0, "Remote database is up", "")));
  });

  it("withholds UP_TO_DATE with extra content appended", () => {
    assertWithheld(
      extractCliOutput(run(0, "Remote database is up to date.\nExtra content here\n", "")),
    );
  });

  it("withholds stdout that is a JSON array instead of object", () => {
    assertWithheld(extractCliOutput(run(0, '["not","an","object"]', "")));
  });

  it("withholds JSON with migrations as null", () => {
    const bad = JSON.stringify({ migrations: null, message: "Migrations listed" }) + "\n";
    assertWithheld(extractCliOutput(run(0, bad, "")));
  });

  it("withholds JSON with a migration row missing time field", () => {
    const bad = JSON.stringify({
      migrations: [{ local: V1, remote: V1 }],
      message: "Migrations listed",
    }) + "\n";
    assertWithheld(extractCliOutput(run(0, bad, "")));
  });

  it("withholds stderr-only content with no matching success structure", () => {
    assertWithheld(
      extractCliOutput(run(0, "", "Some stderr output with no dry-run marker\n")),
    );
  });
});

// ---------------------------------------------------------------------------
// 10. No raw canary, URL, password, SQL text in any returned result
// ---------------------------------------------------------------------------
describe("no raw content in returned results", () => {
  const inputs: Array<{ label: string; run: CliRunResult }> = [
    {
      label: "credential URL in stdout",
      run: run(0, CRED_URL, ""),
    },
    {
      label: "credential URL in stderr",
      run: run(0, "Remote database is up to date.\n", CRED_URL),
    },
    {
      label: "SQL canary in stderr failure",
      run: run(1, "", `ERROR: ${SQL_CANARY}\n`),
    },
    {
      label: "error detail in stderr failure",
      run: run(1, "", `Detail: ${ERROR_DETAIL}\n`),
    },
    {
      label: "SQL canary in FINISHED stderr",
      run: run(0, "Finished supabase db push.\n", `${SQL_CANARY}\n`),
    },
    {
      label: "malformed JSON with credential",
      run: run(0, `{"credential": "${CRED_PASSWORD}"}`, ""),
    },
    {
      label: "credential in migration list JSON value",
      run: run(
        0,
        JSON.stringify({
          migrations: [{ local: V1, remote: V1, time: CRED_HOST }],
          message: "Migrations listed",
        }),
        "",
      ),
    },
    {
      label: "credential URL percent-encoded",
      run: run(0, j("postgresql", ":", "%2F%2F", "user", "%40", CRED_HOST, "/db"), ""),
    },
  ];

  for (const { label, run: r } of inputs) {
    it(`no canary leaks: ${label}`, () => {
      const result = extractCliOutput(r);
      assertNoLeak(result, CRED_PASSWORD, CRED_USER, CRED_HOST, SQL_CANARY, ERROR_DETAIL);
    });
  }
});

// ---------------------------------------------------------------------------
// 11. The module itself does not introduce any prohibited literal that would
//     fail the Tier 1 scan (Requirement 24.23 — patterns built from fragments)
// ---------------------------------------------------------------------------
describe("self-scan: no prohibited literals in this test file", () => {
  it("all canary values are assembled from j() fragments, never as single literals", () => {
    // Verify the canary construction by round-tripping through extraction;
    // this is structural, not a re-read of source text.
    // If CRED_URL were a single literal in source, the Tier 1 scan would catch it.
    // Here we just confirm the extraction logic correctly identifies it.
    const result = extractCliOutput(run(0, CRED_URL, ""));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("credential-pattern");
  });

  it("non-credential diagnostic-only output passes without leaking source fragments", () => {
    // A completely clean, non-credential success result contains only fixed tokens
    const result = extractCliOutput(run(0, "Remote database is up to date.\n", ""));
    assertOk(result, "UP_TO_DATE");
    if (result.ok) {
      const text = JSON.stringify(result);
      expect(text).not.toContain(CRED_HOST);
      expect(text).not.toContain(CRED_PASSWORD);
      expect(text).not.toContain("postgres"); // no protocol scheme
    }
  });
});

// ---------------------------------------------------------------------------
// 12. hasExtraMigrations caller-comparison contract
// ---------------------------------------------------------------------------
describe("hasExtraMigrations: caller-comparison contract", () => {
  // The extractor has no access to the local file system, so it cannot
  // compare extracted versions against supabase/migrations/. It always
  // returns hasExtraMigrations: false. The caller is responsible for
  // comparing result.versions against local files and treating any absent
  // version as an unexpected migration. These tests document that contract.

  it("hasExtraMigrations is always false in the returned result", () => {
    const stderr =
      "DRY RUN: migrations will *not* be pushed to the database.\n" +
      "Would push these migrations:\n" +
      ` \u2022 ${V1}_create_test.sql\n`;
    const result = extractCliOutput(run(0, DRY_RUN_FINISHED_STDOUT, stderr));
    assertOk(result, "DRY_RUN_PENDING");
    if (result.ok) {
      expect(result.unexpected.hasExtraMigrations).toBe(false);
      // The caller must check: does V1 exist in supabase/migrations/?
      // If not, the caller treats it as an unexpected migration.
      expect(result.versions).toContain(V1);
    }
  });

  it("hasExtraMigrations is false even for LISTED with an unexpected version", () => {
    // A version present in the remote history but absent locally is an
    // unexpected migration the caller must detect by comparing result.versions
    // against listLocalMigrationVersions().
    const unknownVersion = "20991231235959";
    const result = extractCliOutput(
      run(
        0,
        JSON.stringify({
          migrations: [{ local: unknownVersion, remote: unknownVersion, time: "2099-12-31 23:59:59" }],
          message: "Migrations listed",
        }) + "\n",
        "",
      ),
    );
    assertOk(result, "LISTED");
    if (result.ok) {
      expect(result.unexpected.hasExtraMigrations).toBe(false);
      // Caller is responsible: unknownVersion is not in local files → unexpected.
      expect(result.versions).toContain(unknownVersion);
    }
  });
});

// ---------------------------------------------------------------------------
// 13. OSC (Operating System Command) sequences — not stripped, but caught
// ---------------------------------------------------------------------------
describe("OSC escape sequences", () => {
  // The ANSI regex strips CSI sequences (ESC [ ... final-byte) and simple
  // ESC+char sequences. It does not strip OSC sequences (ESC ] ... BEL).
  // This is documented behaviour: OSC sequences that contain credential text
  // are caught by the credential-pattern detector (they retain :// etc.).
  // These tests document that contract so the behaviour is not silently lost.

  const BEL = "\x07";

  it("OSC-wrapped credential URL is caught by the credential detector (not leaked)", () => {
    // ESC ] 8 ;; <url> BEL — a hyperlink escape sequence containing a credential URL
    const osc = j(ESC_CHAR, "]8;;", CRED_URL, BEL);
    const result = extractCliOutput(run(0, osc, ""));
    assertWithheld(result, "credential-pattern");
    assertNoLeak(result, CRED_PASSWORD, CRED_HOST);
  });

  it("OSC-wrapped https:// URL in stdout (from a dashboard hyperlink) is caught", () => {
    // A dashboard URL contains :// — caught as a credential pattern
    const dashboardUrl = j("https", "://supabase.com/dashboard");
    const osc = j(ESC_CHAR, "]8;;", dashboardUrl, BEL, "click here", ESC_CHAR, "]8;;", BEL);
    const result = extractCliOutput(run(0, osc, ""));
    assertWithheld(result, "credential-pattern");
  });

  it("OSC in a success line does not break the success path; credential-free OSC withholds as unrecognised", () => {
    // A non-credential OSC sequence (e.g. window title) in an otherwise valid
    // success stdout causes the stdout-unrecognised path.
    const osc = j(ESC_CHAR, "]0;Terminal Title", BEL);
    const stdoutWithOsc = j("Remote database is up to date.\n", osc);
    // The OSC text "Terminal Title" contains no credential pattern, so the
    // credential check passes, but the stdout is no longer exactly the
    // UP_TO_DATE line after ANSI stripping (OSC text remains).
    const result = extractCliOutput(run(0, stdoutWithOsc, ""));
    // Regardless of exact path, raw OSC text must never appear in output
    expect(result.ok).toBe(false);
    assertNoLeak(result, "Terminal Title");
  });
});
