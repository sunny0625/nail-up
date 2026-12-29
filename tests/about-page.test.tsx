import { cleanup, render, within } from "@testing-library/react";
import fc, { type Arbitrary } from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AboutPageContent } from "@/components/about/about-page-content";

/*
 * Property tests for the About page (Feature Spec 03, tasks 15.4 to 15.6). This
 * file holds one property per task, added in order. Currently present:
 * Property 22 (task 15.4), Property 23 (task 15.5) and Property 24 (task 15.6).
 *
 * The Artist_Profile and Service Content_Sources are mocked, as the
 * Data_Access_Layer tests mock their sources, so the real `getArtistProfile()`
 * and `getServices()` validate (and, for Services, filter and order) each
 * generated input and the real About components render it. The Service source
 * returns the real records unless a property supplies its own, so Property 22
 * still renders the real Services.
 */

const sources = vi.hoisted(() => ({ artistProfile: {} as unknown, services: null as unknown[] | null }));
vi.mock("@/lib/content/sources/artist-profile", () => ({
  get ARTIST_PROFILE_RECORD() {
    return sources.artistProfile;
  },
}));
vi.mock("@/lib/content/sources/services", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/content/sources/services")>();
  return {
    get SERVICE_RECORDS() {
      return sources.services ?? actual.SERVICE_RECORDS;
    },
  };
});

afterEach(() => {
  sources.artistProfile = {};
  sources.services = null;
});

/* The approved awaiting-confirmation wording, written out here. */
const AWAITING = "Awaiting business confirmation";

/**
 * Trimmed, non-blank text (the schema trims every string), never the awaiting
 * wording itself, so a present value can always be told apart from an absent one.
 */
const textArbitrary: Arbitrary<string> = fc
  .string({ minLength: 1, maxLength: 30 })
  .filter((text) => text.trim() === text && text.length > 0 && text !== AWAITING);

/** A non-empty array of non-blank strings; the schema rejects an empty array. */
const listArbitrary: Arbitrary<string[]> = fc.array(textArbitrary, { minLength: 1, maxLength: 4 });

type Profile = {
  name?: string;
  biography?: string;
  qualifications?: string[];
  awards?: string[];
  yearsOfExperience?: number;
  philosophy?: string;
  studioExperience?: string;
};

/** Every field present. */
const allPresentArbitrary: Arbitrary<Profile> = fc.record({
  name: textArbitrary,
  biography: textArbitrary,
  qualifications: listArbitrary,
  awards: listArbitrary,
  yearsOfExperience: fc.integer({ min: 1, max: 60 }),
  philosophy: textArbitrary,
  studioExperience: textArbitrary,
});

/** Each field independently present or omitted (never set to `undefined`, never an empty value). */
const mixedArbitrary: Arbitrary<Profile> = fc.record(
  {
    name: textArbitrary,
    biography: textArbitrary,
    qualifications: listArbitrary,
    awards: listArbitrary,
    yearsOfExperience: fc.integer({ min: 1, max: 60 }),
    philosophy: textArbitrary,
    studioExperience: textArbitrary,
  },
  { requiredKeys: [] },
);

/** All seven absent, all seven present, or any mix. */
const profileArbitrary: Arbitrary<Profile> = fc.oneof(fc.constant<Profile>({}), allPresentArbitrary, mixedArbitrary);

/*
 * Property 23 oracle data: the fixed category order and display labels,
 * written here as literals from Requirement 3.1, independent of the schema enum
 * and of `lib/content/service-categories.ts`.
 */
const REFERENCE_CATEGORY_ORDER = [
  "nail-extensions",
  "signature-sets",
  "custom-nail-art",
  "maintenance-and-refills",
  "removal-and-repairs",
] as const;
type ReferenceCategory = (typeof REFERENCE_CATEGORY_ORDER)[number];
const REFERENCE_CATEGORY_LABELS: Readonly<Record<ReferenceCategory, string>> = {
  "nail-extensions": "Nail Extensions",
  "signature-sets": "Signature Sets",
  "custom-nail-art": "Custom Nail Art",
  "maintenance-and-refills": "Maintenance and Refills",
  "removal-and-repairs": "Removal and Repairs",
};

type ServiceSeed = Readonly<{ category: ReferenceCategory; published: boolean }>;

/** A valid Service record for the source, from its index, category and published flag. */
function serviceRecord(index: number, { category, published }: ServiceSeed) {
  return {
    id: `svc-${index}`,
    title: `Service ${index}`,
    description: `Description ${index}`,
    image: {
      kind: "content",
      src: "/images/hero/concept-hero-main.svg",
      width: 1200,
      height: 1600,
      alt: "Concept artwork: a test image",
    },
    category,
    bookingHref: "/book",
    authenticity: "demonstration",
    published,
  };
}

/** 0 to 12 Services in any order, with any categories (repeats allowed) and any published flags. */
const serviceSeedsArbitrary: Arbitrary<ServiceSeed[]> = fc.array(
  fc.record({ category: fc.constantFrom(...REFERENCE_CATEGORY_ORDER), published: fc.boolean() }),
  { maxLength: 12 },
);

/**
 * Deterministic cases that run on every execution, in addition to the 100
 * random runs: no Services; only unpublished Services; several published
 * Services in one category next to an unpublished-only category; all five
 * categories published, listed in reverse order with repeats; and a mix where a
 * category has both published and unpublished Services. Each entry is the
 * property's argument tuple, as fast-check's `examples` expects.
 */
const SPECIALTY_EXAMPLES: [ServiceSeed[]][] = [
  [[]],
  [
    [
      { category: "nail-extensions", published: false },
      { category: "custom-nail-art", published: false },
      { category: "removal-and-repairs", published: false },
    ],
  ],
  [
    [
      { category: "signature-sets", published: false },
      { category: "nail-extensions", published: true },
      { category: "nail-extensions", published: true },
      { category: "nail-extensions", published: true },
    ],
  ],
  [
    [
      { category: "removal-and-repairs", published: true },
      { category: "maintenance-and-refills", published: true },
      { category: "custom-nail-art", published: true },
      { category: "signature-sets", published: true },
      { category: "nail-extensions", published: true },
      { category: "removal-and-repairs", published: true },
      { category: "nail-extensions", published: true },
    ],
  ],
  [
    [
      { category: "maintenance-and-refills", published: true },
      { category: "custom-nail-art", published: false },
      { category: "signature-sets", published: true },
      { category: "custom-nail-art", published: true },
      { category: "removal-and-repairs", published: false },
    ],
  ],
];

/*
 * Property 24 data: existing registered image files (SVG, so next/image serves
 * them unoptimised and the rendered `src` is the supplied path).
 */
const PHOTO_SOURCES = [
  "/images/clients/concept-canvas-01.svg",
  "/images/clients/concept-canvas-02.svg",
  "/images/hero/concept-hero-main.svg",
  "/images/lookbook/concept-feed-03.svg",
] as const;

type Photo = { kind: "content"; src: string; width: number; height: number; alt: string };

/** A valid photograph: a content image with a non-blank, already-trimmed descriptive alt text. */
const photoArbitrary: Arbitrary<Photo> = fc.record({
  kind: fc.constant("content" as const),
  src: fc.constantFrom(...PHOTO_SOURCES),
  width: fc.integer({ min: 200, max: 2000 }),
  height: fc.integer({ min: 200, max: 2000 }),
  alt: textArbitrary,
});

type PhotoProfile = Profile & { photo?: Photo };

/** Any valid Artist_Profile, with or without a photograph; the other fields vary too. */
const photoProfileArbitrary: Arbitrary<PhotoProfile> = fc
  .record({ fields: mixedArbitrary, photo: fc.option(photoArbitrary, { nil: undefined }) })
  .map(({ fields, photo }) => (photo === undefined ? fields : { ...fields, photo }));

/**
 * Deterministic cases that run on every execution, in addition to the 100
 * random runs: no photograph with every other field absent; no photograph with
 * other fields present; a photograph whose alt text marks it as concept artwork;
 * and a photograph with ordinary descriptive alt text alongside other fields.
 */
const PHOTO_EXAMPLES: [PhotoProfile][] = [
  [{}],
  [{ name: "Example name", yearsOfExperience: 3 }],
  [
    {
      photo: {
        kind: "content",
        src: "/images/clients/concept-canvas-01.svg",
        width: 1000,
        height: 1250,
        alt: "Concept artwork: an example artist portrait",
      },
    },
  ],
  [
    {
      biography: "Example biography",
      photo: { kind: "content", src: "/images/hero/concept-hero-main.svg", width: 1200, height: 1600, alt: "The artist at work" },
    },
  ],
];

/** Removes image preload hints from <head> so each run starts clean (React keeps them otherwise). */
function removeImagePreloads() {
  for (const link of Array.from(document.head.querySelectorAll('link[rel="preload"][as="image"]'))) link.remove();
}

/** The definition that belongs to the term `label` inside the About content. */
function definitionFor(container: HTMLElement, label: string): HTMLElement {
  const terms = within(container)
    .getAllByRole("term")
    .filter((term) => term.textContent === label);
  expect(terms, `exactly one "${label}" label`).toHaveLength(1);
  const definition = terms[0].nextElementSibling;
  expect(definition?.tagName, `"${label}" is followed by its definition`).toBe("DD");
  return definition as HTMLElement;
}

describe("About page properties", () => {
  // Feature: nail-up-public-pages, Property 22: Awaiting_Confirmation_State renders for exactly the absent Artist_Profile fields
  // Validates: Requirements 7.3, 7.11
  it("Property 22: each Artist_Profile field shows the awaiting text if and only if it is absent, and its value otherwise", async () => {
    await fc.assert(
      fc.asyncProperty(profileArbitrary, async (profile) => {
        sources.artistProfile = profile;
        const { container } = render(await AboutPageContent());
        try {
          // Text fields: the exact awaiting text when absent, the exact value when present.
          const textFields: readonly (readonly [label: string, value: string | undefined])[] = [
            ["Name", profile.name],
            ["Biography", profile.biography],
            ["Philosophy", profile.philosophy],
            ["Studio experience", profile.studioExperience],
          ];
          for (const [label, value] of textFields) {
            const definition = definitionFor(container, label);
            expect(definition.textContent, label).toBe(value === undefined ? AWAITING : value);
          }

          // Years of experience: the approved "1 year" / "N years" wording, worked out here.
          const years = definitionFor(container, "Years of experience");
          const expectedYears =
            profile.yearsOfExperience === undefined
              ? AWAITING
              : profile.yearsOfExperience === 1
                ? "1 year"
                : `${profile.yearsOfExperience} years`;
          expect(years.textContent, "Years of experience").toBe(expectedYears);

          // List fields: the awaiting text and no list when absent; exactly the items, in order, when present.
          const listFields: readonly (readonly [label: string, value: string[] | undefined])[] = [
            ["Qualifications", profile.qualifications],
            ["Awards", profile.awards],
          ];
          for (const [label, value] of listFields) {
            const definition = definitionFor(container, label);
            const lists = within(definition).queryAllByRole("list");
            if (value === undefined) {
              expect(definition.textContent, label).toBe(AWAITING);
              expect(lists, `${label} has no list`).toHaveLength(0);
            } else {
              expect(lists, `${label} has one list`).toHaveLength(1);
              const items = within(lists[0])
                .getAllByRole("listitem")
                .map((item) => item.textContent);
              expect(items, label).toEqual(value);
              expect(definition.textContent, label).not.toContain(AWAITING);
            }
          }

          // No empty list and no empty heading anywhere on the page.
          for (const list of within(container).queryAllByRole("list")) {
            expect(within(list).queryAllByRole("listitem").length, "no empty list").toBeGreaterThan(0);
          }
          for (const heading of within(container).queryAllByRole("heading")) {
            expect((heading.textContent ?? "").trim().length, "no empty heading").toBeGreaterThan(0);
          }
        } finally {
          cleanup();
        }
      }),
      { numRuns: 100 },
    );
  }, 15_000);

  // Feature: nail-up-public-pages, Property 23: Specialties are derived from Service_Categories, not hardcoded
  // Validates: Requirements 7.5
  //
  // The Artist_Profile source returns the real record here. The expected list is
  // worked out from the generated source records with the literal category order
  // and labels above: published records only, distinct categories, fixed order.
  it("Property 23: the Specialties list is exactly the published Services' categories, distinct and in the fixed order", async () => {
    const { ARTIST_PROFILE_RECORD } =
      await vi.importActual<typeof import("@/lib/content/sources/artist-profile")>("@/lib/content/sources/artist-profile");

    const property = fc.asyncProperty(serviceSeedsArbitrary, async (seeds) => {
      sources.artistProfile = ARTIST_PROFILE_RECORD;
      sources.services = seeds.map((seed, index) => serviceRecord(index, seed));
      const { container } = render(await AboutPageContent());
      try {
        // Reference oracle: the categories that have a published Service, in the literal fixed order.
        const publishedCategories = new Set<ReferenceCategory>();
        for (const seed of seeds) if (seed.published) publishedCategories.add(seed.category);
        const expected = REFERENCE_CATEGORY_ORDER.filter((category) => publishedCategories.has(category)).map(
          (category) => REFERENCE_CATEGORY_LABELS[category],
        );
        const unpublishedOnly = REFERENCE_CATEGORY_ORDER.filter(
          (category) => !publishedCategories.has(category) && seeds.some((seed) => seed.category === category),
        ).map((category) => REFERENCE_CATEGORY_LABELS[category]);

        const specialties = within(container).getByRole("region", { name: "Specialties" });
        const lists = within(specialties).queryAllByRole("list");

        if (expected.length === 0) {
          // No published Service: the shared awaiting text and no list.
          expect(lists, "no specialties list").toHaveLength(0);
          expect(within(specialties).getByText(AWAITING)).toBeTruthy();
        } else {
          expect(lists, "one specialties list").toHaveLength(1);
          const rendered = within(lists[0])
            .getAllByRole("listitem")
            .map((item) => item.textContent);
          expect(rendered).toEqual(expected); // exactly these labels, in this order
          expect(new Set(rendered).size).toBe(rendered.length); // no duplicates
          expect(within(specialties).queryByText(AWAITING)).toBeNull();
        }
        for (const label of unpublishedOnly) {
          expect(within(specialties).queryByText(label), `${label} has no published Service`).toBeNull();
        }
      } finally {
        cleanup();
      }
    });

    // 1. The randomized runs: exactly 100 generated cases.
    await fc.assert(property, { numRuns: 100 });
    // 2. The deterministic examples only. fast-check counts examples inside `numRuns`, so
    //    `numRuns` equal to the number of examples runs every example and no random case.
    await fc.assert(property, { numRuns: SPECIALTY_EXAMPLES.length, examples: SPECIALTY_EXAMPLES });
  });

  // Feature: nail-up-public-pages, Property 24: Artist photograph presence/absence
  // Validates: Requirements 7.7
  //
  // The expected result comes from the generated profile alone: whether it has a
  // photograph, and if so its source, size and alt text. With a photograph, the page
  // shows exactly that image, through next/image, in the Artist introduction, never
  // lazily loaded. Without one, the page has no image and emits no image preload.
  // Whether `preload` is set on a supplied photograph is checked by task 19.3.
  it("Property 24: the artist photograph is rendered, with its own alt text, if and only if the profile supplies one", async () => {
    const property = fc.asyncProperty(photoProfileArbitrary, async (profile) => {
      removeImagePreloads();
      sources.artistProfile = profile;
      const { container } = render(await AboutPageContent());
      try {
        const images = container.querySelectorAll("img");
        const imagePreloads = document.head.querySelectorAll('link[rel="preload"][as="image"]');

        if (profile.photo === undefined) {
          expect(images, "no image without a photograph").toHaveLength(0);
          expect(within(container).queryAllByRole("img")).toHaveLength(0);
          expect(imagePreloads, "no image preload without a photograph").toHaveLength(0);
        } else {
          const { src, width, height, alt } = profile.photo;
          expect(images, "exactly one image").toHaveLength(1);
          const image = images[0];
          expect(image.getAttribute("src")).toBe(src);
          expect(image.getAttribute("alt")).toBe(alt); // the supplied descriptive alt text, unchanged
          expect((image.getAttribute("alt") ?? "").trim().length).toBeGreaterThan(0);
          expect(image.getAttribute("width")).toBe(String(width));
          expect(image.getAttribute("height")).toBe(String(height));
          expect(image.getAttribute("data-nimg"), "rendered by next/image").not.toBeNull();
          expect(image.getAttribute("loading"), "never lazily loaded").not.toBe("lazy");
          const introduction = within(container).getByRole("region", { name: "Artist introduction" });
          expect(introduction.contains(image), "in the Artist introduction").toBe(true);
        }
      } finally {
        cleanup();
        removeImagePreloads();
      }
    });

    // 1. The randomized runs: exactly 100 generated cases.
    await fc.assert(property, { numRuns: 100 });
    // 2. The deterministic examples only. fast-check counts examples inside `numRuns`, so
    //    `numRuns` equal to the number of examples runs every example and no random case.
    await fc.assert(property, { numRuns: PHOTO_EXAMPLES.length, examples: PHOTO_EXAMPLES });
  });
});
