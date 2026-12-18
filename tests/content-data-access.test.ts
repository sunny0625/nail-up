import fc, { type Arbitrary } from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getArtistProfile } from "@/lib/content/artist-profile";
import { getLookbookItems } from "@/lib/content/lookbook";
import { getServices } from "@/lib/content/services";
import { getTestimonials } from "@/lib/content/testimonials";
import { LookbookItemSchema } from "@/lib/validation/lookbook-item";
import { ServiceSchema } from "@/lib/validation/service";
import { TestimonialSchema } from "@/lib/validation/testimonial";

/*
 * Example tests for the Data_Access_Layer (task 7.4; Requirements 2.4, 2.5,
 * 2.6 and 13.2). The Content_Source modules are mocked so each test can
 * inject its own records, including invalid ones. Property 4 is added to
 * this file by task 7.5.
 */

const sources = vi.hoisted(() => ({
  services: [] as unknown[],
  lookbook: [] as unknown[],
  testimonials: [] as unknown[],
  artistProfile: {} as unknown,
}));

vi.mock("@/lib/content/sources/services", () => ({
  get SERVICE_RECORDS() {
    return sources.services;
  },
}));
vi.mock("@/lib/content/sources/lookbook-items", () => ({
  get LOOKBOOK_ITEM_RECORDS() {
    return sources.lookbook;
  },
}));
vi.mock("@/lib/content/sources/testimonials", () => ({
  get TESTIMONIAL_RECORDS() {
    return sources.testimonials;
  },
}));
vi.mock("@/lib/content/sources/artist-profile", () => ({
  get ARTIST_PROFILE_RECORD() {
    return sources.artistProfile;
  },
}));

beforeEach(() => {
  sources.services = [];
  sources.lookbook = [];
  sources.testimonials = [];
  sources.artistProfile = {};
});

const IMAGE = { kind: "content", src: "/images/test.svg", width: 100, height: 125, alt: "Test image" } as const;

function service(id: string, category: string, published: boolean, extra: Record<string, unknown> = {}) {
  return {
    id,
    title: `Title ${id}`,
    description: `Description ${id}`,
    image: IMAGE,
    category,
    bookingHref: "/book",
    authenticity: "demonstration",
    published,
    ...extra,
  };
}

function lookbookItem(id: string, published: boolean, extra: Record<string, unknown> = {}) {
  return {
    id,
    image: IMAGE,
    alt: IMAGE.alt,
    category: "chrome",
    authenticity: "demonstration",
    published,
    ...extra,
  };
}

function testimonial(id: string, published: boolean, extra: Record<string, unknown> = {}) {
  return {
    id,
    quote: `Demonstration placeholder: note ${id}.`,
    attribution: "Demonstration Client",
    featured: false,
    published,
    authenticity: "demonstration",
    ...extra,
  };
}

const ids = (records: readonly { id: string }[]) => records.map((record) => record.id);

describe("getServices", () => {
  it("returns only the published records, as parsed values", async () => {
    sources.services = [
      service("a", "nail-extensions", true, { title: "  Padded title  " }),
      service("b", "nail-extensions", false),
      service("c", "signature-sets", true),
    ];
    const result = await getServices();
    expect(ids(result)).toEqual(["a", "c"]);
    expect(result[0].title).toBe("Padded title");
  });

  it("orders by the fixed category order, independent of source order, keeping source order within a category", async () => {
    sources.services = [
      service("removal", "removal-and-repairs", true),
      service("custom-2", "custom-nail-art", true),
      service("maintenance", "maintenance-and-refills", true),
      service("custom-1", "custom-nail-art", true),
      service("signature", "signature-sets", true),
      service("extensions", "nail-extensions", true),
    ];
    expect(ids(await getServices())).toEqual([
      "extensions",
      "signature",
      "custom-2",
      "custom-1",
      "maintenance",
      "removal",
    ]);
  });

  it("throws on an invalid unpublished record, naming the content type, record id and field path", async () => {
    sources.services = [service("good", "nail-extensions", true), service("bad-1", "nail-extensions", false, { title: "   " })];
    await expect(getServices()).rejects.toThrow('Service validation failed for record "bad-1": title — ');
  });

  it("names the nested field path and the first invalid record", async () => {
    sources.services = [
      service("good", "nail-extensions", true),
      service("bad-image", "nail-extensions", true, { image: { ...IMAGE, alt: "" } }),
      service("bad-later", "nail-extensions", true, { title: "" }),
    ];
    await expect(getServices()).rejects.toThrow('Service validation failed for record "bad-image": image.alt — ');
  });

  it("uses <unknown> when the invalid record has no id", async () => {
    const withoutId: Record<string, unknown> = service("x", "nail-extensions", true);
    delete withoutId.id;
    sources.services = [withoutId];
    await expect(getServices()).rejects.toThrow('Service validation failed for record "<unknown>": id — ');
  });
});

describe("getLookbookItems", () => {
  it("returns only the published records, in source order", async () => {
    sources.lookbook = [lookbookItem("z", true), lookbookItem("y", false), lookbookItem("x", true)];
    expect(ids(await getLookbookItems())).toEqual(["z", "x"]);
  });

  it("throws on an invalid unpublished record, naming the content type, record id and field path", async () => {
    sources.lookbook = [lookbookItem("good", true), lookbookItem("bad-look", false, { category: "glitter" })];
    await expect(getLookbookItems()).rejects.toThrow('LookbookItem validation failed for record "bad-look": category — ');
  });
});

describe("getTestimonials", () => {
  it("returns only the published records, in source order", async () => {
    sources.testimonials = [testimonial("t1", true), testimonial("t2", false), testimonial("t3", true)];
    expect(ids(await getTestimonials())).toEqual(["t1", "t3"]);
  });

  it("throws on an invalid unpublished record, naming the content type, record id and field path", async () => {
    sources.testimonials = [
      testimonial("good", true),
      testimonial("bad-note", false, {
        authenticity: "genuine",
        attribution: "A. Client",
        permission: { permissionRecordId: "PR-1", coversText: false, coversPhotograph: false },
      }),
    ];
    await expect(getTestimonials()).rejects.toThrow(
      'Testimonial validation failed for record "bad-note": permission.coversText — ',
    );
  });
});

describe("getArtistProfile", () => {
  it("returns the parsed record directly, without publication filtering", async () => {
    sources.artistProfile = { name: "  Fixture Name  " };
    expect(await getArtistProfile()).toEqual({ name: "Fixture Name" });
  });

  it("returns the empty record when every field is absent", async () => {
    sources.artistProfile = {};
    expect(await getArtistProfile()).toEqual({});
  });

  it("throws for an invalid record with content type ArtistProfile, record id <unknown> and the failing field path", async () => {
    sources.artistProfile = { name: "   " };
    await expect(getArtistProfile()).rejects.toThrow('ArtistProfile validation failed for record "<unknown>": name — ');
  });

  it("names a nested field path for an invalid list entry", async () => {
    sources.artistProfile = { qualifications: ["Valid", ""] };
    await expect(getArtistProfile()).rejects.toThrow(
      'ArtistProfile validation failed for record "<unknown>": qualifications.1 — ',
    );
  });
});

/*
 * Property 4 (task 7.5): "Data_Access_Layer validates every record, then
 * returns only the published ones", for getServices(), getLookbookItems()
 * and getTestimonials(). getArtistProfile() is a singleton with no
 * `published` field and is covered by the examples above, not by this
 * property.
 *
 * Oracle. Validity is never decided by Zod or the Data_Access_Layer: every
 * generated record is built either valid, or valid with exactly one known
 * fault whose field path is known in advance. Publication filtering and
 * ordering are computed here in plain code (services by a literal category
 * list, the others in source order). As the property states, each expected
 * returned value is `Schema.parse()` of its original record.
 */

/** Whitespace that `String.prototype.trim` removes; pads strings so trimming is exercised. */
const padding = fc.constantFrom("", " ", "\t", "\u00a0");

/** A non-whitespace character, so any string containing it is non-blank after trimming. */
const anchor = fc.constantFrom("a", "Z", "7", "é", "✦");

/** Any string that is non-blank after trimming, possibly padded. */
const nonBlankText = fc
  .tuple(padding, fc.string({ maxLength: 12 }), anchor, fc.string({ maxLength: 12 }), padding)
  .map(([before, head, middle, tail, after]) => before + head + middle + tail + after);

/** Literal category order (Requirement 3.1), independent of the schema's enum. */
const REFERENCE_SERVICE_CATEGORY_ORDER = [
  "nail-extensions",
  "signature-sets",
  "custom-nail-art",
  "maintenance-and-refills",
  "removal-and-repairs",
] as const;

const LOOKBOOK_CATEGORY_VALUES = [
  "french",
  "chrome",
  "aura",
  "minimal",
  "bridal",
  "bold",
  "3d-art",
  "custom",
  "seasonal",
] as const;

type SourceRecord = Record<string, unknown>;

/** One fault that makes a valid record invalid at exactly one known field path. */
interface Fault {
  path: string;
  removesId?: boolean;
  apply: (record: SourceRecord) => SourceRecord;
}

/** A generated source record and what the oracle knows about it. */
interface Candidate {
  record: SourceRecord;
  fault: Fault | null;
  expectedId: string;
}

const removeId: Fault = {
  path: "id",
  removesId: true,
  apply: (record) => {
    const copy = { ...record };
    delete copy.id;
    return copy;
  },
};

function setField(path: string, value: unknown): Fault {
  return { path, apply: (record) => ({ ...record, [path]: value }) };
}

/** Builds a candidate list: each record valid, or (about one in five) valid with one fault. */
function candidates(prefix: string, valid: Arbitrary<SourceRecord>, faults: readonly Fault[]): Arbitrary<Candidate[]> {
  const maybeFault = fc.oneof(
    { arbitrary: fc.constant<Fault | null>(null), weight: 4 },
    { arbitrary: fc.constantFrom<Fault | null>(...faults), weight: 1 },
  );
  return fc.array(fc.tuple(valid, maybeFault), { maxLength: 8 }).map((entries) =>
    entries.map(([base, fault], index) => {
      const id = `${prefix}-${index}`;
      const record = { ...base, id };
      return {
        record: fault ? fault.apply(record) : record,
        fault,
        expectedId: fault?.removesId ? "<unknown>" : id,
      };
    }),
  );
}

/** The oracle's expected rejection prefix: the first faulty record, in source order, or null. */
function expectedErrorPrefix(contentType: string, list: readonly Candidate[]): string | null {
  const firstInvalid = list.find((candidate) => candidate.fault !== null);
  if (!firstInvalid?.fault) return null;
  return `${contentType} validation failed for record "${firstInvalid.expectedId}": ${firstInvalid.fault.path} — `;
}

const validServiceRecord: Arbitrary<SourceRecord> = fc
  .record(
    {
      title: nonBlankText,
      description: nonBlankText,
      category: fc.constantFrom(...REFERENCE_SERVICE_CATEGORY_ORDER),
      priceCents: fc.option(fc.nat(), { nil: undefined }),
      durationMinutes: fc.option(fc.integer({ min: 1, max: 600 }), { nil: undefined }),
      published: fc.boolean(),
    },
    { requiredKeys: ["title", "description", "category", "published"] },
  )
  .map((fields) => ({ ...fields, image: IMAGE, bookingHref: "/book", authenticity: "demonstration" }));

const serviceFaults: readonly Fault[] = [
  removeId,
  setField("title", "   "),
  setField("description", ""),
  setField("category", "glitter"),
  setField("priceCents", -1),
  setField("durationMinutes", 0),
  setField("bookingHref", "/contact"),
  setField("published", "yes"),
  { path: "image.alt", apply: (record) => ({ ...record, image: { ...IMAGE, alt: "" } }) },
];

const validLookbookRecord: Arbitrary<SourceRecord> = fc
  .record(
    {
      alt: nonBlankText,
      category: fc.constantFrom(...LOOKBOOK_CATEGORY_VALUES),
      caption: fc.option(fc.string({ maxLength: 12 }), { nil: undefined }),
      published: fc.boolean(),
    },
    { requiredKeys: ["alt", "category", "published"] },
  )
  .map((fields) => ({ ...fields, image: IMAGE, authenticity: "demonstration" }));

const lookbookFaults: readonly Fault[] = [
  removeId,
  setField("alt", "  "),
  setField("category", "glitter"),
  setField("caption", 42),
  setField("published", "yes"),
  { path: "image.alt", apply: (record) => ({ ...record, image: { ...IMAGE, alt: "" } }) },
];

const PERMISSION = { permissionRecordId: "PR-1", coversText: true, coversPhotograph: true };

/** Valid testimonials from the three accepted rows of the Permission_Coverage matrix. */
const validTestimonialRecord: Arbitrary<SourceRecord> = fc.oneof(
  fc
    .record({ quote: nonBlankText, featured: fc.boolean(), published: fc.boolean() })
    .map((fields) => ({ ...fields, attribution: "Demonstration Client", authenticity: "demonstration" })),
  fc
    .record({ quote: nonBlankText, attribution: nonBlankText, featured: fc.boolean(), published: fc.boolean() })
    .map((fields) => ({ ...fields, authenticity: "genuine", permission: { ...PERMISSION, coversPhotograph: false } })),
  fc
    .record({ quote: nonBlankText, attribution: nonBlankText, featured: fc.boolean(), published: fc.boolean() })
    .map((fields) => ({ ...fields, authenticity: "genuine", clientPhoto: IMAGE, permission: PERMISSION })),
);

/** A copy of `record` without a client photograph. */
function withoutPhoto(record: SourceRecord): SourceRecord {
  const copy = { ...record };
  delete copy.clientPhoto;
  return copy;
}

/** Each fault rewrites the branch fields it needs, so exactly one issue is raised whatever the starting branch. */
const testimonialFaults: readonly Fault[] = [
  removeId,
  setField("quote", "   "),
  setField("authenticity", "confirmed"),
  setField("published", "yes"),
  {
    path: "attribution",
    apply: (record) => ({ ...withoutPhoto(record), authenticity: "demonstration", attribution: "Jane Doe" }),
  },
  {
    path: "clientPhoto",
    apply: (record) => ({ ...record, authenticity: "demonstration", attribution: "Demonstration Client", clientPhoto: IMAGE }),
  },
  {
    path: "permission.coversText",
    apply: (record) => ({
      ...withoutPhoto(record),
      authenticity: "genuine",
      permission: { ...PERMISSION, coversText: false },
    }),
  },
  {
    path: "permission.coversPhotograph",
    apply: (record) => ({
      ...record,
      authenticity: "genuine",
      clientPhoto: IMAGE,
      permission: { ...PERMISSION, coversPhotograph: false },
    }),
  },
];

/** Published records in source order (`published` is a boolean on every valid record). */
function publishedInSourceOrder(list: readonly Candidate[]): SourceRecord[] {
  return list.map((candidate) => candidate.record).filter((record) => record.published === true);
}

describe("Property 4: Data_Access_Layer validates every record, then returns only the published ones", () => {
  // Feature: nail-up-public-pages, Property 4: Data_Access_Layer validates every record, then returns only the published ones
  it("getServices() rejects on the first invalid record, otherwise returns the parsed published records in category order", async () => {
    await fc.assert(
      fc.asyncProperty(candidates("svc", validServiceRecord, serviceFaults), async (list) => {
        sources.services = list.map((candidate) => candidate.record);
        const errorPrefix = expectedErrorPrefix("Service", list);
        if (errorPrefix) {
          await expect(getServices()).rejects.toThrow(errorPrefix);
          return;
        }
        const categoryIndex = (record: SourceRecord) =>
          REFERENCE_SERVICE_CATEGORY_ORDER.findIndex((category) => category === record.category);
        const expected = publishedInSourceOrder(list)
          .map((record, sourceIndex) => ({ record, sourceIndex }))
          .sort((a, b) => categoryIndex(a.record) - categoryIndex(b.record) || a.sourceIndex - b.sourceIndex)
          .map(({ record }) => ServiceSchema.parse(record));
        expect(await getServices()).toEqual(expected);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: nail-up-public-pages, Property 4: Data_Access_Layer validates every record, then returns only the published ones
  it("getLookbookItems() rejects on the first invalid record, otherwise returns the parsed published records in source order", async () => {
    await fc.assert(
      fc.asyncProperty(candidates("look", validLookbookRecord, lookbookFaults), async (list) => {
        sources.lookbook = list.map((candidate) => candidate.record);
        const errorPrefix = expectedErrorPrefix("LookbookItem", list);
        if (errorPrefix) {
          await expect(getLookbookItems()).rejects.toThrow(errorPrefix);
          return;
        }
        const expected = publishedInSourceOrder(list).map((record) => LookbookItemSchema.parse(record));
        expect(await getLookbookItems()).toEqual(expected);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: nail-up-public-pages, Property 4: Data_Access_Layer validates every record, then returns only the published ones
  it("getTestimonials() rejects on the first invalid record, otherwise returns the parsed published records in source order", async () => {
    await fc.assert(
      fc.asyncProperty(candidates("note", validTestimonialRecord, testimonialFaults), async (list) => {
        sources.testimonials = list.map((candidate) => candidate.record);
        const errorPrefix = expectedErrorPrefix("Testimonial", list);
        if (errorPrefix) {
          await expect(getTestimonials()).rejects.toThrow(errorPrefix);
          return;
        }
        const expected = publishedInSourceOrder(list).map((record) => TestimonialSchema.parse(record));
        expect(await getTestimonials()).toEqual(expected);
      }),
      { numRuns: 100 },
    );
  });
});
