export type EnvironmentSnapshot = {
  readonly databaseUrl: string | undefined;
  readonly supabaseUrl: string | undefined;
  readonly tlsRejectUnauthorized: string | undefined;
  /** Names only; values of variables found by enumeration are never read. */
  readonly pgsslNames: readonly string[];
};

// The only Tier 2a harness reader of the real environment (Requirement 24.25).
export function readEnvironmentSnapshot(): EnvironmentSnapshot {
  const databaseUrl = process.env.NAILUP_DEV_DATABASE_URL;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const tlsOverride = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  const pgSslNames = Object.keys(process.env).filter((name) => name.toUpperCase().startsWith("PGSSL"));
  return { databaseUrl, supabaseUrl, tlsRejectUnauthorized: tlsOverride, pgsslNames: pgSslNames };
}
