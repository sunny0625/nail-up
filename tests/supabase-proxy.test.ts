// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { ConfigError } from "@/lib/supabase/env";
import { updateSession } from "@/lib/supabase/proxy";

/*
 * Example tests for the session proxy (nail-up-supabase-foundation, task 11.3;
 * Requirements 18.1, 18.3 and 14.9).
 *
 * `@supabase/ssr` is mocked with a fake client and a call log, so no real
 * Supabase client is created and no network request is made. `NextRequest` and
 * `NextResponse` are the real Next.js objects; `NextResponse.next` is spied on
 * with its real implementation so each response it builds can be identified.
 * Only synthetic environment values are used.
 */

type CookieToSet = { name: string; value: string; options: Record<string, unknown> };
type CookieAdapter = {
  getAll: () => { name: string; value: string }[] | null;
  setAll: (cookies: CookieToSet[], headers: Record<string, string>) => void;
};
type ServerClientOptions = { cookies: CookieAdapter };
type ClaimsResult = { data: { claims: Record<string, unknown> | null } | null; error: Error | null };

const mocks = vi.hoisted(() => {
  const callLog: string[] = [];
  const getClaims = vi.fn<() => Promise<ClaimsResult>>(async () => {
    callLog.push("getClaims");
    return { data: { claims: { sub: "synthetic-user" } }, error: null };
  });
  const getSession = vi.fn(async () => {
    callLog.push("getSession");
    return { data: { session: null }, error: null };
  });
  const getUser = vi.fn(async () => {
    callLog.push("getUser");
    return { data: { user: null }, error: null };
  });
  const from = vi.fn(() => {
    callLog.push("from");
    return {};
  });
  const createServerClient = vi.fn<(url: string, key: string, options: ServerClientOptions) => unknown>(() => {
    callLog.push("createServerClient");
    return { auth: { getClaims, getSession, getUser }, from };
  });
  return { callLog, getClaims, getSession, getUser, from, createServerClient };
});

vi.mock("@supabase/ssr", () => ({ createServerClient: mocks.createServerClient }));

const URL_VAR = "NEXT_PUBLIC_SUPABASE_URL";
const KEY_VAR = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";
const TEST_URL = "https://example.supabase.co";
const TEST_KEY = "dummy-publishable-key-nailup-test";

const REFRESHED: CookieToSet[] = [
  { name: "sb-a", value: "synthetic-new-a", options: { path: "/", httpOnly: true, sameSite: "lax", maxAge: 3600 } },
  { name: "sb-b", value: "synthetic-new-b", options: { path: "/admin", secure: true } },
];
const CACHE_HEADERS: Record<string, string> = {
  "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
  Expires: "0",
  Pragma: "no-cache",
};

function makeRequest(): NextRequest {
  return new NextRequest("http://localhost/admin", { headers: { cookie: "sb-a=synthetic-old-a" } });
}

/** The cookie adapter passed to the mocked SSR factory on its first call. */
function cookieAdapter(): CookieAdapter {
  const call = mocks.createServerClient.mock.calls[0];
  if (!call) throw new Error("expected createServerClient to have been called");
  return call[2].cookies;
}

/** Makes the next getClaims call behave like a token refresh that writes cookies. */
function simulateRefresh(): void {
  mocks.getClaims.mockImplementationOnce(async () => {
    mocks.callLog.push("getClaims");
    cookieAdapter().setAll(REFRESHED, CACHE_HEADERS);
    return { data: { claims: { sub: "synthetic-user" } }, error: null };
  });
}

let nextSpy: MockInstance<typeof NextResponse.next>;

beforeEach(() => {
  vi.stubEnv(URL_VAR, TEST_URL);
  vi.stubEnv(KEY_VAR, TEST_KEY);
  nextSpy = vi.spyOn(NextResponse, "next");
});

afterEach(() => {
  nextSpy.mockRestore();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  mocks.callLog.length = 0;
});

describe("updateSession: client calls", () => {
  it("calls getClaims exactly once, before any other client call, and never getSession", async () => {
    await updateSession(makeRequest());
    expect(mocks.getClaims).toHaveBeenCalledTimes(1);
    expect(mocks.callLog).toEqual(["createServerClient", "getClaims"]);
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("creates one server client with the URL, the key and a request-cookie adapter", async () => {
    const request = makeRequest();
    await updateSession(request);
    expect(mocks.createServerClient).toHaveBeenCalledTimes(1);
    expect(mocks.createServerClient).toHaveBeenCalledWith(
      TEST_URL,
      TEST_KEY,
      expect.objectContaining({
        cookies: expect.objectContaining({ getAll: expect.any(Function), setAll: expect.any(Function) }),
      }),
    );
    expect(cookieAdapter().getAll()).toEqual([{ name: "sb-a", value: "synthetic-old-a" }]);
  });
});

describe("updateSession: refreshed session", () => {
  it("returns the response that setAll built last, not the initial one", async () => {
    simulateRefresh();
    const response = await updateSession(makeRequest());
    const built = nextSpy.mock.results.map((result) => result.value);
    expect(built).toHaveLength(2);
    expect(response).toBe(built[1]);
    expect(response).not.toBe(built[0]);
  });

  it("updates the request cookies with the refreshed values", async () => {
    simulateRefresh();
    const request = makeRequest();
    await updateSession(request);
    expect(request.cookies.get("sb-a")?.value).toBe("synthetic-new-a");
    expect(request.cookies.get("sb-b")?.value).toBe("synthetic-new-b");
  });

  it("sets the response cookies with their original options", async () => {
    simulateRefresh();
    const response = await updateSession(makeRequest());
    expect(response.cookies.get("sb-a")).toEqual(
      expect.objectContaining({ value: "synthetic-new-a", path: "/", httpOnly: true, sameSite: "lax", maxAge: 3600 }),
    );
    expect(response.cookies.get("sb-b")).toEqual(
      expect.objectContaining({ value: "synthetic-new-b", path: "/admin", secure: true }),
    );
  });

  it("applies the cache headers supplied by Supabase", async () => {
    simulateRefresh();
    const response = await updateSession(makeRequest());
    expect(response.headers.get("cache-control")).toBe(CACHE_HEADERS["Cache-Control"]);
    expect(response.headers.get("expires")).toBe("0");
    expect(response.headers.get("pragma")).toBe("no-cache");
  });
});

describe("updateSession: no refresh, and no authorization decision", () => {
  it("returns the initial response when setAll is never called", async () => {
    const response = await updateSession(makeRequest());
    const built = nextSpy.mock.results.map((result) => result.value);
    expect(built).toHaveLength(1);
    expect(response).toBe(built[0]);
  });

  it.each<[string, ClaimsResult]>([
    ["an error result", { data: null, error: new Error("synthetic claims error") }],
    ["a no-claims result", { data: { claims: null }, error: null }],
  ])("passes the request through on %s, with no redirect", async (_label, result) => {
    mocks.getClaims.mockImplementationOnce(async () => {
      mocks.callLog.push("getClaims");
      return result;
    });
    const response = await updateSession(makeRequest());
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("rejects with ConfigError and creates no client when the URL is unset", async () => {
    vi.stubEnv(URL_VAR, undefined);
    await expect(updateSession(makeRequest())).rejects.toBeInstanceOf(ConfigError);
    expect(mocks.createServerClient).not.toHaveBeenCalled();
    expect(mocks.getClaims).not.toHaveBeenCalled();
  });
});

describe("root proxy", () => {
  it("delegates to updateSession and returns its result", async () => {
    const marker = NextResponse.next();
    const updateSessionMock = vi.fn(async () => marker);
    vi.doMock("@/lib/supabase/proxy", () => ({ updateSession: updateSessionMock }));
    try {
      vi.resetModules();
      const { proxy } = await import("@/proxy");
      const request = makeRequest();
      await expect(proxy(request)).resolves.toBe(marker);
      expect(updateSessionMock).toHaveBeenCalledTimes(1);
      expect(updateSessionMock).toHaveBeenCalledWith(request);
    } finally {
      vi.doUnmock("@/lib/supabase/proxy");
      vi.resetModules();
    }
  });
});
