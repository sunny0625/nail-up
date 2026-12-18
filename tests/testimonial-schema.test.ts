import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it } from "vitest";
import { TestimonialSchema } from "@/lib/validation/testimonial";

/*
 * Example tests for the Testimonial Content_Schema (task 6.4; Requirements
 * 2.11, 2.12, 6.8 and 13.8). The nine-case Permission_Coverage matrix is the
 * one in the design (Data Models: Testimonial). Property 1 and Property 3 are
 * added to this file by tasks 6.6 and 6.8.
 *
 * The tests never restate the cross-field rules: they call
 * `TestimonialSchema.safeParse()` and inspect the issues it actually reports.
 * Zod 4 still runs the `superRefine` after a continuable string issue (such
 * as `too_small`), so error-path checks assert that an expected issue is
 * present unless a test deliberately checks the full issue list.
 */

const PHOTO = {
  kind: "content",
  src: "/images/clients/client-01.jpg",
  width: 600,
  height: 600,
  alt: "Portrait of the client",
} as const;

/** A valid demonstration testimonial (no photo, no permission). */
const DEMO = {
  id: "demo-01",
  quote: "A demonstration quote.",
  attribution: "Demonstration Client",
  featured: true,
  published: true,
  authenticity: "demonstration",
} as const;

/** A valid genuine testimonial without a photo, with text coverage only. */
const GENUINE = {
  id: "genuine-01",
  quote: "A genuine quote.",
  attribution: "A. Client",
  featured: false,
  published: true,
  authenticity: "genuine",
  permission: { permissionRecordId: "PR-001", coversText: true, coversPhotograph: false },
} as const;

type Fields = Record<string, unknown>;

function demo(fields: Fields = {}): Fields {
  return { ...DEMO, ...fields };
}

function genuine(fields: Fields = {}): Fields {
  return { ...GENUINE, ...fields };
}

function coverage(coversText: unknown, coversPhotograph: unknown): Fields {
  return { permissionRecordId: "PR-001", coversText, coversPhotograph };
}

function without(record: Fields, field: string): Fields {
  const copy = { ...record };
  delete copy[field];
  return copy;
}

function accepts(record: unknown): boolean {
  return TestimonialSchema.safeParse(record).success;
}

/** The `path` of every issue the schema reports for `record` (empty when valid). */
function issuePaths(record: unknown): PropertyKey[][] {
  const result = TestimonialSchema.safeParse(record);
  return result.success ? [] : result.error.issues.map((issue) => issue.path);
}

/** The custom issues the schema reports for `record`, as `{ path, message }`. */
function customIssues(record: unknown): { path: PropertyKey[]; message: string }[] {
  const result = TestimonialSchema.safeParse(record);
  if (result.success) return [];
  return result.error.issues
    .filter((issue) => issue.code === "custom")
    .map((issue) => ({ path: issue.path, message: issue.message }));
}

describe("TestimonialSchema: the nine-case Permission_Coverage matrix", () => {
  it("1. demonstration, correct attribution, no photo: accepted", () => {
    expect(accepts(demo())).toBe(true);
  });

  it("2. demonstration, wrong attribution: rejected at attribution", () => {
    const record = demo({ attribution: "Jane Doe" });
    expect(accepts(record)).toBe(false);
    expect(customIssues(record)).toEqual([
      {
        path: ["attribution"],
        message: 'Testimonial demo-01: demonstration attribution must equal "Demonstration Client".',
      },
    ]);
  });

  it("3. demonstration with a photo: rejected at clientPhoto", () => {
    const record = demo({ clientPhoto: PHOTO });
    expect(accepts(record)).toBe(false);
    expect(customIssues(record)).toEqual([
      {
        path: ["clientPhoto"],
        message: "Testimonial demo-01: demonstration testimonials must not carry a client photograph.",
      },
    ]);
  });

  it("4. genuine, no photo, text coverage: accepted", () => {
    expect(accepts(genuine({ permission: coverage(true, false) }))).toBe(true);
  });

  it("5. genuine, no photo, no text coverage: rejected at permission.coversText", () => {
    const record = genuine({ permission: coverage(false, false) });
    expect(accepts(record)).toBe(false);
    expect(customIssues(record)).toEqual([
      {
        path: ["permission", "coversText"],
        message: "Testimonial genuine-01: genuine testimonials require text Permission_Coverage.",
      },
    ]);
  });

  it("6. genuine, photo, text and photo coverage: accepted", () => {
    expect(accepts(genuine({ clientPhoto: PHOTO, permission: coverage(true, true) }))).toBe(true);
  });

  it("7. genuine, photo, text-only coverage: rejected at permission.coversPhotograph", () => {
    const record = genuine({ clientPhoto: PHOTO, permission: coverage(true, false) });
    expect(accepts(record)).toBe(false);
    expect(customIssues(record)).toEqual([
      {
        path: ["permission", "coversPhotograph"],
        message:
          "Testimonial genuine-01: a genuine testimonial with a client photograph requires photograph Permission_Coverage.",
      },
    ]);
  });

  it("8. genuine, photo, photo-only coverage: rejected, text still required", () => {
    const record = genuine({ clientPhoto: PHOTO, permission: coverage(false, true) });
    expect(accepts(record)).toBe(false);
    expect(issuePaths(record)).toEqual([["permission", "coversText"]]);
  });

  it("9. genuine with no permission object: rejected by the branch shape", () => {
    const record = without(genuine(), "permission");
    const result = TestimonialSchema.safeParse(record);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => ({ code: issue.code, path: issue.path }))).toEqual([
      { code: "invalid_type", path: ["permission"] },
    ]);
  });
});

describe("TestimonialSchema: id, quote and attribution", () => {
  it.each(["id", "quote", "attribution"])("rejects a missing %s on either branch", (field) => {
    expect(accepts(without(demo(), field))).toBe(false);
    expect(accepts(without(genuine(), field))).toBe(false);
  });

  it.each(["id", "quote", "attribution"])("rejects an empty or whitespace-only %s", (field) => {
    for (const value of ["", "   ", "\n\t "]) {
      const demoRecord = demo({ [field]: value });
      const genuineRecord = genuine({ [field]: value });
      expect(accepts(demoRecord)).toBe(false);
      expect(accepts(genuineRecord)).toBe(false);
      expect(issuePaths(genuineRecord)).toContainEqual([field]);
    }
  });

  it("trims padded id, quote and attribution values", () => {
    const result = TestimonialSchema.parse(
      genuine({ id: "  genuine-01  ", quote: "\n A genuine quote. \t", attribution: "  A. Client " }),
    );
    expect(result.id).toBe("genuine-01");
    expect(result.quote).toBe("A genuine quote.");
    expect(result.attribution).toBe("A. Client");
  });
});

describe("TestimonialSchema: demonstration attribution", () => {
  it("accepts a padded Demonstration Client attribution and trims it", () => {
    const result = TestimonialSchema.safeParse(demo({ attribution: "  Demonstration Client  " }));
    expect(result.success).toBe(true);
    expect(result.data?.attribution).toBe("Demonstration Client");
  });

  it.each(["demonstration client", "Demonstration client", "DEMONSTRATION CLIENT", "Demonstration  Client"])(
    "rejects the attribution %j with a custom attribution issue",
    (attribution) => {
      const record = demo({ attribution });
      expect(accepts(record)).toBe(false);
      expect(customIssues(record).map((issue) => issue.path)).toEqual([["attribution"]]);
    },
  );

  it("reports a blank demonstration attribution as too_small and also as the wrong attribution", () => {
    const result = TestimonialSchema.safeParse(demo({ attribution: "   " }));
    expect(result.success).toBe(false);
    const issues = result.error?.issues.map((issue) => ({ code: issue.code, path: issue.path })) ?? [];
    expect(issues).toContainEqual({ code: "too_small", path: ["attribution"] });
    expect(issues).toContainEqual({ code: "custom", path: ["attribution"] });
  });

  it("reports both custom issues when a demonstration has a wrong attribution and a photo", () => {
    const paths = customIssues(demo({ attribution: "Jane Doe", clientPhoto: PHOTO })).map((issue) => issue.path);
    expect(paths).toEqual([["attribution"], ["clientPhoto"]]);
  });

  it.each(["A. Client", "Demonstration Client", "Jordan"])("accepts the genuine attribution %j", (attribution) => {
    expect(accepts(genuine({ attribution }))).toBe(true);
  });
});

describe("TestimonialSchema: authenticity", () => {
  it.each(["confirmed", "Genuine", "Demonstration", "", null, 1])(
    "rejects the authenticity value %j at the discriminator",
    (authenticity) => {
      const result = TestimonialSchema.safeParse(demo({ authenticity }));
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((issue) => ({ code: issue.code, path: issue.path }))).toEqual([
        { code: "invalid_union", path: ["authenticity"] },
      ]);
    },
  );

  it("rejects a missing authenticity at the discriminator", () => {
    expect(issuePaths(without(demo(), "authenticity"))).toEqual([["authenticity"]]);
  });
});

describe("TestimonialSchema: permission", () => {
  it.each([true, false])("accepts a genuine record without a photo when coversPhotograph is %s", (coversPhotograph) => {
    expect(accepts(genuine({ permission: coverage(true, coversPhotograph) }))).toBe(true);
  });

  it("rejects a genuine record with both coverage flags false and no photo, at coversText only", () => {
    expect(issuePaths(genuine({ permission: coverage(false, false) }))).toEqual([["permission", "coversText"]]);
  });

  it("rejects a genuine record with both coverage flags false and a photo, at both coverage paths", () => {
    expect(issuePaths(genuine({ clientPhoto: PHOTO, permission: coverage(false, false) }))).toEqual([
      ["permission", "coversText"],
      ["permission", "coversPhotograph"],
    ]);
  });

  it.each(["", "   ", "\n\t "])("rejects the blank permissionRecordId %j", (permissionRecordId) => {
    const record = genuine({ permission: { ...GENUINE.permission, permissionRecordId } });
    expect(accepts(record)).toBe(false);
    expect(issuePaths(record)).toContainEqual(["permission", "permissionRecordId"]);
  });

  it.each(["permissionRecordId", "coversText", "coversPhotograph"])("rejects a permission missing %s", (field) => {
    const record = genuine({ permission: without({ ...GENUINE.permission }, field) });
    expect(accepts(record)).toBe(false);
    expect(issuePaths(record)).toContainEqual(["permission", field]);
  });

  it.each([
    ["coversText", "true"],
    ["coversText", 1],
    ["coversPhotograph", "false"],
    ["coversPhotograph", null],
  ])("rejects the non-boolean %s value %j", (field, value) => {
    const record = genuine({ permission: { ...GENUINE.permission, [field]: value } });
    expect(accepts(record)).toBe(false);
    expect(issuePaths(record)).toContainEqual(["permission", field]);
  });

  it("rejects permission: null on a genuine record", () => {
    expect(issuePaths(genuine({ permission: null }))).toEqual([["permission"]]);
  });

  it("accepts a demonstration record with a valid optional permission object", () => {
    const permission = { permissionRecordId: "PR-002", coversText: true, coversPhotograph: true };
    const result = TestimonialSchema.safeParse(demo({ permission }));
    expect(result.success).toBe(true);
    expect(result.data?.permission).toEqual(permission);
  });
});

describe("TestimonialSchema: clientPhoto", () => {
  it("accepts a genuine photo with text and photo coverage and keeps it", () => {
    const result = TestimonialSchema.safeParse(genuine({ clientPhoto: PHOTO, permission: coverage(true, true) }));
    expect(result.success).toBe(true);
    expect(result.data?.clientPhoto).toEqual(PHOTO);
  });

  it("keeps an absent photo absent after parsing", () => {
    expect(TestimonialSchema.parse(genuine())).not.toHaveProperty("clientPhoto");
    expect(TestimonialSchema.parse(demo())).not.toHaveProperty("clientPhoto");
  });

  it("rejects a decorative photo on a fully covered genuine record", () => {
    const { src, width, height } = PHOTO;
    const record = genuine({ clientPhoto: { kind: "decorative", src, width, height }, permission: coverage(true, true) });
    expect(accepts(record)).toBe(false);
  });

  it.each(["", "   "])("rejects a photo with blank alt %j on a fully covered genuine record", (alt) => {
    const record = genuine({ clientPhoto: { ...PHOTO, alt }, permission: coverage(true, true) });
    expect(accepts(record)).toBe(false);
    expect(issuePaths(record)).toContainEqual(["clientPhoto", "alt"]);
  });

  it("rejects a photo without alt on a fully covered genuine record", () => {
    const { kind, src, width, height } = PHOTO;
    const record = genuine({ clientPhoto: { kind, src, width, height }, permission: coverage(true, true) });
    expect(accepts(record)).toBe(false);
  });
});

describe("TestimonialSchema: featured and published", () => {
  it.each(["featured", "published"])("accepts %s true and false on both branches", (field) => {
    for (const value of [true, false]) {
      expect(accepts(demo({ [field]: value }))).toBe(true);
      expect(accepts(genuine({ [field]: value }))).toBe(true);
    }
  });

  it.each(["featured", "published"])("rejects a missing %s", (field) => {
    expect(issuePaths(without(demo(), field))).toEqual([[field]]);
    expect(issuePaths(without(genuine(), field))).toEqual([[field]]);
  });

  it.each([
    ["featured", "true"],
    ["featured", 1],
    ["published", "false"],
    ["published", null],
  ])("rejects the non-boolean %s value %j", (field, value) => {
    expect(issuePaths(demo({ [field]: value }))).toEqual([[field]]);
  });
});

/*
 * Property 1 arbitraries (task 6.6). They build schema-valid input directly,
 * without filtering, so the first parse must succeed for every generated
 * value; if it ever throws, the generator is wrong and the property fails.
 * Each Testimonial arbitrary is constructed to fall inside an accepted row
 * of the design's Permission_Coverage matrix; the schema stays the only
 * judge of validity.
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

function permissionInput(coversText: Arbitrary<boolean>, coversPhotograph: Arbitrary<boolean>) {
  return fc.record({ permissionRecordId: nonBlankText, coversText, coversPhotograph });
}

/** The exact Demonstration_Attribution, possibly padded (trimmed before the equality check). */
const demonstrationAttribution = fc
  .tuple(padding, padding)
  .map(([before, after]) => `${before}Demonstration Client${after}`);

/** Matrix row 1: demonstration, correct attribution, no photo; optional permission with any flags. */
const demonstrationInput = fc.record(
  {
    id: nonBlankText,
    quote: nonBlankText,
    attribution: demonstrationAttribution,
    clientPhoto: fc.constant(undefined), // absent or explicitly undefined; never a photo
    featured: fc.boolean(),
    published: fc.boolean(),
    authenticity: fc.constant("demonstration" as const),
    permission: orUndefined(permissionInput(fc.boolean(), fc.boolean())),
  },
  { requiredKeys: ["id", "quote", "attribution", "featured", "published", "authenticity"] },
);

/** Matrix row 4: genuine, no photo, text coverage; photograph coverage either way. */
const genuineWithoutPhotoInput = fc.record(
  {
    id: nonBlankText,
    quote: nonBlankText,
    attribution: nonBlankText,
    clientPhoto: fc.constant(undefined), // absent or explicitly undefined
    featured: fc.boolean(),
    published: fc.boolean(),
    authenticity: fc.constant("genuine" as const),
    permission: permissionInput(fc.constant(true), fc.boolean()),
  },
  { requiredKeys: ["id", "quote", "attribution", "featured", "published", "authenticity", "permission"] },
);

/** Matrix row 6: genuine, photo, text and photograph coverage. */
const genuineWithPhotoInput = fc.record({
  id: nonBlankText,
  quote: nonBlankText,
  attribution: nonBlankText,
  clientPhoto: recordImageInput,
  featured: fc.boolean(),
  published: fc.boolean(),
  authenticity: fc.constant("genuine" as const),
  permission: permissionInput(fc.constant(true), fc.constant(true)),
});

const testimonialInput = fc.oneof(demonstrationInput, genuineWithoutPhotoInput, genuineWithPhotoInput);

describe("Property 1: Schema round-trip (TestimonialSchema)", () => {
  // Feature: nail-up-public-pages, Property 1: Schema round-trip
  it("parsing, serialising the parsed result to JSON and parsing again yields a value deeply equal to the first parse", () => {
    fc.assert(
      fc.property(testimonialInput, (input) => {
        const first = TestimonialSchema.parse(input); // generated input is valid; a throw fails the property
        const second = TestimonialSchema.parse(JSON.parse(JSON.stringify(first)));
        expect(second).toEqual(first); // compares the two parsed results, never the raw input
      }),
      { numRuns: 100 },
    );
  });
});

/*
 * Property 3 (task 6.8). Candidates vary only the dimensions of the design's
 * nine-row Permission_Coverage decision table: authenticity, attribution,
 * presence of clientPhoto, presence of permission, and the two coverage
 * booleans. Every other field is always valid, and clientPhoto and
 * permission are always well formed when present; malformed values are
 * covered by the example tests above.
 */

interface MatrixPhoto {
  kind: "content";
  src: string;
  width: number;
  height: number;
  alt: string;
}

interface MatrixPermission {
  permissionRecordId: string;
  coversText: boolean;
  coversPhotograph: boolean;
}

interface MatrixCandidate {
  id: string;
  quote: string;
  attribution: string;
  featured: boolean;
  published: boolean;
  authenticity: "demonstration" | "genuine";
  clientPhoto?: MatrixPhoto;
  permission?: MatrixPermission;
}

/**
 * Independent reference for the nine-row decision table (design: Data Models,
 * Testimonial). Plain TypeScript: it calls neither Zod nor the schema.
 */
function referenceMatrixAccepts(candidate: MatrixCandidate): boolean {
  const hasPhoto = candidate.clientPhoto !== undefined;
  if (candidate.authenticity === "demonstration") {
    // Rows 1 (accepted), 2 (wrong attribution) and 3 (with a photo). Attribution is compared after trimming.
    return candidate.attribution.trim() === "Demonstration Client" && !hasPhoto;
  }
  // authenticity === "genuine"
  if (candidate.permission === undefined) return false; // row 9: no permission object
  if (!candidate.permission.coversText) return false; // rows 5 and 8: text coverage is always required
  return !hasPhoto || candidate.permission.coversPhotograph; // rows 4 and 6 accepted, row 7 rejected
}

/** The table's expected outcome for each row, used to check that each row generator lands in its row. */
const MATRIX_ROW_ACCEPTED: Readonly<Record<number, boolean>> = {
  1: true,
  2: false,
  3: false,
  4: true,
  5: false,
  6: true,
  7: false,
  8: false,
  9: false,
};

interface MatrixCase {
  row: number;
  candidate: MatrixCandidate;
}

/** The fields outside the table's dimensions: always valid. */
const matrixBaseFields = fc.record({
  id: nonBlankText,
  quote: nonBlankText,
  featured: fc.boolean(),
  published: fc.boolean(),
});

/** Attributions that never equal "Demonstration Client" after trimming. Built, not filtered. */
const wrongDemonstrationAttribution = fc.oneof(
  fc.constantFrom(
    "Jane Doe",
    "demonstration client",
    "Demonstration client",
    "DEMONSTRATION CLIENT",
    "Demonstration  Client",
    "Demonstration Client.",
  ),
  nonBlankText.map((text) => `Client ${text}`),
);

/** Any valid non-blank attribution, for rows where attribution does not change the outcome. */
const anyValidAttribution = fc.oneof(demonstrationAttribution, wrongDemonstrationAttribution, nonBlankText);

/** A valid permission object with any coverage, or no permission object at all. */
const anyPermissionOrAbsent = fc.option(permissionInput(fc.boolean(), fc.boolean()), { nil: undefined });

function matrixRow(
  row: number,
  authenticity: MatrixCandidate["authenticity"],
  attribution: Arbitrary<string>,
  clientPhoto: Arbitrary<MatrixPhoto | undefined>,
  permission: Arbitrary<MatrixPermission | undefined>,
): Arbitrary<MatrixCase> {
  return fc.tuple(matrixBaseFields, attribution, clientPhoto, permission).map(([base, name, photo, coverage]) => {
    const candidate: MatrixCandidate = { ...base, attribution: name, authenticity };
    if (photo !== undefined) candidate.clientPhoto = photo; // absent unless the row includes a photo
    if (coverage !== undefined) candidate.permission = coverage; // absent unless the row includes permission
    return { row, candidate };
  });
}

const noPhoto = fc.constant(undefined);
const withPhoto = recordImageInput;
const noPermission = fc.constant(undefined);

/** One generator per table row, chosen with equal probability. "—" dimensions vary over valid values. */
const matrixCase = fc.oneof(
  // 1. demonstration, correct attribution, no photo: accepted (permission optional, any coverage)
  matrixRow(1, "demonstration", demonstrationAttribution, noPhoto, anyPermissionOrAbsent),
  // 2. demonstration, wrong attribution, no photo: rejected
  matrixRow(2, "demonstration", wrongDemonstrationAttribution, noPhoto, anyPermissionOrAbsent),
  // 3. demonstration with a photo: rejected (any attribution)
  matrixRow(3, "demonstration", anyValidAttribution, withPhoto, anyPermissionOrAbsent),
  // 4. genuine, no photo, text coverage: accepted (photograph coverage either way)
  matrixRow(4, "genuine", anyValidAttribution, noPhoto, permissionInput(fc.constant(true), fc.boolean())),
  // 5. genuine, no photo, no text coverage: rejected (photograph coverage either way)
  matrixRow(5, "genuine", anyValidAttribution, noPhoto, permissionInput(fc.constant(false), fc.boolean())),
  // 6. genuine, photo, text and photograph coverage: accepted
  matrixRow(6, "genuine", anyValidAttribution, withPhoto, permissionInput(fc.constant(true), fc.constant(true))),
  // 7. genuine, photo, text-only coverage: rejected
  matrixRow(7, "genuine", anyValidAttribution, withPhoto, permissionInput(fc.constant(true), fc.constant(false))),
  // 8. genuine, photo, photograph-only coverage: rejected (text still required)
  matrixRow(8, "genuine", anyValidAttribution, withPhoto, permissionInput(fc.constant(false), fc.constant(true))),
  // 9. genuine, no permission object: rejected (with or without a photo)
  matrixRow(9, "genuine", anyValidAttribution, fc.option(withPhoto, { nil: undefined }), noPermission),
);

describe("Property 3: Testimonial schema acceptance matches the Permission_Coverage matrix", () => {
  // Feature: nail-up-public-pages, Property 3: Testimonial schema acceptance matches the Permission_Coverage matrix
  it("TestimonialSchema accepts a candidate exactly when the decision table does", () => {
    fc.assert(
      fc.property(matrixCase, ({ row, candidate }) => {
        // Guard: the row generator produced a candidate whose table outcome is that row's outcome.
        expect(referenceMatrixAccepts(candidate)).toBe(MATRIX_ROW_ACCEPTED[row]);
        expect(TestimonialSchema.safeParse(candidate).success).toBe(referenceMatrixAccepts(candidate));
      }),
      { numRuns: 100 },
    );
  });
});
