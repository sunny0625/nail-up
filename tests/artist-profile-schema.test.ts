import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it } from "vitest";
import { ArtistProfileSchema } from "@/lib/validation/artist-profile";

/*
 * Example tests for the ArtistProfile Content_Schema (task 6.5; Requirements
 * 2.13, 2.14, 7.2 and 13.1, and the schema half of 13.9). The values below
 * are test fixtures only, not business facts. Property 1 and Property 2 are
 * added to this file by tasks 6.6 and 6.7.
 */

const PHOTO = {
  kind: "content",
  src: "/images/artist/artist-portrait.jpg",
  width: 800,
  height: 1000,
  alt: "Portrait of the artist",
} as const;

/** A fully populated record (test fixture values only). */
const FULL_PROFILE = {
  name: "Fixture Name",
  biography: "Fixture biography.",
  qualifications: ["Fixture qualification"],
  awards: ["Fixture award"],
  yearsOfExperience: 5,
  philosophy: "Fixture philosophy.",
  studioExperience: "Fixture studio experience.",
  photo: PHOTO,
} as const;

const ALL_FIELDS = [
  "name",
  "biography",
  "qualifications",
  "awards",
  "yearsOfExperience",
  "philosophy",
  "studioExperience",
  "photo",
] as const;

const STRING_FIELDS = ["name", "biography", "philosophy", "studioExperience"] as const;
const ARRAY_FIELDS = ["qualifications", "awards"] as const;

function accepts(record: unknown): boolean {
  return ArtistProfileSchema.safeParse(record).success;
}

/** The `path` of every issue the schema reports for `record` (empty when valid). */
function issuePaths(record: unknown): PropertyKey[][] {
  const result = ArtistProfileSchema.safeParse(record);
  return result.success ? [] : result.error.issues.map((issue) => issue.path);
}

function withoutField(field: (typeof ALL_FIELDS)[number]): Record<string, unknown> {
  const record: Record<string, unknown> = { ...FULL_PROFILE };
  delete record[field];
  return record;
}

describe("ArtistProfileSchema: whole records", () => {
  it("accepts a record with every field absent", () => {
    const result = ArtistProfileSchema.safeParse({});
    expect(result.success).toBe(true);
    expect(result.data).toEqual({});
  });

  it("accepts a fully populated record and returns it unchanged", () => {
    const result = ArtistProfileSchema.safeParse(FULL_PROFILE);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(FULL_PROFILE);
  });

  it.each(ALL_FIELDS)("accepts the record with only %s absent, and keeps it absent", (field) => {
    const result = ArtistProfileSchema.safeParse(withoutField(field));
    expect(result.success).toBe(true);
    expect(result.data).not.toHaveProperty(field);
  });

  it.each(ALL_FIELDS)("accepts an explicitly undefined %s", (field) => {
    const result = ArtistProfileSchema.safeParse({ ...FULL_PROFILE, [field]: undefined });
    expect(result.success).toBe(true);
    expect(result.data?.[field]).toBeUndefined();
  });

  it.each(ALL_FIELDS)("rejects null for %s", (field) => {
    expect(issuePaths({ [field]: null })).toEqual([[field]]);
  });
});

describe("ArtistProfileSchema: optional string fields", () => {
  it.each(STRING_FIELDS)("rejects an empty or whitespace-only %s", (field) => {
    for (const value of ["", "   ", "\n\t "]) {
      expect(accepts({ [field]: value })).toBe(false);
      expect(issuePaths({ [field]: value })).toEqual([[field]]);
    }
  });

  it.each(STRING_FIELDS)("trims a padded %s", (field) => {
    expect(ArtistProfileSchema.parse({ [field]: "  Fixture text \n" })[field]).toBe("Fixture text");
  });

  it.each(STRING_FIELDS)("rejects a non-string %s", (field) => {
    expect(accepts({ [field]: 42 })).toBe(false);
  });
});

describe("ArtistProfileSchema: qualifications and awards", () => {
  it.each(ARRAY_FIELDS)("rejects an empty %s array at the field path", (field) => {
    expect(issuePaths({ [field]: [] })).toEqual([[field]]);
  });

  it.each(ARRAY_FIELDS)("accepts a one-item %s array of a non-blank string", (field) => {
    expect(accepts({ [field]: ["Fixture entry"] })).toBe(true);
  });

  it.each(ARRAY_FIELDS)("rejects a %s array containing a blank element at the element path", (field) => {
    expect(issuePaths({ [field]: [""] })).toEqual([[field, 0]]);
    expect(issuePaths({ [field]: ["   "] })).toEqual([[field, 0]]);
  });

  it.each(ARRAY_FIELDS)("rejects a %s array mixing valid and blank elements at the blank element's path", (field) => {
    expect(issuePaths({ [field]: ["Valid", ""] })).toEqual([[field, 1]]);
    expect(issuePaths({ [field]: ["Valid", " \t", "Also valid"] })).toEqual([[field, 1]]);
  });

  it.each(ARRAY_FIELDS)("rejects a %s array with a non-string element", (field) => {
    expect(issuePaths({ [field]: ["Valid", 7] })).toEqual([[field, 1]]);
  });

  it.each(ARRAY_FIELDS)("rejects a non-array %s value", (field) => {
    for (const value of ["Fixture entry", 1, {}]) {
      expect(issuePaths({ [field]: value })).toEqual([[field]]);
    }
  });

  it.each(ARRAY_FIELDS)("accepts several %s entries, trimmed, in their original order", (field) => {
    const result = ArtistProfileSchema.parse({ [field]: ["  Third ", "First", "\tSecond\n"] });
    expect(result[field]).toEqual(["Third", "First", "Second"]);
  });
});

describe("ArtistProfileSchema: yearsOfExperience", () => {
  it("accepts one year", () => {
    expect(accepts({ yearsOfExperience: 1 })).toBe(true);
  });

  it.each([
    ["zero", 0],
    ["negative", -1],
    ["fractional", 2.5],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["a numeric string", "5"],
  ])("rejects a %s value", (_label, yearsOfExperience) => {
    expect(issuePaths({ yearsOfExperience })).toEqual([["yearsOfExperience"]]);
  });
});

describe("ArtistProfileSchema: photo", () => {
  it("accepts a valid content image", () => {
    const result = ArtistProfileSchema.safeParse({ photo: PHOTO });
    expect(result.success).toBe(true);
    expect(result.data?.photo).toEqual(PHOTO);
  });

  it("keeps an absent photo absent", () => {
    expect(ArtistProfileSchema.parse({ name: "Fixture Name" })).not.toHaveProperty("photo");
  });

  it("rejects a decorative image", () => {
    const { src, width, height } = PHOTO;
    expect(accepts({ photo: { kind: "decorative", src, width, height } })).toBe(false);
  });

  it.each(["", "   "])("rejects an image with blank alt %j", (alt) => {
    expect(issuePaths({ photo: { ...PHOTO, alt } })).toEqual([["photo", "alt"]]);
  });

  it("rejects an image without alt", () => {
    const { kind, src, width, height } = PHOTO;
    expect(issuePaths({ photo: { kind, src, width, height } })).toEqual([["photo", "alt"]]);
  });
});

/*
 * Property 1 arbitraries (task 6.6). They build schema-valid input directly,
 * without filtering, so the first parse must succeed for every generated
 * value; if it ever throws, the generator is wrong and the property fails.
 */

/** Whitespace that `String.prototype.trim` removes; pads strings so trimming is exercised. */
const padding = fc.constantFrom("", " ", "  ", "\t", "\n", "\u00a0", "\u2003 ");

/** A non-whitespace character, so any string containing it is non-blank after trimming. */
const anchor = fc.constantFrom("a", "Z", "7", "é", "✦", "日", "😀");

/** Any string that is non-blank after trimming, possibly padded. */
const nonBlankText = fc
  .tuple(padding, fc.string(), anchor, fc.string(), padding)
  .map(([before, head, middle, tail, after]) => before + head + middle + tail + after);

/*
 * Known exception: the existing schemas accept -0 for image width and height
 * (`z.number()`), but `JSON.stringify` writes -0 as `0`, and Vitest's `toEqual`
 * treats 0 and -0 as different. -0 is therefore excluded from this generator,
 * so this property does not cover -0. The schemas are unchanged; the gap is
 * left for a future design decision.
 */
const finiteDimension = fc
  .double({ noNaN: true, noDefaultInfinity: true })
  .map((value) => (Object.is(value, -0) ? 0 : value)); // excludes -0 (known exception above)

/** An optional field's value: either a valid value or an explicit `undefined`. */
function orUndefined<T>(arbitrary: Arbitrary<T>): Arbitrary<T | undefined> {
  return fc.option(arbitrary, { nil: undefined });
}

const recordImageInput = fc.record({
  kind: fc.constant("content" as const),
  src: fc.string(),
  width: finiteDimension,
  height: finiteDimension,
  alt: nonBlankText,
});

/** One to five non-blank, possibly padded entries (an empty array is never valid). */
const nonBlankEntries = fc.array(nonBlankText, { minLength: 1, maxLength: 5 });

/** Valid ArtistProfile input. Every field is absent, explicitly undefined or populated, so `{}` occurs. */
const artistProfileInput = fc.record(
  {
    name: orUndefined(nonBlankText),
    biography: orUndefined(nonBlankText),
    qualifications: orUndefined(nonBlankEntries),
    awards: orUndefined(nonBlankEntries),
    yearsOfExperience: orUndefined(fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER })),
    philosophy: orUndefined(nonBlankText),
    studioExperience: orUndefined(nonBlankText),
    photo: orUndefined(recordImageInput),
  },
  { requiredKeys: [] },
);

describe("Property 1: Schema round-trip (ArtistProfileSchema)", () => {
  // Feature: nail-up-public-pages, Property 1: Schema round-trip
  it("parsing, serialising the parsed result to JSON and parsing again yields a value deeply equal to the first parse", () => {
    fc.assert(
      fc.property(artistProfileInput, (input) => {
        const first = ArtistProfileSchema.parse(input); // generated input is valid; a throw fails the property
        const second = ArtistProfileSchema.parse(JSON.parse(JSON.stringify(first)));
        expect(second).toEqual(first); // compares the two parsed results, never the raw input
      }),
      { numRuns: 100 },
    );
  });
});

/*
 * Property 2 (task 6.7). The reference predicate below is written from the
 * specification (design: Data Models, ArtistProfile; Requirements 2.13 and
 * 2.14) in plain TypeScript. It never calls Zod or the schema, so it is
 * independent of the code under test.
 */

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A string that is non-empty after `String.prototype.trim`. */
function isNonBlank(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value);
}

/** Content image: kind "content", any string src, finite width and height, non-blank alt. */
function isRecordImage(value: unknown): boolean {
  return (
    isPlainRecord(value) &&
    value.kind === "content" &&
    typeof value.src === "string" &&
    isFiniteNumber(value.width) &&
    isFiniteNumber(value.height) &&
    isNonBlank(value.alt)
  );
}

/** At least one entry, and every index holds a non-blank string (an index loop, so holes are not skipped). */
function isNonEmptyNonBlankList(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0) return false;
  for (let index = 0; index < value.length; index += 1) {
    if (!isNonBlank(value[index])) return false;
  }
  return true;
}

/** Absent or `undefined` is accepted for every field; `null` never is. */
function optionalField(value: unknown, rule: (present: unknown) => boolean): boolean {
  return value === undefined || rule(value);
}

/** The reference rule for an ArtistProfile. Every field is optional, so `{}` is accepted. */
function referenceAcceptsArtistProfile(candidate: unknown): boolean {
  if (!isPlainRecord(candidate)) return false;
  return (
    optionalField(candidate.name, isNonBlank) &&
    optionalField(candidate.biography, isNonBlank) &&
    optionalField(candidate.qualifications, isNonEmptyNonBlankList) &&
    optionalField(candidate.awards, isNonEmptyNonBlankList) &&
    optionalField(
      candidate.yearsOfExperience,
      (years) => typeof years === "number" && Number.isSafeInteger(years) && years > 0,
    ) &&
    optionalField(candidate.philosophy, isNonBlank) &&
    optionalField(candidate.studioExperience, isNonBlank) &&
    optionalField(candidate.photo, isRecordImage)
  );
}

/*
 * Property 2 candidates. Each field takes a valid value (weight 9) or a
 * disruption (weight 1). A disruption may be `null`, a wrong type or a
 * right-typed invalid value; absence and `undefined` are valid here because
 * every field is optional. `ABSENT` marks a key to omit. No unknown keys,
 * Date, Map or class instances are generated.
 */

const ABSENT = Symbol("absent");

function validOrDisrupted(valid: Arbitrary<unknown>, disruption: Arbitrary<unknown>): Arbitrary<unknown> {
  return fc.oneof({ arbitrary: valid, weight: 9 }, { arbitrary: disruption, weight: 1 });
}

/** Copies the generated fields into a plain object, omitting every key whose value is `ABSENT`. */
function withoutAbsentKeys(fields: Record<string, unknown>): Record<string, unknown> {
  const record: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value !== ABSENT) record[key] = value;
  }
  return record;
}

/** A valid optional value: absent, explicitly undefined or a valid populated value. */
function absentUndefinedOr(valid: Arbitrary<unknown>): Arbitrary<unknown> {
  return fc.oneof(valid, fc.constantFrom<unknown>(ABSENT, undefined));
}

const wrongTypes = fc.constantFrom<unknown>(null, 42, "text", true, [], {});
const blankOrWrongString = fc.constantFrom<unknown>("", "   ", "\t\n", "\u00a0", null, 42, true, ["text"]);
const invalidFiniteNumber = fc.constantFrom<unknown>(Number.NaN, Infinity, -Infinity, "10", ABSENT, undefined, null);

/** Valid image dimensions: any finite number, including -0, zero, negatives, fractions and unsafe integers. */
const anyValidDimension = fc.oneof(finiteDimension, fc.constantFrom(-0, 0, -5, 1.5, 2 ** 60, -Number.MAX_VALUE));

const validImageCandidate = fc.record({
  kind: fc.constant("content"),
  src: fc.oneof(fc.string(), fc.constantFrom("", "   ")),
  width: anyValidDimension,
  height: anyValidDimension,
  alt: nonBlankText,
});

/** An image whose fields are each valid or disrupted, so invalid branches and invalid fields both occur. */
const disruptedImageCandidate = fc
  .record({
    kind: validOrDisrupted(fc.constant("content"), fc.constantFrom<unknown>("decorative", "Content", "", ABSENT, null)),
    src: validOrDisrupted(fc.string(), fc.constantFrom<unknown>(1, ABSENT, undefined, null)),
    width: validOrDisrupted(anyValidDimension, invalidFiniteNumber),
    height: validOrDisrupted(anyValidDimension, invalidFiniteNumber),
    alt: validOrDisrupted(nonBlankText, fc.constantFrom<unknown>("", "   ", ABSENT, undefined, null, 42)),
  })
  .map(withoutAbsentKeys);

const stringField = validOrDisrupted(absentUndefinedOr(nonBlankText), blankOrWrongString);

/** Invalid lists: empty, wrong types, or one to four entries where at least one may be blank or non-string. */
const invalidList = fc.oneof(
  fc.constantFrom<unknown>([], null, "Entry", 1, {}),
  fc.array(fc.oneof(nonBlankText, fc.constantFrom<unknown>("", "   ", "\t", 7, null)), { minLength: 1, maxLength: 4 }),
);

const artistProfileCandidate = fc
  .record({
    name: stringField,
    biography: stringField,
    qualifications: validOrDisrupted(absentUndefinedOr(nonBlankEntries), invalidList),
    awards: validOrDisrupted(absentUndefinedOr(nonBlankEntries), invalidList),
    yearsOfExperience: validOrDisrupted(
      absentUndefinedOr(fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER })),
      fc.constantFrom<unknown>(0, -0, -1, 2.5, Number.NaN, Infinity, -Infinity, 2 ** 53, "5", null),
    ),
    philosophy: stringField,
    studioExperience: stringField,
    photo: validOrDisrupted(
      absentUndefinedOr(validImageCandidate),
      fc.oneof(disruptedImageCandidate, wrongTypes, fc.constant({ kind: "decorative", src: "/x.svg", width: 1, height: 1 })),
    ),
  })
  .map(withoutAbsentKeys);

describe("Property 2: Schema acceptance matches the reference predicate (ArtistProfileSchema)", () => {
  // Feature: nail-up-public-pages, Property 2: Schema acceptance matches the reference predicate
  it("ArtistProfileSchema accepts a candidate exactly when the independent reference predicate does", () => {
    fc.assert(
      fc.property(artistProfileCandidate, (candidate) => {
        expect(ArtistProfileSchema.safeParse(candidate).success).toBe(referenceAcceptsArtistProfile(candidate));
      }),
      { numRuns: 100 },
    );
  });
});
