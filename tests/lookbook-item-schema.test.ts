import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it } from "vitest";
import { LOOKBOOK_CATEGORIES, LOOKBOOK_CATEGORY_LABELS } from "@/lib/content/lookbook-categories";
import { LookbookCategory, LookbookItemSchema } from "@/lib/validation/lookbook-item";

/*
 * Example tests for the LookbookItem Content_Schema (task 6.3; Requirements
 * 2.1, 4.3 and 13.1). Property 1 and Property 2 are added to this file by
 * tasks 6.6 and 6.7.
 */

/** A fully valid LookbookItem record. Each test copies it and changes one field. */
const VALID_ITEM = {
  id: "chrome-01",
  image: {
    kind: "content",
    src: "/images/lookbook/chrome-01.jpg",
    width: 800,
    height: 1000,
    alt: "Concept artwork: chrome nail set",
  },
  alt: "Concept artwork: chrome nail set",
  category: "chrome",
  caption: "Chrome finish",
  authenticity: "demonstration",
  published: true,
} as const;

/** The valid record with the given fields replaced. */
function withFields(fields: Record<string, unknown>): Record<string, unknown> {
  return { ...VALID_ITEM, ...fields };
}

/** The valid record with the given field removed. */
function withoutField(field: keyof typeof VALID_ITEM): Record<string, unknown> {
  const record: Record<string, unknown> = { ...VALID_ITEM };
  delete record[field];
  return record;
}

function accepts(record: unknown): boolean {
  return LookbookItemSchema.safeParse(record).success;
}

describe("LookbookCategory", () => {
  it("has exactly the LOOKBOOK_CATEGORIES values in the same order", () => {
    expect(LookbookCategory.options).toEqual([...LOOKBOOK_CATEGORIES]);
    expect(LookbookCategory.options).toEqual([
      "french",
      "chrome",
      "aura",
      "minimal",
      "bridal",
      "bold",
      "3d-art",
      "custom",
      "seasonal",
    ]);
  });

  it.each([...LOOKBOOK_CATEGORIES])("accepts an item in category %s", (category) => {
    expect(accepts(withFields({ category }))).toBe(true);
  });

  it.each(Object.values(LOOKBOOK_CATEGORY_LABELS))("rejects the display label %j as a category value", (label) => {
    expect(accepts(withFields({ category: label }))).toBe(false);
  });

  it.each(["3d_art", "glitter", "Chrome", ""])("rejects the unknown or empty category %j", (category) => {
    expect(accepts(withFields({ category }))).toBe(false);
  });

  it("rejects a missing category", () => {
    expect(accepts(withoutField("category"))).toBe(false);
  });
});

describe("LookbookItemSchema: valid records", () => {
  it("accepts a complete valid record and returns it unchanged", () => {
    const result = LookbookItemSchema.safeParse(VALID_ITEM);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(VALID_ITEM);
  });

  it("accepts authenticity \"confirmed\"", () => {
    expect(accepts(withFields({ authenticity: "confirmed" }))).toBe(true);
  });

  it("accepts published false", () => {
    expect(accepts(withFields({ published: false }))).toBe(true);
  });

  it("accepts an item whose alt differs from image.alt (no equality rule)", () => {
    const result = LookbookItemSchema.safeParse(
      withFields({ alt: "Item alt text", image: { ...VALID_ITEM.image, alt: "Image alt text" } }),
    );
    expect(result.success).toBe(true);
    expect(result.data?.alt).toBe("Item alt text");
    expect(result.data?.image.alt).toBe("Image alt text");
  });
});

describe("LookbookItemSchema: id and alt", () => {
  it.each(["id", "alt"] as const)("rejects a missing %s", (field) => {
    expect(accepts(withoutField(field))).toBe(false);
  });

  it.each(["id", "alt"])("rejects an empty or whitespace-only %s", (field) => {
    expect(accepts(withFields({ [field]: "" }))).toBe(false);
    expect(accepts(withFields({ [field]: "   " }))).toBe(false);
    expect(accepts(withFields({ [field]: "\n\t " }))).toBe(false);
  });

  it("trims padded id and alt values", () => {
    const result = LookbookItemSchema.parse(withFields({ id: "  chrome-01  ", alt: "\n Chrome set \t" }));
    expect(result.id).toBe("chrome-01");
    expect(result.alt).toBe("Chrome set");
  });
});

describe("LookbookItemSchema: image", () => {
  it("rejects a missing image", () => {
    expect(accepts(withoutField("image"))).toBe(false);
  });

  it("rejects a decorative image", () => {
    const { src, width, height } = VALID_ITEM.image;
    expect(accepts(withFields({ image: { kind: "decorative", src, width, height } }))).toBe(false);
  });

  it.each(["", "   "])("rejects an image with blank alt %j", (alt) => {
    expect(accepts(withFields({ image: { ...VALID_ITEM.image, alt } }))).toBe(false);
  });

  it("rejects an image without alt", () => {
    const { kind, src, width, height } = VALID_ITEM.image;
    expect(accepts(withFields({ image: { kind, src, width, height } }))).toBe(false);
  });
});

describe("LookbookItemSchema: caption", () => {
  it("keeps an absent caption absent", () => {
    const result = LookbookItemSchema.safeParse(withoutField("caption"));
    expect(result.success).toBe(true);
    expect(result.data).not.toHaveProperty("caption");
  });

  it("trims a padded caption", () => {
    expect(LookbookItemSchema.parse(withFields({ caption: "  Chrome finish \n" })).caption).toBe("Chrome finish");
  });

  // Documented design behaviour: a blank caption is accepted and parses to "".
  // Rendering tasks must treat "" as no visible caption.
  it.each(["", "   ", "\n\t "])("accepts the blank caption %j and parses it to an empty string", (caption) => {
    const result = LookbookItemSchema.safeParse(withFields({ caption }));
    expect(result.success).toBe(true);
    expect(result.data?.caption).toBe("");
  });

  it.each([42, null, true, ["Chrome"]])("rejects the non-string caption %j", (caption) => {
    expect(accepts(withFields({ caption }))).toBe(false);
  });
});

describe("LookbookItemSchema: authenticity and published", () => {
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

/** Captions: ordinary text, padded text, blank text (parses to "") or any string. */
const captionValue = fc.oneof(nonBlankText, padding, fc.string());

/** Valid LookbookItem input. `caption` is absent, explicitly undefined or populated. */
const lookbookItemInput = fc.record(
  {
    id: nonBlankText,
    image: recordImageInput,
    alt: nonBlankText,
    category: fc.constantFrom(...LOOKBOOK_CATEGORIES),
    caption: orUndefined(captionValue),
    authenticity: fc.constantFrom("demonstration" as const, "confirmed" as const),
    published: fc.boolean(),
  },
  { requiredKeys: ["id", "image", "alt", "category", "authenticity", "published"] },
);

describe("Property 1: Schema round-trip (LookbookItemSchema)", () => {
  // Feature: nail-up-public-pages, Property 1: Schema round-trip
  it("parsing, serialising the parsed result to JSON and parsing again yields a value deeply equal to the first parse", () => {
    fc.assert(
      fc.property(lookbookItemInput, (input) => {
        const first = LookbookItemSchema.parse(input); // generated input is valid; a throw fails the property
        const second = LookbookItemSchema.parse(JSON.parse(JSON.stringify(first)));
        expect(second).toEqual(first); // compares the two parsed results, never the raw input
      }),
      { numRuns: 100 },
    );
  });
});

/*
 * Property 2 (task 6.7). The reference predicate below is written from the
 * specification (design: Data Models, LookbookItem; Requirements 2.1 and 4.3)
 * in plain TypeScript. It never calls Zod or the schema, and its enum lists
 * are literals, so it is independent of the code under test.
 */

const REFERENCE_LOOKBOOK_CATEGORIES: readonly unknown[] = [
  "french",
  "chrome",
  "aura",
  "minimal",
  "bridal",
  "bold",
  "3d-art",
  "custom",
  "seasonal",
];
const REFERENCE_LOOKBOOK_AUTHENTICITY: readonly unknown[] = ["demonstration", "confirmed"];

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

/** The reference rule for a LookbookItem. `caption` is absent, `undefined` or any string (blank allowed). */
function referenceAcceptsLookbookItem(candidate: unknown): boolean {
  if (!isPlainRecord(candidate)) return false;
  return (
    isNonBlank(candidate.id) &&
    isRecordImage(candidate.image) &&
    isNonBlank(candidate.alt) &&
    REFERENCE_LOOKBOOK_CATEGORIES.includes(candidate.category) &&
    (candidate.caption === undefined || typeof candidate.caption === "string") &&
    REFERENCE_LOOKBOOK_AUTHENTICITY.includes(candidate.authenticity) &&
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

const lookbookItemCandidate = fc
  .record({
    id: validOrDisrupted(nonBlankText, blankOrWrongString),
    image: imageField,
    alt: validOrDisrupted(nonBlankText, blankOrWrongString),
    category: validOrDisrupted(
      fc.constantFrom(...LOOKBOOK_CATEGORIES),
      fc.constantFrom<unknown>(...Object.values(LOOKBOOK_CATEGORY_LABELS), "3d_art", "glitter", "", 1, ABSENT, null),
    ),
    caption: validOrDisrupted(
      fc.oneof(captionValue, fc.constantFrom<unknown>(ABSENT, undefined)),
      fc.constantFrom<unknown>(42, null, true, ["caption"], {}),
    ),
    authenticity: validOrDisrupted(
      fc.constantFrom("demonstration", "confirmed"),
      fc.constantFrom<unknown>("genuine", "Demonstration", "", ABSENT, null, 1),
    ),
    published: validOrDisrupted(fc.boolean(), fc.constantFrom<unknown>("true", 1, 0, null, ABSENT, undefined)),
  })
  .map(withoutAbsentKeys);

describe("Property 2: Schema acceptance matches the reference predicate (LookbookItemSchema)", () => {
  // Feature: nail-up-public-pages, Property 2: Schema acceptance matches the reference predicate
  it("LookbookItemSchema accepts a candidate exactly when the independent reference predicate does", () => {
    fc.assert(
      fc.property(lookbookItemCandidate, (candidate) => {
        expect(LookbookItemSchema.safeParse(candidate).success).toBe(referenceAcceptsLookbookItem(candidate));
      }),
      { numRuns: 100 },
    );
  });
});
