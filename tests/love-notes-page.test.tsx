import { cleanup, render } from "@testing-library/react";
import fc, { type Arbitrary } from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoveNotesPageContent } from "@/components/love-notes/love-notes-page-content";
import { TestimonialQuote } from "@/components/love-notes/testimonial-quote";
import { TestimonialSchema } from "@/lib/validation/testimonial";

/*
 * Property tests for the Love Notes page (Feature Spec 03, tasks 14.4 to 14.7).
 * This file holds one property per task, added in order. Currently present:
 * Property 18 (task 14.4), Property 19 (task 14.5), Property 20 (task 14.6) and
 * Property 21 (task 14.7).
 *
 * The Testimonial Content_Source is mocked, as in the Services property tests,
 * so the real `getTestimonials()` validates and filters each generated input and
 * the real Love Notes components render it.
 */

const sources = vi.hoisted(() => ({ testimonials: [] as unknown[] }));
vi.mock("@/lib/content/sources/testimonials", () => ({
  get TESTIMONIAL_RECORDS() {
    return sources.testimonials;
  },
}));

afterEach(() => {
  sources.testimonials = [];
});

type GeneratedTestimonial = Readonly<{
  id: string;
  quote: string;
  featured: boolean;
  record: Record<string, unknown>;
}>;

/**
 * A valid, published Testimonial of either authenticity, no client photograph.
 * Its quote embeds its index, so every rendered quote identifies its record.
 * Genuine records carry the text Permission_Coverage the schema requires.
 */
function testimonialArbitrary(index: number): Arbitrary<GeneratedTestimonial> {
  return fc.record({ featured: fc.boolean(), genuine: fc.boolean() }).map(({ featured, genuine }) => {
    const id = `note-${index}`;
    const quote = `Sample note ${index}.`;
    const record = genuine
      ? {
          id,
          quote,
          attribution: `Client ${index}`,
          featured,
          published: true,
          authenticity: "genuine",
          permission: { permissionRecordId: `permission-${index}`, coversText: true, coversPhotograph: false },
        }
      : { id, quote, attribution: "Demonstration Client", featured, published: true, authenticity: "demonstration" };
    return { id, quote, featured, record };
  });
}

/** 0 to 12 published records with an arbitrary mix of `featured`, in arbitrary order. */
const testimonialsArbitrary: Arbitrary<GeneratedTestimonial[]> = fc
  .integer({ min: 0, max: 12 })
  .chain((length) => fc.tuple(...Array.from({ length }, (_, index) => testimonialArbitrary(index))))
  .map((records) => [...records]);

/** Wording Property 19 forbids on anything but a genuine record (compared in lower case). */
const AUTHENTIC_WORDING = "authentic customer review";

/**
 * Text that is already trimmed (the schema trims), non-blank, and never one of
 * the label words, so generated content cannot pass or fail a label check by
 * accident.
 */
const textArbitrary: Arbitrary<string> = fc
  .string({ minLength: 1, maxLength: 40 })
  .filter(
    (text) =>
      text.trim() === text &&
      text.length > 0 &&
      text !== "Demonstration" &&
      !text.toLowerCase().includes(AUTHENTIC_WORDING),
  );

type QuoteRecord = Readonly<{
  id: string;
  quote: string;
  attribution: string;
  featured: boolean;
  published: boolean;
  authenticity: "demonstration" | "genuine";
  clientPhoto?: { kind: "content"; src: string; width: number; height: number; alt: string };
  permission?: { permissionRecordId: string; coversText: boolean; coversPhotograph: boolean };
}>;

/**
 * Any valid Testimonial for Property 19.
 * - Demonstration: the Demonstration_Attribution and no photograph (Requirement 6.10).
 * - Genuine: its own attribution and text Permission_Coverage; with a photograph
 *   only when that coverage also includes the photograph. The photograph's alt
 *   text either already names the client or does not, so both are generated.
 */
const quoteRecordArbitrary: Arbitrary<QuoteRecord> = fc.oneof(
  fc.record({ quote: textArbitrary, featured: fc.boolean(), published: fc.boolean() }).map(
    ({ quote, featured, published }): QuoteRecord => ({
      id: "note-demo",
      quote,
      attribution: "Demonstration Client",
      featured,
      published,
      authenticity: "demonstration",
    }),
  ),
  fc
    .record({
      quote: textArbitrary,
      attribution: textArbitrary,
      featured: fc.boolean(),
      published: fc.boolean(),
      photo: fc.option(fc.record({ description: textArbitrary, namesClient: fc.boolean() }), { nil: undefined }),
    })
    .map(({ quote, attribution, featured, published, photo }): QuoteRecord => ({
      id: "note-genuine",
      quote,
      attribution,
      featured,
      published,
      authenticity: "genuine",
      permission: { permissionRecordId: "permission-1", coversText: true, coversPhotograph: photo !== undefined },
      ...(photo
        ? {
            clientPhoto: {
              kind: "content",
              src: "/images/clients/concept-canvas-01.svg",
              width: 1000,
              height: 1250,
              alt: photo.namesClient ? `${attribution}, ${photo.description}` : photo.description,
            },
          }
        : {}),
    })),
);

/*
 * Property 20 oracle. The first five are the rating patterns of the approved D9
 * checks (design: "Content_Source content checks (D9, D10)"), written out here
 * exactly as D9 defines them. The last is the explicit review-count form: a number
 * followed by "review(s)" or "rating(s)". A bare number in brackets, such as
 * "(2024)", is not a review count. Any match in the rendered page is a rating.
 */
const RATING_PATTERNS: readonly RegExp[] = [
  /[\u2605\u2606\u2B50\u2729-\u272F]/u, // D9 STAR_SYMBOL
  /(?<![\d/.])\b(?:10|\d(?:\.\d)?)\s*(?:\/\s*(?:5|10)|out\s+of\s+(?:5|10))\b(?![/\d])/i, // D9 NUMERIC_RATING: "5/5", "4.5 out of 5"
  /\b(?:[1-5](?:\.\d)?|one|two|three|four|five)[- ]star\b/i, // D9 STAR_RATING_ADJECTIVE: "5-star", "five star"
  /\b(?:[1-5](?:\.\d)?|one|two|three|four|five)\s+stars\s*(?:[!.]\s*)?$/i, // D9 STAR_RATING_END: "Five stars!" ending the text
  /\b(?:rated|rating|ratings)\b/i, // D9 RATING_WORD
  /\b\d[\d,]*\s+(?:reviews?|ratings?)\b/i, // review count: "12 reviews", "87 ratings"
];
const hasRating = (text: string) => RATING_PATTERNS.some((pattern) => pattern.test(text));

/** Trimmed, non-blank text that contains no rating, so any rating found must come from the page itself. */
const ratingFreeTextArbitrary: Arbitrary<string> = fc
  .string({ minLength: 1, maxLength: 40 })
  .filter((text) => text.trim() === text && text.length > 0 && !hasRating(text));

/**
 * Any published Testimonial for Property 20, by index: a demonstration, a
 * genuine record without a photograph, or a genuine record with a
 * permission-covered photograph.
 */
function anyPublishedTestimonial(index: number): Arbitrary<Record<string, unknown>> {
  const id = `note-${index}`;
  return fc.oneof(
    fc.record({ quote: ratingFreeTextArbitrary, featured: fc.boolean() }).map(({ quote, featured }) => ({
      id,
      quote,
      attribution: "Demonstration Client",
      featured,
      published: true,
      authenticity: "demonstration",
    })),
    fc
      .record({
        quote: ratingFreeTextArbitrary,
        attribution: ratingFreeTextArbitrary,
        featured: fc.boolean(),
        photoAlt: fc.option(ratingFreeTextArbitrary, { nil: undefined }),
      })
      .map(({ quote, attribution, featured, photoAlt }) => ({
        id,
        quote,
        attribution,
        featured,
        published: true,
        authenticity: "genuine",
        permission: { permissionRecordId: `permission-${index}`, coversText: true, coversPhotograph: photoAlt !== undefined },
        ...(photoAlt !== undefined
          ? {
              clientPhoto: {
                kind: "content",
                src: "/images/clients/concept-canvas-01.svg",
                width: 1000,
                height: 1250,
                alt: photoAlt,
              },
            }
          : {}),
      })),
  );
}

/** 0 to 12 published records of any composition. */
const anyPublishedTestimonialsArbitrary: Arbitrary<Record<string, unknown>[]> = fc
  .integer({ min: 0, max: 12 })
  .chain((length) => fc.tuple(...Array.from({ length }, (_, index) => anyPublishedTestimonial(index))))
  .map((records) => [...records]);

/* Property 21: the approved all-demonstration notice copy, written out here. */
const DEMO_NOTICE_TITLE = "A note about these Love Notes";
const DEMO_NOTICE_TEXT =
  "The quotes shown here are demonstration content. Genuine client reviews are awaiting business confirmation and will appear once shared and approved.";

/** A valid, published Testimonial with the given authenticity and no client photograph. */
function publishedWithAuthenticity(index: number, genuine: boolean, featured: boolean): Record<string, unknown> {
  const id = `note-${index}`;
  const quote = `Sample note ${index}.`;
  return genuine
    ? {
        id,
        quote,
        attribution: `Client ${index}`,
        featured,
        published: true,
        authenticity: "genuine",
        permission: { permissionRecordId: `permission-${index}`, coversText: true, coversPhotograph: false },
      }
    : { id, quote, attribution: "Demonstration Client", featured, published: true, authenticity: "demonstration" };
}

/** 1 to 12 published records, all with the same authenticity. */
function singleKindArbitrary(genuine: boolean): Arbitrary<Record<string, unknown>[]> {
  return fc
    .integer({ min: 1, max: 12 })
    .chain((length) => fc.array(fc.boolean(), { minLength: length, maxLength: length }))
    .map((featured) => featured.map((isFeatured, index) => publishedWithAuthenticity(index, genuine, isFeatured)));
}

/**
 * 2 to 12 published records that always contain both kinds. Two distinct
 * positions are chosen first: `demonstrationAt` is forced to a demonstration and
 * `genuineAt` (a non-zero offset from it, wrapped around the length, so never
 * the same position) is forced to genuine. Every other position draws its
 * authenticity at random.
 */
const mixedArbitrary: Arbitrary<Record<string, unknown>[]> = fc.integer({ min: 2, max: 12 }).chain((length) =>
  fc
    .record({
      demonstrationAt: fc.integer({ min: 0, max: length - 1 }),
      offset: fc.integer({ min: 1, max: length - 1 }),
      genuine: fc.array(fc.boolean(), { minLength: length, maxLength: length }),
      featured: fc.array(fc.boolean(), { minLength: length, maxLength: length }),
    })
    .map(({ demonstrationAt, offset, genuine, featured }) => {
      const genuineAt = (demonstrationAt + offset) % length;
      return genuine.map((drawn, index) =>
        publishedWithAuthenticity(
          index,
          index === genuineAt ? true : index === demonstrationAt ? false : drawn,
          featured[index],
        ),
      );
    }),
);

/**
 * Non-empty published records whose authenticity mix is chosen first: all
 * demonstration, all genuine, or mixed with at least one of each kind. Choosing
 * the mix first keeps every case common at every length.
 */
const nonEmptyMixArbitrary: Arbitrary<Record<string, unknown>[]> = fc.oneof(
  singleKindArbitrary(false),
  singleKindArbitrary(true),
  mixedArbitrary,
);

/** True when some element inside `root` (or `root` itself) has exactly this text. */
function hasExactText(root: Element, text: string): boolean {
  return [root, ...Array.from(root.querySelectorAll("*"))].some((element) => element.textContent === text);
}

describe("Love Notes page properties", () => {
  // Feature: nail-up-public-pages, Property 18: Love Notes stable partition — featured first
  // Validates: Requirements 6.1
  it("Property 18: featured Testimonials come first and each group keeps its input order", async () => {
    await fc.assert(
      fc.asyncProperty(testimonialsArbitrary, async (generated) => {
        sources.testimonials = generated.map((testimonial) => testimonial.record);
        const { container } = render(await LoveNotesPageContent());
        try {
          // Reference oracle: one pass that appends each record to its group, in input order.
          const featuredQuotes: string[] = [];
          const otherQuotes: string[] = [];
          for (const testimonial of generated) {
            (testimonial.featured ? featuredQuotes : otherQuotes).push(testimonial.quote);
          }

          const rendered = Array.from(container.querySelectorAll("blockquote")).map((quote) => quote.textContent);
          expect(rendered).toEqual([...featuredQuotes, ...otherQuotes]);
        } finally {
          cleanup();
        }
      }),
      { numRuns: 100 },
    );
  });

  // Feature: nail-up-public-pages, Property 19: Testimonial rendering is complete and authenticity-correct
  // Validates: Requirements 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.10
  //
  // Each generated record is checked against the real TestimonialSchema first, so
  // only valid records reach the component. The expectations come from the
  // generated record itself: its trimmed quote and attribution, whether it has a
  // photograph, and its authenticity.
  it("Property 19: a Testimonial renders its quote, attribution, photo and labels correctly for its authenticity", () => {
    fc.assert(
      fc.property(quoteRecordArbitrary, (record) => {
        const parsed = TestimonialSchema.safeParse(record);
        expect(parsed.success, "the generated record is a valid Testimonial").toBe(true);
        if (!parsed.success) return;
        const testimonial = parsed.data;

        const { container } = render(<TestimonialQuote testimonial={testimonial} />);
        try {
          // The quote inside a blockquote, and the attribution inside the attribution element.
          const blockquotes = container.querySelectorAll("blockquote");
          expect(blockquotes).toHaveLength(1);
          expect(blockquotes[0].textContent).toBe(record.quote);
          const caption = container.querySelector("figcaption");
          expect(caption).not.toBeNull();
          expect(hasExactText(caption as Element, record.attribution)).toBe(true);

          // A photograph if and only if the record has one, with alt text naming the client.
          const images = container.querySelectorAll("img");
          if (record.clientPhoto) {
            expect(images).toHaveLength(1);
            expect(images[0].getAttribute("alt")).toContain(record.attribution);
          } else {
            expect(images).toHaveLength(0);
          }

          // The "Demonstration" label if and only if the record is a demonstration.
          expect(hasExactText(container, "Demonstration")).toBe(record.authenticity === "demonstration");

          // "Authentic customer review" wording only for a genuine record.
          if (record.authenticity !== "genuine") {
            expect(container.textContent?.toLowerCase()).not.toContain(AUTHENTIC_WORDING);
          }
        } finally {
          cleanup();
        }
      }),
      { numRuns: 100 },
    );
  });

  // Feature: nail-up-public-pages, Property 20: Love Notes never renders a rating
  // Validates: Requirements 6.12
  //
  // The generated quotes, attributions and photo alt texts contain no rating (the
  // real content is held to that by the D9 checks), so a rating anywhere in the
  // rendered output, in its text or in its alt, aria-label and title attributes,
  // can only have been added by the page. Empty arrays render the empty state.
  //
  // The patterns are applied to the whole rendered text, so a rating spread over
  // adjacent elements is caught, and to each element's own text, so the
  // end-anchored D9 pattern still catches a quote that ends in a rating when more
  // page content follows it.
  it("Property 20: the Love Notes page content renders no star glyph, numeric rating or review count", async () => {
    await fc.assert(
      fc.asyncProperty(anyPublishedTestimonialsArbitrary, async (records) => {
        sources.testimonials = records;
        const { container } = render(await LoveNotesPageContent());
        try {
          const rendered = container.textContent ?? "";
          expect(hasRating(rendered), `rendered text: ${rendered}`).toBe(false);

          for (const element of Array.from(container.querySelectorAll("*"))) {
            const text = element.textContent ?? "";
            expect(hasRating(text), `${element.tagName.toLowerCase()} text: ${text}`).toBe(false);
          }

          const attributeValues = Array.from(container.querySelectorAll("*")).flatMap((element) =>
            ["alt", "aria-label", "title"].map((name) => element.getAttribute(name)).filter((value) => value !== null),
          );
          for (const value of attributeValues) expect(hasRating(value as string), `attribute: ${value}`).toBe(false);
        } finally {
          cleanup();
        }
      }),
      { numRuns: 100 },
    );
  });

  // Feature: nail-up-public-pages, Property 21: All-demonstration notice tracks the authenticity mix
  // Validates: Requirements 6.13
  //
  // Non-empty arrays only: an empty array renders the empty state instead, which
  // the example tests in love-notes-empty-state.test.tsx cover. The expected
  // answer comes from the generated records themselves, and the notice is found
  // by its approved title and text.
  it("Property 21: the all-demonstration notice is shown if and only if every published Testimonial is a demonstration", async () => {
    await fc.assert(
      fc.asyncProperty(nonEmptyMixArbitrary, async (records) => {
        sources.testimonials = records;
        const { container } = render(await LoveNotesPageContent());
        try {
          // Reference oracle: one pass over the generated records.
          let everyDemonstration = true;
          for (const record of records) {
            if (record.authenticity !== "demonstration") everyDemonstration = false;
          }

          expect(hasExactText(container, DEMO_NOTICE_TITLE), "notice title").toBe(everyDemonstration);
          expect(hasExactText(container, DEMO_NOTICE_TEXT), "notice text").toBe(everyDemonstration);
          // Every record is published, so every one is rendered.
          expect(container.querySelectorAll("blockquote")).toHaveLength(records.length);
        } finally {
          cleanup();
        }
      }),
      { numRuns: 100 },
    );
  });
});
