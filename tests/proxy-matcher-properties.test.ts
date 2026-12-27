// @vitest-environment node
import fc, { type Arbitrary } from "fast-check";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { describe, expect, it, vi } from "vitest";
import { businessConfig } from "@/lib/config/business";
import { config } from "@/proxy";

/*
 * Task 11.2: property test for Property 9, "The proxy matcher selects only
 * admin and auth paths" (nail-up-supabase-foundation; Requirements 18.2, 18.5).
 *
 * The actual matcher is evaluated with Next.js's documented testing utility
 * `unstable_doesMiddlewareMatch`, which compiles the matcher the way Next.js
 * does. It is compared with an independent reference predicate written from
 * Property 9. Only `config` is used from `proxy.ts`; `updateSession` is mocked,
 * so no Supabase client is created and nothing runs over the network.
 *
 * Scope: paths built from lower-case letters, digits, `-` and `_`. Case
 * sensitivity, percent-encoding, dots, query strings, hash fragments and
 * interior empty segments (`//`) are outside the approved Property 9 scope and
 * are not asserted here.
 */

vi.mock("@/lib/supabase/proxy", () => ({ updateSession: vi.fn() }));

const NUM_RUNS = 100;

/** Next.js's own matcher evaluation for the root proxy config. */
function proxyMatches(path: string): boolean {
  return unstable_doesMiddlewareMatch({ config, url: path });
}

/** Property 9 reference: `/admin` or `/auth`, or a path beginning `/admin/` or `/auth/`. */
function referenceMatches(path: string): boolean {
  return path === "/admin" || path === "/auth" || path.startsWith("/admin/") || path.startsWith("/auth/");
}

// ---------------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------------

const SAFE_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789-_".split("");
const PUBLIC_SEGMENTS = businessConfig.routes.map((route) => route.path.slice(1)).filter((s) => s.length > 0);

const namedSegment: Arbitrary<string> = fc.constantFrom(
  "admin",
  "auth",
  "administrator",
  "admins",
  "adminx",
  "authentication",
  "author",
  "authx",
  "api",
  "x",
  "public",
  "_next",
  "static",
  "image",
  "login",
  "callback",
  ...PUBLIC_SEGMENTS,
);
const randomSegment: Arbitrary<string> = fc.string({ unit: fc.constantFrom(...SAFE_CHARS), minLength: 1, maxLength: 10 });
const segment: Arbitrary<string> = fc.oneof(namedSegment, randomSegment);

/** A path of zero or more non-empty segments, optionally with a trailing slash. */
const path: Arbitrary<string> = fc
  .tuple(fc.array(segment, { maxLength: 5 }), fc.boolean())
  .map(([segments, trailingSlash]) => {
    const joined = "/" + segments.join("/");
    return trailingSlash && segments.length > 0 ? joined + "/" : joined;
  });

/** A suffix of one or more segments, optionally with a trailing slash; may be empty. */
const suffix: Arbitrary<string> = fc
  .tuple(fc.array(segment, { maxLength: 4 }), fc.boolean())
  .map(([segments, trailingSlash]) => segments.join("/") + (trailingSlash && segments.length > 0 ? "/" : ""));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("proxy matcher: fixed examples", () => {
  it("exports exactly the approved matcher", () => {
    expect(config).toEqual({ matcher: ["/admin/:path*", "/auth/:path*"] });
  });

  it.each([
    "/admin",
    "/admin/",
    "/admin/a",
    "/admin/a/b/c",
    "/admin/login",
    "/auth",
    "/auth/",
    "/auth/callback",
    "/auth/a/b",
  ])("matches %s", (p) => {
    expect(referenceMatches(p)).toBe(true);
    expect(proxyMatches(p)).toBe(true);
  });

  it.each([
    "/administrator",
    "/admins",
    "/adminx",
    "/authentication",
    "/author",
    "/authx",
    "/api/admin",
    "/x/admin",
    "/public/admin",
    "/_next/static/x.js",
    "/_next/image",
  ])("does not match %s", (p) => {
    expect(referenceMatches(p)).toBe(false);
    expect(proxyMatches(p)).toBe(false);
  });
});

describe("proxy matcher: public routes", () => {
  it("excludes all ten configured public routes", () => {
    const paths = businessConfig.routes.map((route) => route.path);
    expect(paths).toHaveLength(10);
    for (const p of paths) {
      expect(proxyMatches(p)).toBe(false);
    }
  });
});

describe("Property 9: the proxy matcher selects only admin and auth paths", () => {
  // Feature: nail-up-supabase-foundation, Property 9: The proxy matcher selects only admin and auth paths
  // Validates: Requirements 18.2, 18.5
  it("agrees with the Property 9 reference for arbitrary paths", () => {
    fc.assert(
      fc.property(path, (p) => {
        expect(proxyMatches(p)).toBe(referenceMatches(p));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: nail-up-supabase-foundation, Property 9: The proxy matcher selects only admin and auth paths
  // Validates: Requirements 18.2
  it("matches every path beginning with /admin/ or /auth/", () => {
    fc.assert(
      fc.property(fc.constantFrom("/admin/", "/auth/"), suffix, (prefix, rest) => {
        expect(proxyMatches(prefix + rest)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: nail-up-supabase-foundation, Property 9: The proxy matcher selects only admin and auth paths
  // Validates: Requirements 18.5
  it("never matches a public route, with or without extra path segments", () => {
    // The root route "/" is excluded here because "/" plus a suffix can form
    // "/admin..." or "/auth..."; root-relative paths are covered by the first property.
    const nonRootRoutes = businessConfig.routes.map((route) => route.path).filter((p) => p !== "/");
    fc.assert(
      fc.property(fc.constantFrom(...nonRootRoutes), suffix, (route, rest) => {
        const candidate = rest.length > 0 ? `${route}/${rest}` : route;
        expect(proxyMatches(candidate)).toBe(false);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
