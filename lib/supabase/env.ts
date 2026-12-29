/**
 * Public Supabase environment configuration (nail-up-supabase-foundation;
 * Requirements 1.4, 1.5 and 17.5 to 17.9).
 *
 * Only the two public variables approved at gate G1 (OD-05) are read:
 * `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
 * No secret, service-role key or database connection string is read here.
 *
 * Nothing is read at import time. Each variable is read by its literal name
 * inside `getSupabasePublicEnv()`, so Next.js can inline it where a browser
 * bundle needs it, and `npm run build` works with no variables set.
 *
 * A missing or invalid value throws `ConfigError`, whose message names the
 * variable only and never includes its value.
 */
import { z } from "zod";

export type SupabasePublicEnvName = "NEXT_PUBLIC_SUPABASE_URL" | "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";

/** Thrown when a required public Supabase variable is missing or invalid. */
export class ConfigError extends Error {
  readonly variable: SupabasePublicEnvName;

  constructor(variable: SupabasePublicEnvName) {
    super(`Missing or invalid environment variable: ${variable}`);
    this.name = "ConfigError";
    this.variable = variable;
  }
}

const supabaseUrlSchema = z.url({ protocol: /^https$/ });
const publishableKeySchema = z.string().trim().min(1);

export type SupabasePublicEnv = {
  url: string;
  publishableKey: string;
};

/**
 * Reads and validates the public Supabase configuration on each call.
 * Throws `ConfigError` naming the first missing or invalid variable.
 */
export function getSupabasePublicEnv(): SupabasePublicEnv {
  const url = supabaseUrlSchema.safeParse(process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (!url.success) throw new ConfigError("NEXT_PUBLIC_SUPABASE_URL");

  const publishableKey = publishableKeySchema.safeParse(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  if (!publishableKey.success) throw new ConfigError("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

  return { url: url.data, publishableKey: publishableKey.data };
}
