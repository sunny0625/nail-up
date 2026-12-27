/**
 * Per-request server Supabase client factory (nail-up-supabase-foundation,
 * Task 10.1; Requirements 17.1, 17.2 and 1.5; decision D10.1-B).
 *
 * Uses the publishable key and the request cookies, so RLS applies as the
 * signed-in user. Create a new client for every request; never hold one in a
 * module-level variable. Nothing is read or created at import time.
 *
 * Server Components cannot write cookies, so cookie writes are wrapped in
 * try/catch. Refreshing the session and applying the cache headers is the job of
 * the session proxy (Task 11.1).
 */
import "server-only";
import { createServerClient as createSsrServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Database } from "@/types/database.types";
import { getSupabasePublicEnv } from "./env";

export async function createServerClient(): Promise<SupabaseClient<Database>> {
  const { url, publishableKey } = getSupabasePublicEnv();
  const cookieStore = await cookies();

  return createSsrServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component, where cookies cannot be set.
          // The session proxy refreshes the session instead.
        }
      },
    },
  });
}
