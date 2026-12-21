import { cleanup, render, within } from "@testing-library/react";
import fc, { type Arbitrary } from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoveNotesPageContent } from "@/components/love-notes/love-notes-page-content";
import { ServicesPageContent } from "@/components/services/services-page-content";
import { ServiceSchema } from "@/lib/validation/service";
import { TestimonialSchema } from "@/lib/validation/testimonial";
import type { Service, Testimonial } from "@/types/content";

/*
 * Accessible names of data-driven interactive elements (Feature Spec 03,
 * task 19.7; Requirement 10.4). The Services and Testimonial-area portions of
 * Property 29 are here, as the design's file table assigns; the Lookbook
 * thumbnail-trigger portion is in tests/lookbook-gallery.test.tsx (task 12.18).
 *
 * Accessible names are the ones Testing Library computes from the DOM (its
 * `name` matcher receives the computed name), not visible text or a raw
 * `aria-label`. Names collapse runs of whitespace, so expected text is
 * normalised the same way. This is jsdom, not a screen reader.
 *
 * The Content_Sources are replaced by getters (the services-page.test.tsx and
 * love-notes-page.test.tsx pattern), so the real Data_Access_Layer validates
 * and returns the generated records. All values are test-only.
 */

const sources = vi.hoisted(() => ({ services: [] as unknown[], testimonials: [] as unknown[] }));
vi.mock("@/lib/content/sources/services", () => ({
  get SERVICE_RECORDS() {
    return sources.services;
  },
}));
vi.mock("@/lib/content/sources/testimonials", () => ({
  get TESTIMONIAL_RECORDS() {
    return sources.testimonials;
  },
}));

afterEach(() => {
  sources.services = [];
  sources.testimonials = [];
});

const normalise = (text: string) => text.replace(/\s+/g, " ").trim();

/** Every link in `container`, mapped to the accessible name Testing Library computes for it. */
function computedLinkNames(container: HTMLElement): Map<Element, string> {
  const names = new Map<Element, string>();
  within(container).queryAllByRole("link", {
    name: (accessibleName, element) => {
      names.set(element, accessibleName);
      return true;
    },
  });
  return names;
}

/* ---------------------------------------------------------------------- */
/* Generators: schema-valid records by construction                       */
/* ---------------------------------------------------------------------- */

/** Non-whitespace characters: letters, digits, punctuation, quotes and accented letters. */
const TEXT_CHARS = [..."abcXYZ019", ..."!?.,;:-_()&/+", '"', "'", ..."éèàçüñøÉ"];

/** Non-empty text with no leading or trailing whitespace: non-blank edges around any mix of those characters and spaces. */
const textArb: Arbitrary<string> = fc.oneof(
  fc.constantFrom(...TEXT_CHARS),
  fc
    .tuple(
      fc.constantFrom(...TEXT_CHARS),
      fc.string({ unit: fc.constantFrom(...TEXT_CHARS, " "), maxLength: 24 }),
      fc.constantFrom(...TEXT_CHARS),
    )
    .map(([first, middle, last]) => `${first}${middle}${last}`),
);

const SERVICE_CATEGORIES = [
  "nail-extensions",
  "signature-sets",
  "custom-nail-art",
  "maintenance-and-refills",
  "removal-and-repairs",
] as const;

/**
 * One Service per (title, category); the other fields are fixed test-only
 * values. The description names the record's index, so each rendered card can
 * be found without relying on titles being unique.
 */
function serviceFor(index: number, title: string, category: (typeof SERVICE_CATEGORIES)[number]): Service {
  return {
    id: `test-only-service-${index}`,
    title,
    description: `Test-only description for service ${index}.`,
    image: { kind: "content", src: `/test-only/service-${index}.svg`, width: 800, height: 1000, alt: `Test-only service image ${index}` },
    category,
    bookingHref: "/book",
    authenticity: "demonstration",
    published: true,
  };
}

const servicesArb: Arbitrary<Service[]> = fc
  .array(fc.record({ title: textArb, category: fc.constantFrom(...SERVICE_CATEGORIES) }), { minLength: 1, maxLength: 6 })
  .map((entries) => entries.map(({ title, category }, index) => serviceFor(index, title, category)));

function demonstrationTestimonial(index: number, quote: string, featured: boolean): Testimonial {
  return {
    id: `test-only-testimonial-${index}`,
    quote,
    attribution: "Demonstration Client",
    featured,
    published: true,
    authenticity: "demonstration",
  };
}

/** A genuine record with a synthetic test-only client photo, permission-covered for text and photograph. */
function genuineTestimonialWithPhoto(index: number, quote: string, featured: boolean): Testimonial {
  return {
    id: `test-only-testimonial-${index}`,
    quote,
    attribution: "Test-only Client",
    clientPhoto: {
      kind: "content",
      src: `/test-only/client-photo-${index}.svg`,
      width: 600,
      height: 800,
      alt: `Test-only client photo ${index}`,
    },
    featured,
    published: true,
    authenticity: "genuine",
    permission: { permissionRecordId: `test-only-permission-${index}`, coversText: true, coversPhotograph: true },
  };
}

const testimonialsArb: Arbitrary<Testimonial[]> = fc
  .array(fc.record({ genuine: fc.boolean(), quote: textArb, featured: fc.boolean() }), { minLength: 1, maxLength: 6 })
  .map((entries) =>
    entries.map(({ genuine, quote, featured }, index) =>
      genuine ? genuineTestimonialWithPhoto(index, quote, featured) : demonstrationTestimonial(index, quote, featured),
    ),
  );

/* ---------------------------------------------------------------------- */
/* Checks                                                                 */
/* ---------------------------------------------------------------------- */

/** Every Service has exactly one booking link, with a non-empty computed name that includes its title. */
async function checkServiceBookingLinks(services: readonly Service[]) {
  for (const service of services) expect(ServiceSchema.safeParse(service).success, `${service.id} is schema-valid`).toBe(true);
  sources.services = [...services];
  const { container } = render(await ServicesPageContent());
  try {
    const names = computedLinkNames(container);
    const cards = Array.from(container.querySelectorAll("article"));
    expect(cards, "one card per Service").toHaveLength(services.length);

    for (const service of services) {
      const card = cards.find((article) =>
        Array.from(article.querySelectorAll("p")).some((p) => p.textContent === service.description),
      );
      expect(card, `${service.id}: card rendered`).toBeDefined();

      const bookingLinks = Array.from((card as HTMLElement).querySelectorAll("a")).filter(
        (link) => link.getAttribute("href") === service.bookingHref,
      );
      expect(bookingLinks, `${service.id}: exactly one booking link`).toHaveLength(1);

      const name = names.get(bookingLinks[0]);
      expect(name, `${service.id}: computed accessible name`).toBeDefined();
      expect(normalise(name as string).length, `${service.id}: name is not empty`).toBeGreaterThan(0);
      expect(normalise(name as string), `${service.id}: name includes the title`).toContain(normalise(service.title));
    }
  } finally {
    cleanup();
    sources.services = [];
  }
}

/*
 * Testimonial area. The specification names a "Testimonial-area link" whose
 * accessible name is derived from a testimonial record, but the current
 * implementation has no such element: TestimonialQuote renders no link or
 * button, and the area's only link is the booking CTA, whose label comes from
 * Business_Config (copy.primaryCta), not from a record. This checks that actual
 * behaviour instead of inventing an element.
 */
async function checkTestimonialArea(testimonials: readonly Testimonial[]) {
  for (const record of testimonials) expect(TestimonialSchema.safeParse(record).success, `${record.id} is schema-valid`).toBe(true);
  sources.testimonials = [...testimonials];
  const { container } = render(await LoveNotesPageContent());
  try {
    // Each TestimonialQuote is a <figure>; none contains an interactive element.
    const quotes = Array.from(container.querySelectorAll("figure"));
    expect(quotes, "one quote per testimonial").toHaveLength(testimonials.length);
    for (const quote of quotes) {
      expect(quote.querySelectorAll('a, button, [role="link"], [role="button"]'), "no link or button in a quote").toHaveLength(0);
    }

    // The page's booking CTA is present, outside the quotes, with a non-empty computed name.
    const names = computedLinkNames(container);
    const bookingLinks = Array.from(container.querySelectorAll('a[href="/book"]'));
    expect(bookingLinks, "one booking CTA").toHaveLength(1);
    expect(quotes.some((quote) => quote.contains(bookingLinks[0])), "CTA is outside the quotes").toBe(false);
    const name = names.get(bookingLinks[0]);
    expect(name, "CTA computed accessible name").toBeDefined();
    expect(normalise(name as string).length, "CTA name is not empty").toBeGreaterThan(0);
  } finally {
    cleanup();
    sources.testimonials = [];
  }
}

/* ---------------------------------------------------------------------- */
/* Property 29: Services and Testimonial-area portions                    */
/* ---------------------------------------------------------------------- */

describe("Property 29 (Services): accessible names of booking links", () => {
  // Feature: nail-up-public-pages, Property 29: Accessible names are present for data-driven interactive elements
  it("Property 29 (Services): every Service's booking link has a non-empty accessible name that includes its title", async () => {
    await fc.assert(fc.asyncProperty(servicesArb, (services) => checkServiceBookingLinks(services)), { numRuns: 100 });
  });
});

describe("Property 29 (Testimonial area): no record-derived interactive element; the CTA is named", () => {
  // Feature: nail-up-public-pages, Property 29: Accessible names are present for data-driven interactive elements
  it("Property 29 (Testimonial area): quotes contain no link or button, and the booking CTA has a non-empty accessible name", async () => {
    await fc.assert(fc.asyncProperty(testimonialsArb, (testimonials) => checkTestimonialArea(testimonials)), { numRuns: 100 });
  });
});

/* ---------------------------------------------------------------------- */
/* Fixed cases                                                            */
/* ---------------------------------------------------------------------- */

type FixedCase =
  | Readonly<{ label: string; kind: "services"; services: Service[] }>
  | Readonly<{ label: string; kind: "testimonials"; testimonials: Testimonial[] }>;

const FIXED_CASES: FixedCase[] = [
  { label: "Service title with punctuation", kind: "services", services: [serviceFor(0, "Gel & acrylic: refills (60+)!", "maintenance-and-refills")] },
  { label: "Service title with quotation marks", kind: "services", services: [serviceFor(0, `"Signature" set, 'French' tips`, "signature-sets")] },
  { label: "Service title with accented characters", kind: "services", services: [serviceFor(0, "Crème brûlée ombré manucure", "custom-nail-art")] },
  {
    label: "demonstration testimonial list",
    kind: "testimonials",
    testimonials: [demonstrationTestimonial(0, "Test-only quote one.", true), demonstrationTestimonial(1, "Test-only quote two.", false)],
  },
  {
    label: "genuine testimonial with a client photo",
    kind: "testimonials",
    testimonials: [genuineTestimonialWithPhoto(0, "Test-only genuine quote.", true)],
  },
];

describe("Property 29 fixed cases (Services and Testimonial area)", () => {
  it("has exactly five fixed cases", () => {
    expect(FIXED_CASES).toHaveLength(5);
  });

  it.each(FIXED_CASES.map((c) => [c.label, c] as const))("%s", async (_label, fixedCase) => {
    if (fixedCase.kind === "services") await checkServiceBookingLinks(fixedCase.services);
    else await checkTestimonialArea(fixedCase.testimonials);
  });
});
