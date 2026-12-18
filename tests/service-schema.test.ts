import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it } from "vitest";
import { businessConfig } from "@/lib/config/business";
import { ServiceCategory, ServiceSchema } from "@/lib/validation/service";

/*
 * Example tests for the Service Content_Schema (task 6.2; Requirements 2.1,
 * 3.9 and 13.1). Property 1 and Property 2 are added to this file by tasks
 * 6.6 and 6.7.
 */

/** A fully valid Service record. Each test copies it and changes one field. */
const VALID_SERVICE = {
  id: "classic-extensions",
  title: "Classic Nail Extensions",
  description: "A demonstration description.",
  image: {
    kind: "content",
    src: "/images/services/svc-extensions.jpg",
    width: 1000,
    height: 1250,
    alt: "Demonstration nail extensions",
  },
  category: "nail-extensions",
  priceCents: 12500,
  durationMinutes: 90,
  bookingHref: "/book",
  authenticity: "demonstration",
  published: true,
} as const;

/** The valid record with the given fields replaced. */
function withFields(fields: Record<string, unknown>): Record<string, unknown> {
  return { ...VALID_SERVICE, ...fields };
}

/** The valid record with the given field removed. */
function withoutField(field: keyof typeof VALID_SERVICE): Record<string, unknown> {
  const record: Record<string, unknown> = { ...VALID_SERVICE };
  delete record[field];
  return record;
}

function accepts(record: unknown): boolean {
  return ServiceSchema.safeParse(record).success;
}

describe("ServiceCategory", () => {
  it("has exactly the five categories in the fixed display order", () => {
    expect(ServiceCategory.options).toEqual([
      "nail-extensions",
      "signature-sets",
      "custom-nail-art",
      "maintenance-and-refills",
      "removal-and-repairs",
    ]);
  });

  it.each([
    "nail-extensions",
    "signature-sets",
    "custom-nail-art",
    "maintenance-and-refills",
    "removal-and-repairs",
  ])("accepts a Service in category %s", (category) => {
    expect(accepts(withFields({ category }))).toBe(true);
  });

  it.each(["nail-art", "Nail Extensions", "", "removal"])("rejects the unknown category %j", (category) => {
    expect(accepts(withFields({ category }))).toBe(false);
  });
});

describe("ServiceSchema: valid records", () => {
  it("accepts a complete valid record and returns it unchanged", () => {
    const result = ServiceSchema.safeParse(VALID_SERVICE);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(VALID_SERVICE);
  });

  it("accepts a record with no price and no duration", () => {
    const record = withoutField("priceCents");
    delete record.durationMinutes;
    const result = ServiceSchema.safeParse(record);
    expect(result.success).toBe(true);
    expect(result.data).not.toHaveProperty("priceCents");
    expect(result.data).not.toHaveProperty("durationMinutes");
  });

  it("accepts authenticity \"confirmed\"", () => {
    expect(accepts(withFields({ authenticity: "confirmed" }))).toBe(true);
  });

  it("accepts published false", () => {
    expect(accepts(withFields({ published: false }))).toBe(true);
  });

  it("trims padded required strings", () => {
    const result = ServiceSchema.parse(
      withFields({ id: "  classic-extensions  ", title: "  Classic  ", description: "\n Text \t" }),
    );
    expect(result.id).toBe("classic-extensions");
    expect(result.title).toBe("Classic");
    expect(result.description).toBe("Text");
  });
});

describe("ServiceSchema: required strings", () => {
  it.each(["id", "title", "description"] as const)("rejects a missing %s", (field) => {
    expect(accepts(withoutField(field))).toBe(false);
  });

  it.each(["id", "title", "description"])("rejects an empty or whitespace-only %s", (field) => {
    expect(accepts(withFields({ [field]: "" }))).toBe(false);
    expect(accepts(withFields({ [field]: "   " }))).toBe(false);
    expect(accepts(withFields({ [field]: "\n\t " }))).toBe(false);
  });

  it("rejects a blank title", () => {
    expect(accepts(withFields({ title: "" }))).toBe(false);
  });
});

describe("ServiceSchema: priceCents", () => {
  it("accepts zero cents", () => {
    expect(accepts(withFields({ priceCents: 0 }))).toBe(true);
  });

  it.each([
    ["negative", -1],
    ["fractional", 12.5],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["-Infinity", Number.NEGATIVE_INFINITY],
    ["a numeric string", "12500"],
  ])("rejects a %s price", (_label, priceCents) => {
    expect(accepts(withFields({ priceCents }))).toBe(false);
  });
});

describe("ServiceSchema: durationMinutes", () => {
  it("accepts one minute", () => {
    expect(accepts(withFields({ durationMinutes: 1 }))).toBe(true);
  });

  it.each([
    ["zero", 0],
    ["negative", -30],
    ["fractional", 30.5],
    ["a numeric string", "60"],
  ])("rejects a %s duration", (_label, durationMinutes) => {
    expect(accepts(withFields({ durationMinutes }))).toBe(false);
  });
});

describe("ServiceSchema: image", () => {
  it("rejects a missing image", () => {
    expect(accepts(withoutField("image"))).toBe(false);
  });

  it("rejects a decorative image", () => {
    const { src, width, height } = VALID_SERVICE.image;
    expect(accepts(withFields({ image: { kind: "decorative", src, width, height } }))).toBe(false);
  });

  it.each(["", "   "])("rejects an image with blank alt %j", (alt) => {
    expect(accepts(withFields({ image: { ...VALID_SERVICE.image, alt } }))).toBe(false);
  });

  it("rejects an image without alt", () => {
    const { kind, src, width, height } = VALID_SERVICE.image;
    expect(accepts(withFields({ image: { kind, src, width, height } }))).toBe(false);
  });
});

describe("ServiceSchema: authenticity, published and bookingHref", () => {
  it.each(["genuine", "Demonstration", ""])("rejects the authenticity value %j", (authenticity) => {
    expect(accepts(withFields({ authenticity }))).toBe(false);
  });

  it("rejects a missing authenticity", () => {
    expect(accepts(withoutField("authenticity"))).toBe(false);
  });

  it.each(["true", 1, null])("rejects the non-boolean published value %j", (published) => {
    expect(accepts(withFields({ published }))).toBe(false);
  });

  it("rejects a missing published flag", () => {
    expect(accepts(withoutField("published"))).toBe(false);
  });

  it.each(["/book/", "/contact", "book", "https://example.com/book", ""])(
    "rejects the bookingHref %j",
    (bookingHref) => {
      expect(accepts(withFields({ bookingHref }))).toBe(false);
    },
  );

  it("matches Business_Config's booking route, so the literal cannot drift", () => {
    expect(businessConfig.facts.bookingRoute).toBe("/book");
    expect(accepts(withFields({ bookingHref: businessConfig.facts.bookingRoute }))).toBe(true);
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
 * (`z.number()`) and for `priceCents` (`.nonnegative()`), but `JSON.stringify`
 * writes -0 as `0`, and Vitest's `toEqual` treats 0 and -0 as different. -0 is
 * therefore excluded from these generators, so this property does not cover
 * -0. The schemas are unchanged; the gap is left for a future design decision.
 */
const finiteDimension = fc
  .double({ noNaN: true, noDefaultInfinity: true })
  .map((value) => (Object.is(value, -0) ? 0 : value)); // excludes -0 (known exception above)
const priceCentsValue = fc.maxSafeNat(); // integers 0..2^53-1; never -0 (known exception above)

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

/** Valid Service input. Optional fields are absent, explicitly undefined or populated. */
const serviceInput = fc.record(
  {
    id: nonBlankText,
    title: nonBlankText,
    description: nonBlankText,
    image: recordImageInput,
    category: fc.constantFrom(...ServiceCategory.options),
    priceCents: orUndefined(priceCentsValue),
    durationMinutes: orUndefined(fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER })),
    bookingHref: fc.constant("/book" as const),
    authenticity: fc.constantFrom("demonstration" as const, "confirmed" as const),
    published: fc.boolean(),
  },
  {
    requiredKeys: ["id", "title", "description", "image", "category", "bookingHref", "authenticity", "published"],
  },
);

describe("Property 1: Schema round-trip (ServiceSchema)", () => {
  // Feature: nail-up-public-pages, Property 1: Schema round-trip
  it("parsing, serialising the parsed result to JSON and parsing again yields a value deeply equal to the first parse", () => {
    fc.assert(
      fc.property(serviceInput, (input) => {
        const first = ServiceSchema.parse(input); // generated input is valid; a throw fails the property
        const second = ServiceSchema.parse(JSON.parse(JSON.stringify(first)));
        expect(second).toEqual(first); // compares the two parsed results, never the raw input
      }),
      { numRuns: 100 },
    );
  });
});

/*
 * Property 2 (task 6.7). The reference predicate below is written from the
 * specification (design: Data Models, Service; Requirements 2.1 and 3.9) in
 * plain TypeScript. It never calls Zod or the schema, and its enum lists are
 * literals, so it is independent of the code under test.
 */

const REFERENCE_SERVICE_CATEGORIES: readonly unknown[] = [
  "nail-extensions",
  "signature-sets",
  "custom-nail-art",
  "maintenance-and-refills",
  "removal-and-repairs",
];
const REFERENCE_SERVICE_AUTHENTICITY: readonly unknown[] = ["demonstration", "confirmed"];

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

/** The reference rule for a Service record. Optional fields accept absence or `undefined`, never `null`. */
function referenceAcceptsService(candidate: unknown): boolean {
  if (!isPlainRecord(candidate)) return false;
  const { priceCents, durationMinutes } = candidate;
  return (
    isNonBlank(candidate.id) &&
    isNonBlank(candidate.title) &&
    isNonBlank(candidate.description) &&
    isRecordImage(candidate.image) &&
    REFERENCE_SERVICE_CATEGORIES.includes(candidate.category) &&
    (priceCents === undefined ||
      (typeof priceCents === "number" && Number.isSafeInteger(priceCents) && priceCents >= 0)) &&
    (durationMinutes === undefined ||
      (typeof durationMinutes === "number" && Number.isSafeInteger(durationMinutes) && durationMinutes > 0)) &&
    candidate.bookingHref === "/book" &&
    REFERENCE_SERVICE_AUTHENTICITY.includes(candidate.authenticity) &&
    typeof candidate.published === "boolean"
  );
}

/*
 * Property 2 candidates. Each field takes a valid value (weight 9) or a
 * disruption (weight 1). A disruption may be absence, `undefined`, `null`, a
 * wrong type or a right-typed invalid value. `ABSENT` marks a key to omit.
 * No unknown keys, Date, Map or class instances are generated.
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

const wrongTypes = fc.constantFrom<unknown>(ABSENT, undefined, null, 42, "text", true, [], {});
const blankOrWrongString = fc.constantFrom<unknown>("", "   ", "\t\n", "\u00a0", ABSENT, undefined, null, 42, true, ["text"]);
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
    alt: validOrDisrupted(nonBlankText, blankOrWrongString),
  })
  .map(withoutAbsentKeys);

const imageField = validOrDisrupted(
  validImageCandidate,
  fc.oneof(disruptedImageCandidate, wrongTypes, fc.constant({ kind: "decorative", src: "/x.svg", width: 1, height: 1 })),
);

const serviceCandidate = fc
  .record({
    id: validOrDisrupted(nonBlankText, blankOrWrongString),
    title: validOrDisrupted(nonBlankText, blankOrWrongString),
    description: validOrDisrupted(nonBlankText, blankOrWrongString),
    image: imageField,
    category: validOrDisrupted(
      fc.constantFrom(...ServiceCategory.options),
      fc.constantFrom<unknown>("nail-art", "Nail Extensions", "", 1, ABSENT, null),
    ),
    priceCents: validOrDisrupted(
      fc.oneof(priceCentsValue, fc.constantFrom<unknown>(-0, ABSENT, undefined)),
      fc.constantFrom<unknown>(-1, 12.5, -0.5, Number.NaN, Infinity, -Infinity, 2 ** 53, 1e21, "100", null),
    ),
    durationMinutes: validOrDisrupted(
      fc.oneof(fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER }), fc.constantFrom<unknown>(ABSENT, undefined)),
      fc.constantFrom<unknown>(0, -0, -30, 30.5, Number.NaN, Infinity, -Infinity, 2 ** 53, "60", null),
    ),
    bookingHref: validOrDisrupted(
      fc.constant("/book"),
      fc.constantFrom<unknown>("/book/", "/contact", "book", "https://example.com/book", "", ABSENT, null),
    ),
    authenticity: validOrDisrupted(
      fc.constantFrom("demonstration", "confirmed"),
      fc.constantFrom<unknown>("genuine", "Demonstration", "", ABSENT, null, 1),
    ),
    published: validOrDisrupted(fc.boolean(), fc.constantFrom<unknown>("true", 1, 0, null, ABSENT, undefined)),
  })
  .map(withoutAbsentKeys);

describe("Property 2: Schema acceptance matches the reference predicate (ServiceSchema)", () => {
  // Feature: nail-up-public-pages, Property 2: Schema acceptance matches the reference predicate
  it("ServiceSchema accepts a candidate exactly when the independent reference predicate does", () => {
    fc.assert(
      fc.property(serviceCandidate, (candidate) => {
        expect(ServiceSchema.safeParse(candidate).success).toBe(referenceAcceptsService(candidate));
      }),
      { numRuns: 100 },
    );
  });
});
