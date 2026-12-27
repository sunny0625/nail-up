import fc, { type Arbitrary } from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfigError, getSupabasePublicEnv } from "@/lib/supabase/env";

/*
 * Task 9.3: property test for Property 8, "Configuration errors never reveal
 * a value" (nail-up-supabase-foundation; Requirement 17.8).
 *
 * Every failing run asserts the exact fixed message for the named variable,
 * which depends only on the variable name. Value-absence checks run only for
 * generated values that cannot be a substring of either fixed message: values
 * containing the sentinel "~" or the sequence "://". A deterministic check
 * confirms both markers are absent from the fixed messages.
 *
 * Both variables are set with `vi.stubEnv` in every run and removed in a
 * `finally` block, so no real environment value is read or relied on. All
 * secret-like values are synthetic and assembled from fragments at run time.
 */

const NUM_RUNS = 100;

const URL_VAR = "NEXT_PUBLIC_SUPABASE_URL";
const KEY_VAR = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";

// Literal copies of the fixed messages (deliberately not built from the code under test).
const URL_MESSAGE = "Missing or invalid environment variable: NEXT_PUBLIC_SUPABASE_URL";
const KEY_MESSAGE = "Missing or invalid environment variable: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";

const SENTINEL = "~";
const SCHEME_SEPARATOR = ":" + "//";
const ZOD_DETAILS = ["expected", "received", "issues", "invalid_format", "too_small", "ZodError"];

/** True when a value cannot occur inside either fixed message. */
function isAbsenceCheckable(value: string | undefined): value is string {
  return typeof value === "string" && (value.includes(SENTINEL) || value.includes(SCHEME_SEPARATOR));
}

// ---------------------------------------------------------------------------
// Generators (synthetic values only)
// ---------------------------------------------------------------------------

const LOWER_ALNUM = "abcdefghijklmnopqrstuvwxyz0123456789".split("");
const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_".split("");
const HEX = "0123456789abcdef".split("");

const label: Arbitrary<string> = fc.string({ unit: fc.constantFrom(...LOWER_ALNUM), minLength: 1, maxLength: 12 });
const base64Body: Arbitrary<string> = fc.string({ unit: fc.constantFrom(...BASE64URL), minLength: 8, maxLength: 64 });
const hexBody: Arbitrary<string> = fc.string({ unit: fc.constantFrom(...HEX), minLength: 16, maxLength: 64 });
const whitespace: Arbitrary<string> = fc.string({
  unit: fc.constantFrom(" ", "\t", "\n", "\r", "\u00a0"),
  maxLength: 40,
});

/** Secret-like strings, each carrying the sentinel so absence can be checked. */
const secretLike: Arbitrary<string> = fc.oneof(
  // Supabase secret-key and publishable-key shapes.
  hexBody.map((body) => [["sb", "secret"].join("_"), body].join("_") + SENTINEL),
  base64Body.map((body) => [["sb", "publishable"].join("_"), body].join("_") + SENTINEL),
  // JWT-like value.
  fc.tuple(base64Body, base64Body, base64Body).map(([a, b, c]) => ["eyJ" + a, b, c].join(".") + SENTINEL),
  // Long random token.
  fc.string({ unit: fc.constantFrom(...BASE64URL), minLength: 200, maxLength: 600 }).map((t) => SENTINEL + t),
);

/** A credential-bearing PostgreSQL URL built from fragments; contains "://". */
const postgresUrlLike: Arbitrary<string> = fc
  .tuple(label, base64Body, label)
  .map(
    ([user, password, host]) =>
      ["postgre", "sql"].join("") + SCHEME_SEPARATOR + user + ":" + password + "@" + host + ".example.invalid:5432/postgres",
  );

/** Values that must fail URL validation. */
const invalidUrl: Arbitrary<string | undefined> = fc.oneof(
  fc.constant(undefined),
  fc.constant(""),
  whitespace,
  // No usable scheme: the sentinel prefix guarantees new URL() rejects it.
  fc.string({ unit: "grapheme", maxLength: 200 }).map((s) => SENTINEL + s),
  fc.string({ minLength: 1000, maxLength: 4000 }).map((s) => SENTINEL + s),
  fc.webUrl({ validSchemes: ["http", "ftp"] }),
  postgresUrlLike,
  secretLike,
);

/** Any publishable-key value, valid or not. */
const anyKey: Arbitrary<string | undefined> = fc.oneof(
  fc.constant(undefined),
  fc.constant(""),
  whitespace,
  fc.string({ unit: "grapheme", maxLength: 200 }),
  fc.string({ minLength: 1000, maxLength: 4000 }),
  secretLike,
  postgresUrlLike,
);

/** A constructed HTTPS URL that passes validation; contains "://". */
const validHttpsUrl: Arbitrary<string> = fc
  .tuple(label, fc.option(label, { nil: undefined }))
  .map(([sub, path]) => "https" + SCHEME_SEPARATOR + sub + ".example.invalid" + (path ? "/" + SENTINEL + path : ""));

/** Values that must fail publishable-key validation. */
const invalidKey: Arbitrary<string | undefined> = fc.oneof(fc.constant(undefined), fc.constant(""), whitespace);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function captureError(url: string | undefined, key: string | undefined): unknown {
  vi.stubEnv(URL_VAR, url);
  vi.stubEnv(KEY_VAR, key);
  try {
    getSupabasePublicEnv();
  } catch (error) {
    return error;
  } finally {
    vi.unstubAllEnvs();
  }
  throw new Error("expected getSupabasePublicEnv() to throw");
}

function expectSafeConfigError(
  error: unknown,
  variable: string,
  message: string,
  suppliedValues: readonly (string | undefined)[],
): void {
  expect(error).toBeInstanceOf(ConfigError);
  const configError = error as ConfigError;
  expect(configError.variable).toBe(variable);
  expect(configError.message).toBe(message);

  const rendered = [configError.message, String(configError), JSON.stringify(configError)];
  for (const value of suppliedValues) {
    if (!isAbsenceCheckable(value)) continue;
    for (const text of rendered) {
      expect(text.includes(value)).toBe(false);
    }
  }
  for (const detail of ZOD_DETAILS) {
    for (const text of rendered) {
      expect(text.includes(detail)).toBe(false);
    }
  }
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Property 8: configuration errors never reveal a value", () => {
  it("uses absence markers that cannot occur in either fixed message", () => {
    for (const message of [URL_MESSAGE, KEY_MESSAGE]) {
      expect(message.includes(SENTINEL)).toBe(false);
      expect(message.includes(SCHEME_SEPARATOR)).toBe(false);
      expect(message.includes("/")).toBe(false);
    }
  });

  // Feature: nail-up-supabase-foundation, Property 8: Configuration errors never reveal a value
  // Validates: Requirements 17.8
  it("an invalid or missing URL, with any key, names only the URL variable and reveals no value", () => {
    fc.assert(
      fc.property(invalidUrl, anyKey, (url, key) => {
        const error = captureError(url, key);
        expectSafeConfigError(error, URL_VAR, URL_MESSAGE, [url, key]);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: nail-up-supabase-foundation, Property 8: Configuration errors never reveal a value
  // Validates: Requirements 17.8
  it("a valid HTTPS URL with a missing or blank key names only the key variable and reveals no value", () => {
    fc.assert(
      fc.property(validHttpsUrl, invalidKey, (url, key) => {
        const error = captureError(url, key);
        expectSafeConfigError(error, KEY_VAR, KEY_MESSAGE, [url, key]);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: nail-up-supabase-foundation, Property 8: Configuration errors never reveal a value
  // Validates: Requirements 17.8
  it("any failing combination exposes no raw Zod detail or supplied value", () => {
    const failingCase: Arbitrary<{ url: string | undefined; key: string | undefined; variable: string; message: string }> =
      fc.oneof(
        fc.tuple(invalidUrl, anyKey).map(([url, key]) => ({ url, key, variable: URL_VAR, message: URL_MESSAGE })),
        fc.tuple(validHttpsUrl, invalidKey).map(([url, key]) => ({ url, key, variable: KEY_VAR, message: KEY_MESSAGE })),
      );
    fc.assert(
      fc.property(failingCase, ({ url, key, variable, message }) => {
        const error = captureError(url, key);
        expectSafeConfigError(error, variable, message, [url, key]);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
