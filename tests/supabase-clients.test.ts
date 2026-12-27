import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/*
 * Example tests for the Supabase client factories
 * (nail-up-supabase-foundation, task 10.2; Requirements 17.1, 17.2, 17.15 and 1.5).
 *
 * `@supabase/supabase-js`, `@supabase/ssr`, `server-only` and `next/headers`
 * are mocked, so no real Supabase client is created and no network request is
 * made. Each factory spy returns a new marker object per call. Only synthetic
 * environment values are used, set with `vi.stubEnv` and restored after each
 * test.
 */

type CookieToSet = { name: string; value: string; options: Record<string, unknown> };
type ServerClientOptions = {
  cookies: {
    getAll: () => unknown;
    setAll: (cookies: CookieToSet[], headers: Record<string, string>) => void;
  };
};

const mocks = vi.hoisted(() => {
  const cookieStore = {
    getAll: vi.fn<() => { name: string; value: string }[]>(() => []),
    set: vi.fn<(name: string, value: string, options?: unknown) => void>(),
  };
  return {
    createClient: vi.fn<(url: string, key: string, options?: unknown) => { kind: string }>(() => ({
      kind: "public-client",
    })),
    createSsrServerClient: vi.fn<(url: string, key: string, options: ServerClientOptions) => { kind: string }>(
      () => ({ kind: "server-client" }),
    ),
    cookieStore,
    cookies: vi.fn(async () => cookieStore),
  };
});

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("@supabase/ssr", () => ({ createServerClient: mocks.createSsrServerClient }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));

const URL_VAR = "NEXT_PUBLIC_SUPABASE_URL";
const KEY_VAR = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";
const TEST_URL = "https://example.supabase.co";
const TEST_KEY = "dummy-publishable-key-nailup-test";

function setEnv(url: string | undefined, key: string | undefined): void {
  vi.stubEnv(URL_VAR, url);
  vi.stubEnv(KEY_VAR, key);
}

async function loadFactories() {
  vi.resetModules();
  const env = await import("@/lib/supabase/env");
  const publicModule = await import("@/lib/supabase/public");
  const serverModule = await import("@/lib/supabase/server");
  return { env, publicModule, serverModule };
}

/** Returns the cookie adapter passed to the SSR factory on the given call. */
function cookieAdapter(callIndex = 0): ServerClientOptions["cookies"] {
  const call = mocks.createSsrServerClient.mock.calls[callIndex];
  if (!call) throw new Error(`expected an SSR factory call at index ${callIndex}`);
  return call[2].cookies;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.resetModules();
});

describe("createPublicClient", () => {
  it("returns a new instance on every call", async () => {
    setEnv(TEST_URL, TEST_KEY);
    const { publicModule } = await loadFactories();
    const first = publicModule.createPublicClient();
    const second = publicModule.createPublicClient();
    expect(first).not.toBe(second);
    expect(mocks.createClient).toHaveBeenCalledTimes(2);
  });

  it("passes the URL, the publishable key and exactly persistSession: false", async () => {
    setEnv(TEST_URL, TEST_KEY);
    const { publicModule } = await loadFactories();
    publicModule.createPublicClient();
    expect(mocks.createClient).toHaveBeenCalledWith(TEST_URL, TEST_KEY, { auth: { persistSession: false } });
  });

  it("passes no cookie adapter and uses neither the SSR factory nor cookies()", async () => {
    setEnv(TEST_URL, TEST_KEY);
    const { publicModule } = await loadFactories();
    publicModule.createPublicClient();
    const options = mocks.createClient.mock.calls[0]?.[2] as Record<string, unknown>;
    expect(options).not.toHaveProperty("cookies");
    expect(mocks.createSsrServerClient).not.toHaveBeenCalled();
    expect(mocks.cookies).not.toHaveBeenCalled();
  });
});

describe("createServerClient", () => {
  it("returns a new instance on every call, reading cookies each time", async () => {
    setEnv(TEST_URL, TEST_KEY);
    const { serverModule } = await loadFactories();
    const first = await serverModule.createServerClient();
    const second = await serverModule.createServerClient();
    expect(first).not.toBe(second);
    expect(mocks.cookies).toHaveBeenCalledTimes(2);
    expect(mocks.createSsrServerClient).toHaveBeenCalledTimes(2);
    expect(mocks.createSsrServerClient).toHaveBeenCalledWith(
      TEST_URL,
      TEST_KEY,
      expect.objectContaining({
        cookies: expect.objectContaining({ getAll: expect.any(Function), setAll: expect.any(Function) }),
      }),
    );
  });

  it("getAll returns the cookie store's cookies", async () => {
    setEnv(TEST_URL, TEST_KEY);
    const storeCookies = [{ name: "sb-test", value: "synthetic-cookie-value" }];
    mocks.cookieStore.getAll.mockReturnValueOnce(storeCookies);
    const { serverModule } = await loadFactories();
    await serverModule.createServerClient();
    expect(cookieAdapter().getAll()).toBe(storeCookies);
    expect(mocks.cookieStore.getAll).toHaveBeenCalledTimes(1);
  });

  it("setAll forwards each cookie's name, value and options to the cookie store", async () => {
    setEnv(TEST_URL, TEST_KEY);
    const { serverModule } = await loadFactories();
    await serverModule.createServerClient();
    const toSet: CookieToSet[] = [
      { name: "sb-a", value: "synthetic-a", options: { path: "/" } },
      { name: "sb-b", value: "synthetic-b", options: { httpOnly: true } },
    ];
    cookieAdapter().setAll(toSet, {});
    expect(mocks.cookieStore.set).toHaveBeenCalledTimes(2);
    expect(mocks.cookieStore.set).toHaveBeenNthCalledWith(1, "sb-a", "synthetic-a", { path: "/" });
    expect(mocks.cookieStore.set).toHaveBeenNthCalledWith(2, "sb-b", "synthetic-b", { httpOnly: true });
  });

  it("setAll does not throw when the cookie store cannot set cookies", async () => {
    setEnv(TEST_URL, TEST_KEY);
    mocks.cookieStore.set.mockImplementationOnce(() => {
      throw new Error("Cookies can only be modified in a Server Action or Route Handler.");
    });
    const { serverModule } = await loadFactories();
    await serverModule.createServerClient();
    expect(() =>
      cookieAdapter().setAll([{ name: "sb-a", value: "synthetic-a", options: {} }], {}),
    ).not.toThrow();
  });
});

describe("import-time and environment behaviour", () => {
  it("importing both modules with no variables set throws nothing and creates no client", async () => {
    setEnv(undefined, undefined);
    await expect(loadFactories()).resolves.toBeDefined();
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.createSsrServerClient).not.toHaveBeenCalled();
    expect(mocks.cookies).not.toHaveBeenCalled();
  });

  it("with the URL unset, each factory throws ConfigError and creates no client", async () => {
    setEnv(undefined, TEST_KEY);
    const { env, publicModule, serverModule } = await loadFactories();

    expect(() => publicModule.createPublicClient()).toThrow(env.ConfigError);
    await expect(serverModule.createServerClient()).rejects.toBeInstanceOf(env.ConfigError);

    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.createSsrServerClient).not.toHaveBeenCalled();
    // The environment is validated before cookies() is read.
    expect(mocks.cookies).not.toHaveBeenCalled();
  });

  it("exports only the two factories, and no privileged factory module exists", async () => {
    setEnv(undefined, undefined);
    const { publicModule, serverModule } = await loadFactories();
    expect(Object.keys(publicModule)).toEqual(["createPublicClient"]);
    expect(Object.keys(serverModule)).toEqual(["createServerClient"]);
    expect(existsSync(join(process.cwd(), "lib", "supabase", "admin.ts"))).toBe(false);
    expect(existsSync(join(process.cwd(), "lib", "supabase", "env.server.ts"))).toBe(false);
  });
});
