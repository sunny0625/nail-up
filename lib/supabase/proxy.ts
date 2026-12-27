/**
 * Session refresh for the Next.js proxy (nail-up-supabase-foundation, Task 11.1;
 * Requirements 18.1, 18.3 and 18.4).
 *
 * `updateSession` builds a Supabase server client over the request cookies,
 * calls `getClaims()` straight away so an expired session is refreshed, and
 * returns the response that `setAll` last built, carrying the refreshed cookies
 * and the cache headers Supabase supplies. It makes no redirect and no
 * authorization decision; `requireAdmin` and RLS remain responsible for that.
 *
 * This module does not import `server-only` or `lib/supabase/server.ts`: the
 * proxy is not a React Server Component context and has no `next/headers`
 * cookie store. Configuration is read inside the function. A missing or invalid
 * configuration throws `ConfigError` (fail closed).
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database.types";
import { getSupabasePublicEnv } from "./env";

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const { url, publishableKey } = getSupabasePublicEnv();

  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [key, value] of Object.entries(headers)) {
          response.headers.set(key, value);
        }
      },
    },
  });

  // Called immediately after the client is created. Its result is not used:
  // the proxy refreshes the session only and decides nothing.
  await supabase.auth.getClaims();

  return response;
}
