import { describe, expect, it } from "vitest";
import { mapSupabaseError } from "@/lib/db/errors";
import { SAFE_ERROR_MESSAGES, fail, ok, type AppErrorCode, type Result } from "@/lib/db/result";

/*
 * Example tests for the Supabase error mapper and the Result helpers
 * (nail-up-supabase-foundation, task 8.2; Requirement 19.5). Expected
 * sentences are literals, not values read from the code under test.
 *
 * Storage fixtures are plain objects carrying the approved markers. They do
 * NOT validate the shapes of errors thrown by the real installed Supabase
 * package.
 */

const MESSAGES: Record<AppErrorCode, string> = {
  validation: "Some of the information provided is not valid. Please check it and try again.",
  unauthenticated: "You need to sign in to continue.",
  forbidden: "You do not have permission to do that.",
  not_found: "We could not find what you were looking for.",
  conflict: "That change conflicts with existing information. Please review it and try again.",
  storage: "The file could not be processed. Please try again.",
  database: "Something went wrong on our side. Please try again later.",
  config: "The service is not configured correctly.",
};

const RAW = 'RAW-SECRET-TEXT-12345 relation "public.appointments" violates check constraint';
const MARKER = "nailup:invalid_transition";

function throwingProperty(key: string, extra: Record<string, unknown> = {}): object {
  const target: Record<string, unknown> = { ...extra };
  Object.defineProperty(target, key, {
    enumerable: true,
    get() {
      throw new Error("getter failure");
    },
  });
  return target;
}

describe("SAFE_ERROR_MESSAGES", () => {
  it.each(Object.entries(MESSAGES) as [AppErrorCode, string][])("uses the fixed sentence for %s", (code, sentence) => {
    expect(SAFE_ERROR_MESSAGES[code]).toBe(sentence);
  });

  it("defines exactly eight codes", () => {
    expect(Object.keys(SAFE_ERROR_MESSAGES)).toHaveLength(8);
  });
});

describe("mapSupabaseError mapping table", () => {
  const cases: [string, unknown, AppErrorCode][] = [
    ["code 23514", { code: "23514" }, "validation"],
    ["code 23502", { code: "23502" }, "validation"],
    ["code 22001", { code: "22001" }, "validation"],
    ["code 22P02", { code: "22P02" }, "validation"],
    ["code 23505", { code: "23505" }, "conflict"],
    ["code 23503", { code: "23503" }, "conflict"],
    ["code 42501", { code: "42501" }, "forbidden"],
    ["marker in message", { message: `${MARKER}: not allowed` }, "conflict"],
    ["marker in details", { details: MARKER }, "conflict"],
    ["marker in hint", { hint: `see ${MARKER}` }, "conflict"],
    ["code PGRST116", { code: "PGRST116" }, "not_found"],
    ["status 401", { status: 401 }, "unauthenticated"],
    ['status "401"', { status: "401" }, "unauthenticated"],
    ["statusCode 401", { statusCode: 401 }, "unauthenticated"],
    ['statusCode "401"', { statusCode: "401" }, "unauthenticated"],
    ["__isStorageError true", { __isStorageError: true }, "storage"],
    ["name StorageError", { name: "StorageError" }, "storage"],
    ["name StorageApiError", { name: "StorageApiError" }, "storage"],
    ["name StorageUnknownError", { name: "StorageUnknownError" }, "storage"],
    ["empty object", {}, "database"],
    ["unrecognised code", { code: "99999" }, "database"],
    ["numeric code 23514", { code: 23514 }, "database"],
    ["status 500", { status: 500 }, "database"],
    ['__isStorageError "true"', { __isStorageError: "true" }, "database"],
    ["name StorageErrorX", { name: "StorageErrorX" }, "database"],
    ["name storageerror", { name: "storageerror" }, "database"],
    ["Error instance", new Error("ordinary failure"), "database"],
  ];

  it.each(cases)("maps %s", (_label, input, code) => {
    const result = mapSupabaseError(input);
    expect(result.code).toBe(code);
    expect(result.message).toBe(MESSAGES[code]);
  });
});

describe("A. fixed messages never carry raw text", () => {
  const rawInputs: [string, unknown][] = [
    ["message", { message: RAW }],
    ["details", { details: RAW }],
    ["hint", { hint: RAW }],
    ["code with raw message", { code: "23514", message: RAW, details: RAW, hint: RAW }],
    ["marker with raw text", { message: `${MARKER} ${RAW}`, details: RAW, hint: RAW }],
    ["Error instance", new Error(RAW)],
  ];

  it.each(rawInputs)("excludes raw text for %s", (_label, input) => {
    const result = mapSupabaseError(input);
    expect(result.message).not.toContain("RAW-SECRET-TEXT-12345");
    expect(result.message).not.toContain("public.appointments");
    expect(result.message).not.toContain(MARKER);
    expect(Object.keys(result).sort()).toEqual(["code", "message"]);
  });
});

describe("B. precedence", () => {
  const cases: [string, unknown, AppErrorCode][] = [
    ["marker beats code 42501", { message: MARKER, code: "42501" }, "conflict"],
    ["marker beats code 23514", { message: MARKER, code: "23514" }, "conflict"],
    ["code 42501 beats 401", { code: "42501", status: 401 }, "forbidden"],
    ["code PGRST116 beats 401", { code: "PGRST116", status: 401 }, "not_found"],
    ["401 beats __isStorageError", { status: 401, __isStorageError: true }, "unauthenticated"],
    ["401 beats storage name", { statusCode: "401", name: "StorageApiError" }, "unauthenticated"],
    ["code beats storage name", { code: "23505", name: "StorageError" }, "conflict"],
    [
      "marker beats everything",
      { hint: MARKER, code: "23514", status: 401, statusCode: 401, __isStorageError: true, name: "StorageError" },
      "conflict",
    ],
  ];

  it.each(cases)("%s", (_label, input, code) => {
    expect(mapSupabaseError(input)).toEqual({ code, message: MESSAGES[code] });
  });
});

describe("C. totality", () => {
  const inputs: [string, unknown][] = [
    ["null", null],
    ["undefined", undefined],
    ["number 401", 401],
    ["number 0", 0],
    ["number 42", 42],
    ['string "23514"', "23514"],
    ["string marker", MARKER],
    ["boolean true", true],
    ["boolean false", false],
    ["bigint", BigInt(401)],
    ["symbol", Symbol("error")],
    ["function", () => "x"],
    ["unknown object", { something: "else" }],
    ["array", [{ code: "23505" }]],
    ["throwing code getter", throwingProperty("code")],
    ["throwing message getter", throwingProperty("message")],
    ["throwing status getter", throwingProperty("status")],
  ];

  it.each(inputs)("maps %s to database without throwing", (_label, input) => {
    expect(() => mapSupabaseError(input)).not.toThrow();
    expect(mapSupabaseError(input)).toEqual({ code: "database", message: MESSAGES.database });
  });

  it("does not let a throwing message getter hide a recognised code", () => {
    const input = throwingProperty("message", { code: "23505" });
    expect(() => mapSupabaseError(input)).not.toThrow();
    expect(mapSupabaseError(input).code).toBe("conflict");
  });

  it("does not let a throwing code getter hide a recognised status", () => {
    const input = throwingProperty("code", { status: 401 });
    expect(() => mapSupabaseError(input)).not.toThrow();
    expect(mapSupabaseError(input).code).toBe("unauthenticated");
  });
});

describe("D. ok() and fail()", () => {
  it("ok(5) returns a success result", () => {
    const result: Result<number> = ok(5);
    expect(result).toEqual({ ok: true, data: 5 });
    if (result.ok) {
      expect(result.data).toBe(5);
    } else {
      expect.unreachable("expected a success result");
    }
  });

  it("fail('not_found') returns the fixed message and no fieldErrors key", () => {
    const result: Result<number> = fail<number>("not_found");
    expect(result).toEqual({ ok: false, error: { code: "not_found", message: MESSAGES.not_found } });
    if (result.ok) {
      expect.unreachable("expected a failure result");
    } else {
      expect(result.error.code).toBe("not_found");
      expect(result.error.message).toBe("We could not find what you were looking for.");
      expect("fieldErrors" in result.error).toBe(false);
    }
  });

  it("fail('validation', fieldErrors) keeps the caller-supplied fieldErrors", () => {
    const result: Result<number> = fail<number>("validation", { name: ["Required"] });
    if (result.ok) {
      expect.unreachable("expected a failure result");
    } else {
      expect(result.error.code).toBe("validation");
      expect(result.error.message).toBe(MESSAGES.validation);
      expect(result.error.fieldErrors).toEqual({ name: ["Required"] });
    }
  });
});
