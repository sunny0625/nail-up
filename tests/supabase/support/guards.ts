import type { ApprovedProject } from "../../fixtures/approved-project-allowlist";
import type { EnvironmentSnapshot } from "./environment";

export type GuardCode =
  | "scan-failed"
  | "tls-override"
  | "pgssl-present"
  | "allowlist-invalid"
  | "database-url-missing"
  | "database-url-invalid"
  | "database-host-not-allowed"
  | "supabase-url-invalid"
  | "supabase-host-not-allowed"
  | "tls-url-parameter"
  | "url-parameter"
  | "connection-evidence"
  | "migration-directory-unreadable"
  | "migration-filename-invalid"
  | "migration-history-mismatch"
  | "rollback-failed"
  | "residue-visibility"
  | "unexpected";

// Messages are fixed strings; they never include the URL, host or credentials.
export class GuardError extends Error {
  readonly code: GuardCode;
  constructor(code: GuardCode) {
    super(`Tier 2a guard failed: ${code}`);
    this.name = "GuardError";
    this.code = code;
  }
}

// Step 1: the real-workspace Tier 1 scan must pass before anything else.
export function scanGate(runScan: () => unknown): void {
  try {
    runScan();
  } catch {
    throw new GuardError("scan-failed");
  }
}

function validAllowlist(allowlist: unknown): ProjectEntries | undefined {
  if (!Array.isArray(allowlist) || allowlist.length === 0) return undefined;
  for (const entry of allowlist) {
    if (typeof entry !== "object" || entry === null) return undefined;
    const e = entry as Record<string, unknown>;
    for (const key of ["name", "projectRef", "apiHost", "databaseHost"]) {
      if (typeof e[key] !== "string" || (e[key] as string).length === 0) return undefined;
    }
  }
  return allowlist as ProjectEntries;
}
type ProjectEntries = readonly ApprovedProject[];

export type VerifiedTarget = {
  readonly connectionString: string;
  readonly ssl: { readonly rejectUnauthorized: true };
};

// Steps 2-7 over an injected snapshot. Returns connection options built by the
// guard itself; the URL is never modified and never logged.
export function evaluateEnvironmentGuards(snapshot: EnvironmentSnapshot, allowlist: unknown): VerifiedTarget {
  try {
    if (snapshot.tlsRejectUnauthorized === "0") throw new GuardError("tls-override");
    if (snapshot.pgsslNames.length > 0) throw new GuardError("pgssl-present");

    const entries = validAllowlist(allowlist);
    const dev = entries?.find((entry) => entry.name === "nail-up-dev");
    if (!entries || !dev) throw new GuardError("allowlist-invalid");

    const raw = snapshot.databaseUrl;
    if (raw === undefined || raw === "") throw new GuardError("database-url-missing");
    let db: URL;
    try {
      db = new URL(raw);
    } catch {
      throw new GuardError("database-url-invalid");
    }
    if (db.protocol !== "postgres:" && db.protocol !== "postgresql:") {
      throw new GuardError("database-url-invalid");
    }
    if (db.hostname.toLowerCase() !== dev.databaseHost) throw new GuardError("database-host-not-allowed");

    let api: URL;
    try {
      api = new URL(snapshot.supabaseUrl ?? "");
    } catch {
      throw new GuardError("supabase-url-invalid");
    }
    if (api.protocol !== "https:") throw new GuardError("supabase-url-invalid");
    if (api.hostname.toLowerCase() !== dev.apiHost) throw new GuardError("supabase-host-not-allowed");

    // Query parameters can weaken verification in pg-connection-string, so none are accepted.
    for (const name of db.searchParams.keys()) {
      throw new GuardError(/ssl|tls/i.test(name) ? "tls-url-parameter" : "url-parameter");
    }

    return { connectionString: raw, ssl: { rejectUnauthorized: true } };
  } catch (error) {
    if (error instanceof GuardError) throw error;
    throw new GuardError("unexpected");
  }
}

export function runPreConnectionGuards(input: {
  runScan: () => unknown;
  snapshot: EnvironmentSnapshot;
  allowlist: unknown;
}): VerifiedTarget {
  scanGate(input.runScan);
  return evaluateEnvironmentGuards(input.snapshot, input.allowlist);
}

// Post-connect: the socket must be encrypted and the certificate authorized.
export function evaluateConnectionEvidence(evidence: { encrypted?: unknown; authorized?: unknown }): void {
  if (evidence.encrypted !== true || evidence.authorized !== true) {
    throw new GuardError("connection-evidence");
  }
}
