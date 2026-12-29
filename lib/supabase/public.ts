/**
 * Public Supabase client factory (nail-up-supabase-foundation, Task 10.1;
 * Requirements 17.15, 17.2 and 1.5).
 *
 * Uses only the publishable key. Reads no cookies and persists no session, so a
 * page reading published content can stay statically rendered. Nothing is read
 * or created at import time: the environment is validated and a new client is
 * created on every call.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { getSupabasePublicEnv } from "./env";

export function createPublicClient(): SupabaseClient<Database> {
  const { url, publishableKey } = getSupabasePublicEnv();
  return createClient<Database>(url, publishableKey, {
    auth: { persistSession: false },
  });
}
