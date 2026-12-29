/**
 * Task 8.3: property tests for the error-mapping half of Property 10
 * (nail-up-supabase-foundation; Requirements 19.4 and 19.5).
 *
 * The repository half of Property 10 ("repositories never throw for expected
 * failures") is added in Task 31.7 and is not covered here.
 *
 * Storage fixtures below are plain-object markers. They do not validate the
 * real error shapes of the Supabase Storage package.
 */
import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it } from "vitest";
import { mapSupabaseError } from "@/lib/db/errors";
import type { AppError } from "@/lib/db/result";

const NUM_RUNS = 100;

const ALLOWED_CODES: ReadonlySet<string> = new Set([
  "validation",
  "unauthenticated",
  "forbidden",
  "not_found",
  "conflict",
  "storage",
  "database",
  "config",
]);

// Literal copy of the approved sentences (deliberately not SAFE_ERROR_MESSAGES).
const EXPECTED_MESSAGES: Readonly<Record<string, string>> = {
  validation: "Some of the information provided is not valid. Please check it and try again.",
  unauthenticated: "You need to sign in to continue.",
  forbidden: "You do not have permission to do that.",
  not_found: "We could not find what you were looking for.",
  conflict: "That change conflicts with existing information. Please review it and try again.",
  storage: "The file could not be processed. Please try again.",
  database: "Something went wrong on our side. Please try again later.",
  config: "The service is not configured correctly.",
};

const MARKER = "nailup:invalid_transition";
const ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

// ---------------------------------------------------------------------------
// Generators (none of these can throw)
// ---------------------------------------------------------------------------

const sqlStateLike: Arbitrary<string> = fc.string({ unit: fc.constantFrom(...ALNUM), minLength: 5, maxLength: 5 });
const exactCodes: Arbitrary<string> = fc.constantFrom(
  "23514", "23502", "22001", "22P02", "23505", "23503", "42501", "PGRST116",
);
const postgrestLike: Arbitrary<string> = fc
  .string({ unit: fc.constantFrom(..."0123456789".split("")), minLength: 3, maxLength: 3 })
  .map((digits) => `PGRST${digits}`);
const codeValue: Arbitrary<unknown> = fc.oneof(
  sqlStateLike,
  exactCodes,
  postgrestLike,
  fc.string(),
  fc.integer(),
  fc.constant(null),
  fc.constant(undefined),
);

const statusValue: Arbitrary<unknown> = fc.oneof(
  fc.integer({ min: 100, max: 599 }),
  fc.constantFrom(401, "401"),
  fc.string(),
  fc.integer({ min: 100, max: 599 }).map(String),
  fc.constant(null),
);

const nameValue: Arbitrary<unknown> = fc.oneof(
  fc.constantFrom("StorageError", "StorageApiError", "StorageUnknownError", "Error", "PostgrestError"),
  fc.string(),
  fc.integer(),
);

const markerText: Arbitrary<string> = fc
  .tuple(fc.string(), fc.string())
  .map(([before, after]) => `${before}${MARKER}${after}`);
const textValue: Arbitrary<unknown> = fc.oneof(fc.string(), markerText, fc.integer(), fc.constant(null));

/** An error-like object with any mix of the fields the mapper reads. */
const errorLike: Arbitrary<Record<string, unknown>> = fc.record(
  {
    code: codeValue,
    message: textValue,
    details: textValue,
    hint: textValue,
    status: statusValue,
    statusCode: statusValue,
    name: nameValue,
    __isStorageError: fc.oneof(fc.boolean(), fc.constantFrom("true", 1, null)),
  },
  { requiredKeys: [] },
);

const THROWING_KEYS = ["code", "message", "details", "hint", "status", "statusCode", "name", "__isStorageError"];

/** An error-like object where a chosen subset of fields are getters that throw. */
const throwingGetterObject: Arbitrary<Record<string, unknown>> = fc
  .tuple(errorLike, fc.subarray(THROWING_KEYS, { minLength: 1 }))
  .map(([base, keys]) => {
    const target: Record<string, unknown> = { ...base };
    for (const key of keys) {
      Object.defineProperty(target, key, {
        enumerable: true,
        configurable: true,
        get() {
          throw new Error(`getter ${key} threw`);
        },
      });
    }
    return target;
  });

const arbitraryInput: Arbitrary<unknown> = fc.oneof(
  fc.anything(),
  fc.object(),
  fc.string(),
  fc.double({ noNaN: false }),
  fc.integer(),
  fc.boolean(),
  fc.constantFrom(null, undefined),
  fc.array(fc.anything()),
  errorLike,
  throwingGetterObject,
);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function expectValidAppError(result: AppError): void {
  expect(result !== null && typeof result === "object").toBe(true);
  expect(Object.keys(result).sort()).toEqual(["code", "message"]);
  expect(typeof result.code).toBe("string");
  expect(typeof result.message).toBe("string");
  expect(ALLOWED_CODES.has(result.code)).toBe(true);
  expect(result.message).toBe(EXPECTED_MESSAGES[result.code]);
}

describe("mapSupabaseError properties", () => {
  // Feature: nail-up-supabase-foundation, Property 10: Error mapping is total and repositories never throw for expected failures (mapping part)
  // Validates: Requirements 19.4, 19.5
  it("never throws for arbitrary values, error-like objects and throwing getters", () => {
    fc.assert(
      fc.property(arbitraryInput, (input) => {
        expect(() => mapSupabaseError(input)).not.toThrow();
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: nail-up-supabase-foundation, Property 10: Error mapping is total and repositories never throw for expected failures (mapping part)
  // Validates: Requirements 19.4, 19.5
  it("returns a valid AppError with exactly code and message for arbitrary inputs", () => {
    fc.assert(
      fc.property(arbitraryInput, (input) => {
        expectValidAppError(mapSupabaseError(input));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: nail-up-supabase-foundation, Property 10: Error mapping is total and repositories never throw for expected failures (mapping part)
  // Validates: Requirements 19.4, 19.5
  it("returns an allowed code and its fixed sentence for SQLSTATE, PostgREST, HTTP status and storage shapes", () => {
    fc.assert(
      fc.property(errorLike, (input) => {
        expectValidAppError(mapSupabaseError(input));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: nail-up-supabase-foundation, Property 10: Error mapping is total and repositories never throw for expected failures (mapping part)
  // Validates: Requirements 19.4, 19.5
  it("returns the conflict sentence when the invalid-transition marker is embedded in message, details or hint", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("message", "details", "hint"),
        markerText,
        errorLike,
        (field, text, extra) => {
          const result = mapSupabaseError({ ...extra, [field]: text });
          expectValidAppError(result);
          expect(result.code).toBe("conflict");
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: nail-up-supabase-foundation, Property 10: Error mapping is total and repositories never throw for expected failures (mapping part)
  // Validates: Requirements 19.4, 19.5
  it("stays total and valid when some fields are throwing getters", () => {
    fc.assert(
      fc.property(throwingGetterObject, (input) => {
        let result: AppError | undefined;
        expect(() => {
          result = mapSupabaseError(input);
        }).not.toThrow();
        expectValidAppError(result as AppError);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: nail-up-supabase-foundation, Property 10: Error mapping is total and repositories never throw for expected failures (mapping part)
  // Validates: Requirements 19.4, 19.5
  it("does not return raw message, details or hint text as the user-facing message", () => {
    const rawText: Arbitrary<string> = fc.string({ minLength: 4 }).map((tail) => `RAW-${tail}`);
    fc.assert(
      fc.property(
        rawText,
        rawText,
        rawText,
        errorLike,
        (rawMessage, rawDetails, rawHint, extra) => {
          const result = mapSupabaseError({
            ...extra,
            message: rawMessage,
            details: rawDetails,
            hint: rawHint,
          });
          expectValidAppError(result);
          for (const raw of [rawMessage, rawDetails, rawHint]) {
            expect(result.message).not.toBe(raw);
            expect(result.message.includes(raw)).toBe(false);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
