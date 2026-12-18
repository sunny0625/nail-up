import { cleanup, render, screen, within } from "@testing-library/react";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DurationDisplay } from "@/components/services/duration-display";
import { PriceDisplay } from "@/components/services/price-display";
import { ServicesPageContent } from "@/components/services/services-page-content";
import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";
import { formatDurationMinutes, selectDurationDisplay } from "@/lib/formatting/duration";
import { formatPriceCents, PRICE_ENQUIRY_MESSAGE, selectPriceDisplay } from "@/lib/formatting/price";

/*
 * Property tests for the Services page (tasks 10.5 to 10.8). The Service
 * Content_Source is mocked, as in the Data_Access_Layer tests, so the real
 * `getServices()` and the real Services components render each generated
 * input.
 */

const sources = vi.hoisted(() => ({ services: [] as unknown[] }));

vi.mock("@/lib/content/sources/services", () => ({
  get SERVICE_RECORDS() {
    return sources.services;
  },
}));

afterEach(() => {
  sources.services = [];
});

const IMAGE = {
  kind: "content",
  src: "/images/hero/concept-hero-main.svg",
  width: 1200,
  height: 1600,
  alt: "Concept artwork: a test image",
} as const;

/*
 * Property 5 oracle data: the fixed display order and the display labels,
 * written here as literals from Requirement 3.1, independent of the schema
 * enum and of `lib/content/service-categories.ts`.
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

/** A valid, published Service with a unique title, in the given category. */
function publishedService(index: number, category: ReferenceCategory) {
  return {
    id: `svc-${index}`,
    title: `Service ${index}`,
    description: `Description ${index}`,
    image: IMAGE,
    category,
    bookingHref: "/book",
    authenticity: "demonstration",
    published: true,
  };
}

/** Each rendered category section, in DOM order, with its heading and the titles of its cards. */
function renderedSections(): { heading: string; titles: string[] }[] {
  return screen.queryAllByRole("region").map((section) => ({
    heading: within(section).getByRole("heading", { level: 2 }).textContent ?? "",
    titles: within(section)
      .queryAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent ?? ""),
  }));
}

describe("Property 5: Service category grouping and ordering is independent of input order", () => {
  // Feature: nail-up-public-pages, Property 5: Service category grouping and ordering is independent of input order
  it("renders exactly the categories present, in the fixed order, each listing only its own Services", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.constantFrom(...REFERENCE_CATEGORY_ORDER), { maxLength: 12 }),
        async (categories) => {
          cleanup();
          const records = categories.map((category, index) => publishedService(index, category));
          sources.services = records;

          render(await ServicesPageContent());

          // Independent oracle: the categories present, in the literal fixed order,
          // each with the titles of the records in that category.
          const expected = REFERENCE_CATEGORY_ORDER.filter((category) => categories.includes(category)).map(
            (category) => ({
              heading: REFERENCE_CATEGORY_LABELS[category],
              titles: records
                .filter((record) => record.category === category)
                .map((record) => record.title)
                .sort(),
            }),
          );

          const actual = renderedSections().map((section) => ({ ...section, titles: [...section.titles].sort() }));
          expect(actual).toEqual(expected);
        },
      ),
      { numRuns: 100 },
    );
  }, 15_000);
});

/*
 * Property 6 oracle helpers. Expected text is computed here, independently of
 * the production formatters and components: CAD prices with `Intl` directly,
 * durations with plain arithmetic in the approved "h" / "min" format, and the
 * fixed fallback texts as literals.
 */

const REFERENCE_CAD = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
const REFERENCE_PRICE_ENQUIRY_TEXT = "Contact Nail Up for pricing.";
const REFERENCE_AWAITING_TEXT = "Awaiting business confirmation";

function referenceDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? `${hours} h` : "", rest > 0 ? `${rest} min` : ""].filter(Boolean).join(" ");
}

/** Plain words, so rendered text compares exactly (no whitespace normalisation surprises). */
const words = fc.stringMatching(/^[A-Za-z0-9]{1,10}( [A-Za-z0-9]{1,10}){0,3}$/);

/** Registered SVG paths: `next/image` serves SVGs unoptimised, so the rendered `src` equals `image.src`. */
const svgPath = fc.constantFrom(
  "/images/hero/concept-hero-main.svg",
  "/images/lookbook/concept-artistry-01.svg",
  "/images/lookbook/concept-feed-02.svg",
);

const generatedService = fc.record(
  {
    title: words,
    description: words,
    alt: fc.oneof(words.map((text) => `Concept artwork: ${text}`), words),
    src: svgPath,
    category: fc.constantFrom(...REFERENCE_CATEGORY_ORDER),
    priceCents: fc.option(fc.integer({ min: 0, max: 10_000_000 }), { nil: undefined }),
    durationMinutes: fc.option(fc.integer({ min: 1, max: 1440 }), { nil: undefined }),
    authenticity: fc.constantFrom("demonstration" as const, "confirmed" as const),
  },
  { requiredKeys: ["title", "description", "alt", "src", "category", "authenticity"] },
);

/** The text of the `dd` that follows the `dt` labelled `label` inside `card`. */
function definition(card: HTMLElement, label: string): HTMLElement {
  const term = within(card).getByText(label, { selector: "dt" });
  const value = term.nextElementSibling;
  if (!(value instanceof HTMLElement) || value.tagName !== "DD") throw new Error(`No value for ${label}`);
  return value;
}

describe("Property 6: Service rendering includes all required fields and the correct demonstration label", () => {
  // Feature: nail-up-public-pages, Property 6: Service rendering includes all required fields and the correct demonstration label
  it("renders the title, description, image, category, price, duration and booking link, with the label iff demonstration", async () => {
    await fc.assert(
      fc.asyncProperty(generatedService, async (generated) => {
        cleanup();
        const title = `T ${generated.title}`;
        const description = `D ${generated.description}`;
        sources.services = [
          {
            id: "svc-generated",
            title,
            description,
            image: { kind: "content", src: generated.src, width: 1000, height: 1250, alt: generated.alt },
            category: generated.category,
            ...(generated.priceCents === undefined ? {} : { priceCents: generated.priceCents }),
            ...(generated.durationMinutes === undefined ? {} : { durationMinutes: generated.durationMinutes }),
            bookingHref: "/book",
            authenticity: generated.authenticity,
            published: true,
          },
        ];

        render(await ServicesPageContent());
        const cards = screen.getAllByRole("article");
        expect(cards).toHaveLength(1);
        const card = cards[0];

        // Title and description
        expect(within(card).getByRole("heading", { level: 3 }).textContent).toBe(title);
        expect(within(card).getByText(description)).toBeTruthy();

        // Image referencing image.src, with its alt text
        const image = within(card).getByRole("img");
        expect(image.getAttribute("src")).toBe(generated.src);
        expect(image.getAttribute("alt")).toBe(generated.alt);

        // Category display label inside the card
        expect(within(card).getByText(REFERENCE_CATEGORY_LABELS[generated.category])).toBeTruthy();

        // Price: formatted CAD value, or the enquiry text as a link to /contact
        const price = definition(card, "Price");
        if (generated.priceCents === undefined) {
          const enquiry = within(price).getByRole("link");
          expect(enquiry.textContent).toBe(REFERENCE_PRICE_ENQUIRY_TEXT);
          expect(enquiry.getAttribute("href")).toBe("/contact");
        } else {
          expect(price.textContent).toBe(REFERENCE_CAD.format(generated.priceCents / 100));
        }

        // Duration: hours and minutes, or the awaiting-confirmation text
        const duration = definition(card, "Duration");
        expect(duration.textContent).toBe(
          generated.durationMinutes === undefined ? REFERENCE_AWAITING_TEXT : referenceDuration(generated.durationMinutes),
        );

        // Booking link: named with the title, pointing at the Business_Config booking route
        const booking = within(card).getByRole("link", { name: `Book ${title}` });
        expect(booking.getAttribute("href")).toBe(businessConfig.facts.bookingRoute);

        // Demonstration label if and only if authenticity is "demonstration"
        const label = within(card).queryByText("Demonstration");
        expect(label !== null).toBe(generated.authenticity === "demonstration");
      }),
      { numRuns: 100 },
    );
  });
});

/*
 * Property 7 generator: a missing price, the boundary prices (zero, one cent,
 * just under and at a dollar, a typical price, the largest safe integer), or
 * any non-negative safe integer number of cents. The expected text comes from
 * `REFERENCE_CAD` (Intl directly), never from the production formatter.
 */
const priceCentsOrAbsent = fc.oneof(
  { arbitrary: fc.constant(undefined), weight: 1 },
  { arbitrary: fc.constantFrom(0, 1, 99, 100, 12500, Number.MAX_SAFE_INTEGER), weight: 1 },
  { arbitrary: fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }), weight: 2 },
);

describe("Property 7: Price selection and formatting", () => {
  // Feature: nail-up-public-pages, Property 7: Price selection and formatting
  it("formats every non-negative integer price as en-CA CAD and shows the enquiry link for a missing price", () => {
    const contactPath = getRoute("/contact").path;
    fc.assert(
      fc.property(priceCentsOrAbsent, (priceCents) => {
        cleanup();
        const { container } = render(<PriceDisplay priceCents={priceCents} />);

        if (priceCents !== undefined) {
          const expected = REFERENCE_CAD.format(priceCents / 100);
          expect(formatPriceCents(priceCents)).toBe(expected);
          expect(container.textContent).toBe(expected);
          expect(container.querySelector("a")).toBeNull();
          return;
        }

        // Missing price: the selected value is the fixed message, which mentions "contact".
        expect(selectPriceDisplay(undefined)).toEqual({ kind: "enquiry", text: PRICE_ENQUIRY_MESSAGE });
        expect(PRICE_ENQUIRY_MESSAGE.toLowerCase()).toContain("contact");
        // Rendered as a link: the text and the destination are asserted separately.
        const links = container.querySelectorAll("a");
        expect(links).toHaveLength(1);
        expect(links[0].textContent).toBe(PRICE_ENQUIRY_MESSAGE);
        expect(links[0].getAttribute("href")).toBe(contactPath);
      }),
      { numRuns: 100 },
    );
  });
});

/*
 * Property 8 generator: a missing duration, the boundary durations (the
 * smallest valid value, the minute/hour transitions around one and two hours,
 * a full day, the largest safe integer), or any positive safe integer number of
 * minutes. Expected text comes from `referenceDuration` (plain arithmetic in
 * this file), never from the production formatter.
 */
const durationMinutesOrAbsent = fc.oneof(
  { arbitrary: fc.constant(undefined), weight: 1 },
  { arbitrary: fc.constantFrom(1, 59, 60, 61, 119, 120, 1439, 1440, Number.MAX_SAFE_INTEGER), weight: 1 },
  { arbitrary: fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER }), weight: 2 },
);

/** Splits the approved "N h M min" text back into hours and minutes; a missing part counts as zero. */
function parseDuration(text: string): { hours: number; minutes: number } {
  const match = /^(?:(\d+) h)?(?: ?(\d+) min)?$/.exec(text);
  if (!match || (match[1] === undefined && match[2] === undefined)) {
    throw new Error(`Not an "h" / "min" duration: ${JSON.stringify(text)}`);
  }
  return { hours: Number(match[1] ?? 0), minutes: Number(match[2] ?? 0) };
}

describe("Property 8: Duration selection and formatting", () => {
  // Feature: nail-up-public-pages, Property 8: Duration selection and formatting
  it("decomposes every positive duration into hours and minutes and shows the awaiting text for a missing one", () => {
    fc.assert(
      fc.property(durationMinutesOrAbsent, (durationMinutes) => {
        cleanup();
        const { container } = render(<DurationDisplay durationMinutes={durationMinutes} />);

        if (durationMinutes !== undefined) {
          const formatted = formatDurationMinutes(durationMinutes);
          // Decomposition: durationMinutes === h * 60 + m, with 0 <= m < 60 and the hours part omitted when h is 0.
          const { hours, minutes } = parseDuration(formatted);
          expect(hours * 60 + minutes).toBe(durationMinutes);
          expect(minutes).toBeGreaterThanOrEqual(0);
          expect(minutes).toBeLessThan(60);
          expect(formatted.includes(" h")).toBe(Math.floor(durationMinutes / 60) > 0);
          // Exact approved text, from the independent oracle.
          expect(formatted).toBe(referenceDuration(durationMinutes));
          expect(container.textContent).toBe(referenceDuration(durationMinutes));
          return;
        }

        // Missing duration: the selected value is the fixed Awaiting_Confirmation_State wording.
        expect(selectDurationDisplay(undefined)).toEqual({
          kind: "awaiting-confirmation",
          text: REFERENCE_AWAITING_TEXT,
        });
        expect(container.textContent).toBe(REFERENCE_AWAITING_TEXT);
      }),
      { numRuns: 100 },
    );
  });
});
