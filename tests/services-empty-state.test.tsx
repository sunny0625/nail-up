import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ServicesPageContent } from "@/components/services/services-page-content";
import { getRoute } from "@/lib/config/page-metadata";
import { PRICE_ENQUIRY_MESSAGE } from "@/lib/formatting/price";

/*
 * Example tests for the Services page content (task 10.4; Requirements 3.7,
 * 3.8, 3.10, 3.11 and 3.12). The Service Content_Source is mocked, as in the
 * Data_Access_Layer tests, so the real `getServices()` still validates,
 * filters and orders the injected records before the components render them.
 */

const sources = vi.hoisted(() => ({ services: [] as unknown[] }));

vi.mock("@/lib/content/sources/services", () => ({
  get SERVICE_RECORDS() {
    return sources.services;
  },
}));

beforeEach(() => {
  sources.services = [];
});

const IMAGE = {
  kind: "content",
  src: "/images/hero/concept-hero-main.svg",
  width: 1200,
  height: 1600,
  alt: "Concept artwork: a test image",
} as const;

function service(id: string, category: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    title: `Title ${id}`,
    description: `Description ${id}`,
    image: IMAGE,
    category,
    bookingHref: "/book",
    authenticity: "demonstration",
    published: true,
    ...extra,
  };
}

/** Renders the async Server Component the way the page does. */
async function renderContent() {
  return render(await ServicesPageContent());
}

/** The card (`<article>`) whose `h3` is `title`. */
function card(title: string): HTMLElement {
  const article = screen.getByRole("heading", { level: 3, name: title }).closest("article");
  if (!article) throw new Error(`No card for ${title}`);
  return article;
}

const contactPath = getRoute("/contact").path;

describe("Services page content: empty catalogue (Requirement 3.12)", () => {
  it.each([
    ["no records", []],
    ["only unpublished records", [service("draft", "nail-extensions", { published: false })]],
  ])("with %s, renders the awaiting-confirmation message and a link to the contact route", async (_label, records) => {
    sources.services = records;
    await renderContent();
    expect(
      screen.getByText("The Nail Up service menu, prices and durations are awaiting business confirmation."),
    ).toBeTruthy();
    const link = screen.getByRole("link", { name: "Contact Nail Up" });
    expect(link.getAttribute("href")).toBe(contactPath);
    expect(screen.queryAllByRole("heading", { level: 2 })).toEqual([]);
    expect(screen.queryAllByRole("article")).toEqual([]);
  });
});

describe("Services page content: categories (Requirement 3.11)", () => {
  it("renders headings only for categories that have a published Service, in the fixed order", async () => {
    sources.services = [
      service("removal", "removal-and-repairs"),
      service("extensions", "nail-extensions"),
      service("draft", "signature-sets", { published: false }),
    ];
    await renderContent();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(["Nail Extensions", "Removal and Repairs"]);
    expect(screen.queryByText("The Nail Up service menu, prices and durations are awaiting business confirmation.")).toBeNull();
  });
});

describe("Services page content: demonstration label (Requirement 3.10)", () => {
  it("shows the Demonstration label on demonstration Services only", async () => {
    sources.services = [
      service("demo", "nail-extensions", { authenticity: "demonstration" }),
      service("confirmed", "nail-extensions", { authenticity: "confirmed" }),
    ];
    await renderContent();
    expect(within(card("Title demo")).queryByText("Demonstration")).not.toBeNull();
    expect(within(card("Title confirmed")).queryByText("Demonstration")).toBeNull();
  });
});

describe("Services page content: booking links (Requirement 3.7)", () => {
  it("gives every Service a booking link to the booking route, named with the Service title", async () => {
    sources.services = [service("a", "nail-extensions"), service("b", "custom-nail-art"), service("c", "removal-and-repairs")];
    await renderContent();
    for (const id of ["a", "b", "c"]) {
      const link = within(card(`Title ${id}`)).getByRole("link", { name: `Book Title ${id}` });
      expect(link.getAttribute("href")).toBe("/book");
      expect(link.getAttribute("href")).toBe(getRoute("/book").path);
    }
  });
});

describe("Services page content: price enquiry link (Requirement 3.8)", () => {
  it("renders PRICE_ENQUIRY_MESSAGE as a link to the contact route when a Service has no price", async () => {
    sources.services = [service("no-price", "nail-extensions")];
    await renderContent();
    const link = within(card("Title no-price")).getByRole("link", { name: PRICE_ENQUIRY_MESSAGE });
    expect(link.textContent).toBe(PRICE_ENQUIRY_MESSAGE);
    expect(link.getAttribute("href")).toBe(contactPath);
  });

  it("renders the formatted price, not the enquiry link, when a Service has a price", async () => {
    sources.services = [service("priced", "nail-extensions", { priceCents: 12500 })];
    await renderContent();
    const priced = card("Title priced");
    expect(within(priced).getByText("$125.00")).toBeTruthy();
    expect(within(priced).queryByRole("link", { name: PRICE_ENQUIRY_MESSAGE })).toBeNull();
  });
});
