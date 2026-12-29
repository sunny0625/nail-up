/**
 * Session_Proxy (nail-up-supabase-foundation, Task 11.1; Requirements 18.1,
 * 18.2 and 18.4).
 *
 * Runs only on `/admin` and `/auth` paths and refreshes the Supabase session.
 * It makes no authorization decision. No public page path is matched, so the
 * public pages stay static and the `/contact` header from `next.config.ts` is
 * unaffected.
 */
import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

// Literal constants: Next.js reads the matcher statically at build time.
export const config = {
  matcher: ["/admin/:path*", "/auth/:path*"],
};
