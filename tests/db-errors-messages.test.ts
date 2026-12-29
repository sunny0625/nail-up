/**
 * Task 8.4: property tests for Property 11 (nail-up-supabase-foundation;
 * Requirements 19.4 and 19.5).
 *
 * Raw values are built from a "RAW" prefix plus a body of digits and symbols.
 * None of those characters occurs in any fixed sentence, so any 4-character
 * window of a raw value found in `AppError.message` is a genuine leak.
 */
import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it } from "vitest";
import { mapSupabaseError } from "@/lib/db/errors";
import type { AppError } from "@/lib/db/result";

const NUM_RUNS = 100;
const WINDOW = 4;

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
const SENTENCES: readonly string[] = Object.values(EXPECTED_MESSAGES);

const MARKER = "nailup:invalid_transition";
const SENTINEL_PREFIX = "RAW";
const SENTINEL_ALPHABET: readonly string[] = "0123456789_#$|~%".split("");

/** All 4-character windows of a string (empty when shorter than 4). */
function windows(text: string): string[] {
  const out: string[] = [];
  for (let i = 0; i + WINDOW <= text.length; i += 1) out.push(text.slice(i, i + WINDOW));
  return out;
}

function expectNoLeak(message: string, rawValues: readonly string[]): void {
  for (const raw of rawValues) {
    for (const w of windows(raw)) {
      expect(message.includes(w), `message leaked window ${JSON.stringify(w)} of ${JSON.stringify(raw)}`).toBe(false);
    }
  }
}

function expectSafeShape(result: AppError): void {
  expect(Object.keys(result).sort()).toEqual(["code", "message"]);
  expect(Object.prototype.hasOwnProperty.call(EXPECTED_MESSAGES, result.code)).toBe(true);
  expect(result.message).toBe(EXPECTED_MESSAGES[result.code]);
}

// ---------------------------------------------------------------------------
// Generators (none of these can throw)
// ---------------------------------------------------------------------------

const sentinel: Arbitrary<string> = fc
  .string({ unit: fc.constantFrom(...SENTINEL_ALPHABET), minLength: 4, maxLength: 24 })
  .map((body) => `${SENTINEL_PREFIX}${body}`);

const statusValue: Arbitrary<unknown> = fc.oneof(
  fc.integer({ min: 100, max: 599 }),
  fc.constant(401),
  fc.constant("401"),
  fc.constant(null),
  sentinel,
);

describe("Property 11: App_Error messages never contain raw error text", () => {
  // Feature: nail-up-supabase-foundation, Property 11: App_Error messages never contain raw error text
  // Validates: Requirements 19.4, 19.5
  it("returns the fixed sentence and none of the raw field text", () => {
    fc.assert(
      fc.property(
        fc.record({
          message: sentinel,
          details: sentinel,
          hint: sentinel,
          code: sentinel,
          name: sentinel,
          table: sentinel,
          constraint: sentinel,
          status: statusValue,
          statusCode: statusValue,
        }),
        (input) => {
          const result = mapSupabaseError(input);
          expectSafeShape(result);
          const raws: string[] = [input.message, input.details, input.hint, input.code, input.name, input.table, input.constraint];
          for (const s of [input.status, input.statusCode]) if (typeof s === "string") raws.push(s);
          for (const raw of raws) expect(raw).not.toBe(MARKER);
          expectNoLeak(result.message, raws);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: nail-up-supabase-foundation, Property 11: App_Error messages never contain raw error text
  // Validates: Requirements 19.4, 19.5
  it("maps the invalid-transition marker to the conflict sentence without leaking surrounding text", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("message", "details", "hint"),
        sentinel,
        sentinel,
        fc.record({
          message: sentinel,
          details: sentinel,
          hint: sentinel,
          code: sentinel,
          name: sentinel,
          table: sentinel,
          constraint: sentinel,
          status: statusValue,
        }),
        (field, before, after, others) => {
          const input: Record<string, unknown> = { ...others, [field]: `${before}${MARKER}${after}` };
          const result = mapSupabaseError(input);
          expect(result.code).toBe("conflict");
          expectSafeShape(result);
          expect(result.message).toBe(EXPECTED_MESSAGES.conflict);
          const raws: string[] = [before, after];
          for (const key of ["message", "details", "hint", "code", "name", "table", "constraint"] as const) {
            if (key !== field) raws.push(others[key]);
          }
          if (typeof others.status === "string") raws.push(others.status);
          expectNoLeak(result.message, raws);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: nail-up-supabase-foundation, Property 11: App_Error messages never contain raw error text
  // Validates: Requirements 19.4, 19.5
  it("never throws and always returns one of the eight fixed sentences for arbitrary input", () => {
    const throwingGetter: Arbitrary<unknown> = fc
      .subarray(["code", "message", "details", "hint", "status", "statusCode", "name", "__isStorageError"], { minLength: 1 })
      .map((keys) => {
        const target: Record<string, unknown> = {};
        for (const key of keys) {
          Object.defineProperty(target, key, {
            enumerable: true,
            get() {
              throw new Error(`getter ${key} failed`);
            },
          });
        }
        return target;
      });
    const errorLike: Arbitrary<unknown> = fc.record(
      {
        code: fc.anything(),
        message: fc.anything(),
        details: fc.anything(),
        hint: fc.anything(),
        status: fc.anything(),
        statusCode: fc.anything(),
        name: fc.anything(),
        __isStorageError: fc.anything(),
      },
      { requiredKeys: [] },
    );
    const inputs: Arbitrary<unknown> = fc.oneof(
      fc.anything(),
      fc.object(),
      fc.string(),
      fc.integer(),
      fc.boolean(),
      fc.constant(null),
      fc.constant(undefined),
      errorLike,
      throwingGetter,
    );
    fc.assert(
      fc.property(inputs, (input) => {
        let result: AppError | undefined;
        expect(() => {
          result = mapSupabaseError(input);
        }).not.toThrow();
        expect(SENTENCES).toContain(result?.message);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("uses a sentinel alphabet and prefix that cannot match any fixed sentence", () => {
    for (const ch of SENTINEL_ALPHABET) {
      for (const sentence of SENTENCES) expect(sentence.includes(ch)).toBe(false);
    }
    const probes: string[] = [SENTINEL_PREFIX];
    for (const ch of SENTINEL_ALPHABET) probes.push(`${SENTINEL_PREFIX}${ch}`);
    for (const probe of probes) {
      for (const w of windows(probe)) {
        for (const sentence of SENTENCES) expect(sentence.includes(w)).toBe(false);
      }
    }
    expect(SENTINEL_PREFIX.length).toBeLessThan(WINDOW);
    expect(MARKER.includes(SENTINEL_PREFIX)).toBe(false);
  });
});
