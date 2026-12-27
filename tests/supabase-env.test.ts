import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/*
 * Example tests for the public Supabase environment module
 * (nail-up-supabase-foundation, task 9.2; Requirements 1.5, 17.6, 17.7 and 17.8).
 *
 * Every test sets both variables explicitly with `vi.stubEnv`, including
 * "unset" through `undefined`, so no real environment value is read or relied
 * on. `vi.unstubAllEnvs()` restores the original environment after each test.
 * Only synthetic dummy values are used.
 *
 * Forbidden variable names are built from fragments at run time, so this file
 * never contains them as complete literals.
 */

const URL_VAR = "NEXT_PUBLIC_SUPABASE_URL";
const KEY_VAR = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";

const VALID_URL = "https://example.supabase.co";
const VALID_KEY = "dummy-publishable-key-nailup-test";

// Vitest runs from the project root. Under the jsdom environment
// `import.meta.url` is not a file URL, so the path is built from the root.
const ENV_MODULE_PATH = join(process.cwd(), "lib", "supabase", "env.ts");

const FORBIDDEN_NAMES: readonly string[] = [
  ["SUPABASE", "SECRET", "KEY"].join("_"),
  ["SUPABASE", "SERVICE", "ROLE", "KEY"].join("_"),
  ["NAILUP", "DEV", "DATABASE", "URL"].join("_"),
  ["DATABASE", "URL"].join("_"),
  ["SUPABASE", "DB", "PASSWORD"].join("_"),
];

function setEnv(url: string | undefined, key: string | undefined): void {
  vi.stubEnv(URL_VAR, url);
  vi.stubEnv(KEY_VAR, key);
}

async function loadModule() {
  vi.resetModules();
  return import("@/lib/supabase/env");
}

/**
 * Loads a fresh module, calls the reader and returns the thrown error together
 * with that same module's ConfigError class, failing if nothing is thrown.
 */
async function captureError() {
  const { ConfigError, getSupabasePublicEnv } = await loadModule();
  try {
    getSupabasePublicEnv();
  } catch (error) {
    return { ConfigError, error };
  }
  throw new Error("expected getSupabasePublicEnv() to throw");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("lib/supabase/env import", () => {
  it("imports without throwing when both public variables are unset", async () => {
    setEnv(undefined, undefined);
    await expect(loadModule()).resolves.toBeDefined();
  });

  it("exports only ConfigError and getSupabasePublicEnv", async () => {
    setEnv(undefined, undefined);
    const mod = await loadModule();
    expect(Object.keys(mod).sort()).toEqual(["ConfigError", "getSupabasePublicEnv"]);
  });
});

describe("getSupabasePublicEnv: URL", () => {
  it("accepts a valid HTTPS URL and returns it unchanged", async () => {
    setEnv(VALID_URL, VALID_KEY);
    const { getSupabasePublicEnv } = await loadModule();
    expect(getSupabasePublicEnv()).toEqual({ url: VALID_URL, publishableKey: VALID_KEY });
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["whitespace only", "   "],
    ["malformed", "not-a-url"],
    ["HTTP", "http://example.supabase.co"],
    ["FTP", "ftp://example.supabase.co"],
  ])("rejects a %s URL with ConfigError naming the URL variable", async (_label, value) => {
    setEnv(value, VALID_KEY);
    const { ConfigError, error } = await captureError();
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as InstanceType<typeof ConfigError>).variable).toBe(URL_VAR);
  });
});

describe("getSupabasePublicEnv: publishable key", () => {
  it("accepts a present publishable key", async () => {
    setEnv(VALID_URL, VALID_KEY);
    const { getSupabasePublicEnv } = await loadModule();
    expect(getSupabasePublicEnv().publishableKey).toBe(VALID_KEY);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["whitespace only", "   "],
  ])("rejects a %s key with ConfigError naming the key variable", async (_label, value) => {
    setEnv(VALID_URL, value);
    const { ConfigError, error } = await captureError();
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as InstanceType<typeof ConfigError>).variable).toBe(KEY_VAR);
  });

  it("reports the URL variable first when both variables are missing", async () => {
    setEnv(undefined, undefined);
    const { ConfigError, error } = await captureError();
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as InstanceType<typeof ConfigError>).variable).toBe(URL_VAR);
  });
});

describe("ConfigError content", () => {
  // An invalid key can only be empty or whitespace, so the distinctive canary
  // value is checked on the URL case. Both cases check the fixed message and
  // the absence of raw Zod details.
  const URL_CANARY = "https-canary-nailup-test.invalid";
  const ZOD_DETAILS = ["expected", "received", "issues", "invalid_format", "too_small"];

  it.each([
    [URL_VAR, URL_CANARY, VALID_KEY],
    [KEY_VAR, VALID_URL, "   "],
  ])("names only %s and exposes no raw Zod detail", async (name, url, key) => {
    setEnv(url, key);
    const { ConfigError, error } = await captureError();

    expect(error).toBeInstanceOf(ConfigError);
    expect(error).toBeInstanceOf(Error);
    const configError = error as Error & { variable: string; cause?: unknown };
    expect(configError.name).toBe("ConfigError");
    expect(configError.message).toBe(`Missing or invalid environment variable: ${name}`);
    expect(configError.variable).toBe(name);
    expect(configError.cause).toBeUndefined();

    const serialized = JSON.stringify(configError);
    for (const zodDetail of ZOD_DETAILS) {
      expect(configError.message).not.toContain(zodDetail);
      expect(serialized).not.toContain(zodDetail);
    }
  });

  it("does not include the supplied invalid URL in the message or serialized error", async () => {
    setEnv(URL_CANARY, VALID_KEY);
    const error = (await captureError()).error as Error;
    expect(error.message).not.toContain(URL_CANARY);
    expect(JSON.stringify(error)).not.toContain(URL_CANARY);
  });

  it("does not include a distinctive invalid URL value anywhere in the error", async () => {
    const canaryUrl = "http://canary-value-nailup-test.example";
    setEnv(canaryUrl, VALID_KEY);
    const error = (await captureError()).error as Error;
    expect(error.message).not.toContain("canary-value-nailup-test");
    expect(JSON.stringify(error)).not.toContain("canary-value-nailup-test");
    expect(String(error)).not.toContain("canary-value-nailup-test");
  });
});

describe("lib/supabase/env source and exports", () => {
  const source = readFileSync(ENV_MODULE_PATH, "utf8");

  it("reads exactly the two approved variables by literal name", () => {
    const reads = [...source.matchAll(/process\.env\.([A-Za-z0-9_]+)/g)].map((match) => match[1]);
    expect(reads.sort()).toEqual([KEY_VAR, URL_VAR].sort());
  });

  it("has no dynamic or destructured environment access", () => {
    expect(source).not.toMatch(/process\.env\s*\[/);
    expect(source).not.toMatch(/process\.env(?!\.[A-Za-z0-9_])/);
  });

  it("contains no forbidden secret or database URL name in its source or exports", async () => {
    for (const name of FORBIDDEN_NAMES) {
      expect(source).not.toContain(name);
    }
    setEnv(undefined, undefined);
    const exportNames = Object.keys(await loadModule());
    for (const name of FORBIDDEN_NAMES) {
      expect(exportNames).not.toContain(name);
    }
  });
});
