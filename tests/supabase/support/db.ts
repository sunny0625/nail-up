import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { APPROVED_PROJECT_ALLOWLIST } from "../../fixtures/approved-project-allowlist";
import { readEnvironmentSnapshot } from "./environment";
import { evaluateConnectionEvidence, evaluateEnvironmentGuards, GuardError } from "./guards";

export type Role = "anon" | "authenticated";
export type SqlClient = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};

export const TEST_RUN_ID = randomUUID();

// The only module allowed to open a database connection (Requirement 24.18).
export async function openGuardedClient(): Promise<Client> {
  const target = evaluateEnvironmentGuards(readEnvironmentSnapshot(), APPROVED_PROJECT_ALLOWLIST);
  const client = new Client({ connectionString: target.connectionString, ssl: target.ssl });
  try {
    await client.connect();
    // pg keeps the upgraded socket on connection.stream; absent evidence fails closed.
    const stream = (client as unknown as { connection?: { stream?: { encrypted?: unknown; authorized?: unknown } } })
      .connection?.stream;
    evaluateConnectionEvidence({ encrypted: stream?.encrypted, authorized: stream?.authorized });
    await assertMigrationHistory(client);
    return client;
  } catch (error) {
    await client.end().catch(() => undefined);
    if (error instanceof GuardError) throw error;
    throw new GuardError("unexpected");
  }
}

// Requirement 21.1: local migration versions must equal the remote history.
// The specification does not say an absent migrations directory means "no
// migrations", so any read failure, including ENOENT, aborts (fail closed).
const MIGRATION_FILE = /^(\d+)_.+\.sql$/;
const migrationsDirectory = () => fileURLToPath(new URL("../../../supabase/migrations", import.meta.url));

export function listLocalMigrationVersions(
  readDirectory: () => string[] = () => readdirSync(migrationsDirectory()),
): string[] {
  let names: string[];
  try {
    names = readDirectory();
  } catch {
    throw new GuardError("migration-directory-unreadable");
  }
  const versions: string[] = [];
  for (const name of names) {
    if (!name.endsWith(".sql")) continue;
    const match = MIGRATION_FILE.exec(name);
    if (!match) throw new GuardError("migration-filename-invalid");
    versions.push(match[1]);
  }
  return versions;
}

export async function assertMigrationHistory(
  client: SqlClient,
  readDirectory?: () => string[],
): Promise<void> {
  const local = listLocalMigrationVersions(readDirectory);
  const result = await client.query("select version from supabase_migrations.schema_migrations order by version");
  const remote = result.rows.map((row) => String(row.version));
  const sorted = [...local].sort();
  if (sorted.length !== remote.length || sorted.some((version, i) => version !== remote[i])) {
    throw new GuardError("migration-history-mismatch");
  }
}

export type TxClient = SqlClient & { end: () => Promise<void> };

// Runs fn inside a transaction that is always rolled back. The operation's own
// error takes precedence over a rollback failure; after any rollback failure the
// client is ended so an uncertain transaction is never reused.
export async function withRollback<T>(client: TxClient, fn: (tx: SqlClient) => Promise<T>): Promise<T> {
  await client.query("BEGIN");
  let result: T | undefined;
  let failed = false;
  let original: unknown;
  try {
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SET LOCAL statement_timeout = '30s'");
    await client.query("SET LOCAL idle_in_transaction_session_timeout = '60s'");
    result = await fn(client);
  } catch (error) {
    failed = true;
    original = error;
  }
  try {
    await client.query("ROLLBACK");
  } catch {
    await client.end().catch(() => undefined);
    if (!failed) throw new GuardError("rollback-failed");
  }
  if (failed) throw original;
  return result as T;
}

export async function captureQueryError(
  tx: SqlClient,
  text: string,
  values?: unknown[],
): Promise<unknown> {
  await tx.query("SAVEPOINT expected_query_error");
  let queryError: unknown;
  try {
    await tx.query(text, values);
  } catch (error) {
    queryError = error;
  }
  // This also undoes the statement if it unexpectedly succeeds.
  await tx.query("ROLLBACK TO SAVEPOINT expected_query_error");
  await tx.query("RELEASE SAVEPOINT expected_query_error");
  return queryError;
}

// Simulates an API role for the current transaction only.
export async function asRole(tx: SqlClient, role: Role, userId?: string): Promise<void> {
  const claims = JSON.stringify(userId ? { role, sub: userId } : { role });
  await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
  await tx.query(`SET LOCAL ROLE ${role}`);
}

// Carries only the table name and the Test_Run_Id; never row contents.
export class ResidueError extends Error {
  readonly table: string;
  readonly testRunId: string;
  constructor(table: string, testRunId: string) {
    super(`Test_Run_Id ${testRunId} found in table public.${table}`);
    this.name = "ResidueError";
    this.table = table;
    this.testRunId = testRunId;
  }
}

// Read-only check that no public base table holds the Test_Run_Id anywhere in a
// row (substring match on the row's text form, so text, json/jsonb, arrays and
// other types are all covered). It can only see rows the connecting role may
// read: the check first requires that role to bypass row-level security and
// fails closed otherwise. Whether the approved role does is unverified here.
export async function assertNoTestResidue(client: TxClient, testRunId: string = TEST_RUN_ID): Promise<void> {
  await withRollback(client, async (tx) => {
    await tx.query("SET LOCAL transaction_read_only = on");
    const visibility = await tx.query(
      "select (rolsuper or rolbypassrls) as sees_all from pg_catalog.pg_roles where rolname = current_user",
    );
    if (visibility.rows[0]?.sees_all !== true) throw new GuardError("residue-visibility");

    const tables = await tx.query(
      "select c.relname as table_name from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p') and not c.relispartition order by c.relname",
    );
    for (const row of tables.rows) {
      const table = String(row.table_name);
      const quoted = table.replace(/"/g, '""');
      const found = await tx.query(`select 1 from public."${quoted}" r where strpos(r::text, $1::text) > 0 limit 1`, [
        testRunId,
      ]);
      if (found.rows.length > 0) throw new ResidueError(table, testRunId);
    }
  });
}
