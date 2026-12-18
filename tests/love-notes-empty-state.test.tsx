import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoveNotesPageContent } from "@/components/love-notes/love-notes-page-content";
import { getRoute } from "@/lib/config/page-metadata";

/*
 * Example tests for the Love Notes page content (task 14.3; Requirements 6.1,
 * 6.13 and 6.14). The Testimonial Content_Source is mocked, as in the
 * Data_Access_Layer and Services tests, so the real `getTestimonials()` still
 * validates and filters the injected records before the components render them.
 * The expected copy is written out here, from the approved wording, rather than
 * imported from the components under test.
 */

const sources = vi.hoisted(() => ({ testimonials: [] as unknown[] }));
vi.mock("@/lib/content/sources/testimonials", () => ({
  get TESTIMONIAL_RECORDS() {
    return sources.testimonials;
  },
}));

beforeEach(() => {
  sources.testimonials = [];
});

const EMPTY_INVITATION = "Love notes from Nail Up clients will appear here once genuine reviews are shared and approved.";
const NOTICE_TITLE = "A note about these Love Notes";
const NOTICE_TEXT =
  "The quotes shown here are demonstration content. Genuine client reviews are awaiting business confirmation and will appear once shared and approved.";

/** A valid demonstration Testimonial record. */
function demonstration(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    quote: `Demonstration placeholder: sample note ${id}.`,
    attribution: "Demonstration Client",
    featured: false,
    published: true,
    authenticity: "demonstration",
    ...extra,
  };
}

/** Renders the async Server Component the way the page does. */
async function renderContent() {
  return render(await LoveNotesPageContent());
}

const bookPath = getRoute("/book").path;

describe("Love Notes page content: no published Testimonial (Requirement 6.14)", () => {
  it.each([
    ["no records", []],
    ["only unpublished records", [demonstration("draft", { published: false, featured: true })]],
  ])("with %s, renders the invitation and a single link to the booking route", async (_label, records) => {
    sources.testimonials = records;
    const { container } = await renderContent();

    expect(screen.getByText(EMPTY_INVITATION)).toBeTruthy();

    // One link only: the empty state's booking link is the page's booking CTA.
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe("BOOK YOUR SET");
    expect(links[0].getAttribute("href")).toBe(bookPath);
    expect(bookPath).toBe("/book");

    // No testimonial content and no demonstration notice.
    expect(container.querySelectorAll("blockquote")).toHaveLength(0);
    expect(screen.queryByText("Demonstration Client")).toBeNull();
    expect(screen.queryByText(NOTICE_TITLE)).toBeNull();
  });
});

describe("Love Notes page content: all-demonstration notice (Requirement 6.13)", () => {
  it("renders the notice when every published Testimonial is demonstration content", async () => {
    sources.testimonials = [demonstration("one", { featured: true }), demonstration("two"), demonstration("draft", { published: false })];
    await renderContent();

    expect(screen.getByText(NOTICE_TITLE)).toBeTruthy();
    expect(screen.getByText(NOTICE_TEXT)).toBeTruthy();
    expect(screen.queryByText(EMPTY_INVITATION)).toBeNull();
  });
});

describe("Love Notes page content: featured first (Requirement 6.1)", () => {
  it("renders featured Testimonials first, then the rest, each group in source order, without unpublished ones", async () => {
    sources.testimonials = [
      demonstration("a"),
      demonstration("b", { featured: true }),
      demonstration("draft", { featured: true, published: false }),
      demonstration("c"),
      demonstration("d", { featured: true }),
    ];
    const { container } = await renderContent();

    const quotes = Array.from(container.querySelectorAll("blockquote")).map((quote) => quote.textContent);
    expect(quotes).toEqual([
      "Demonstration placeholder: sample note b.",
      "Demonstration placeholder: sample note d.",
      "Demonstration placeholder: sample note a.",
      "Demonstration placeholder: sample note c.",
    ]);
  });
});
