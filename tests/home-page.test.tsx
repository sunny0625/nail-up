import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HomePage from "@/app/(public)/page";
import { businessConfig } from "@/lib/config/business";
import { getHomepageContent } from "@/lib/content/homepage";

/*
 * Page composition (Task 10; Requirements 1.1-1.4, 1.6, 3.9, 6.6, 7.2, 8.2,
 * 8.5, 9.5): the home page renders the eleven sections in the required order,
 * each labelled by its own heading, with one h1, no shell landmarks, visible
 * content, one non-lazy image, captioned concept artwork, and a safe external
 * Instagram link.
 */

const { facts } = businessConfig;
const content = await getHomepageContent();

/** The eleven section headings in Requirement 1.2 order. */
const expectedHeadings = [
  content.hero.heading, // Hero
  content.brandIntro.heading, // Brand Introduction
  content.signatureArtistry.heading, // Signature Nail Artistry
  content.featuredServices.heading, // Featured Services
  content.yourArt.heading, // Your Art Introduction
  content.howItWorks.heading, // How It Works
  content.meetTheArtist.heading, // Meet The Artist
  content.loveNotes.heading, // The Love Notes
  content.clientCanvas.heading, // Client Canvas
  content.instagramShowcase.heading, // Instagram-Inspired Showcase
  content.bookingCta.heading, // Booking Call-To-Action
];

/** HomePage is an async Server Component: await it, then render the element it returns. */
async function renderHomePage() {
  return render(await HomePage());
}

describe("HomePage composition", () => {
  it("renders eleven sections in the Requirement 1.2 order", async () => {
    const { container } = await renderHomePage();
    const sections = Array.from(container.querySelectorAll("section"));
    expect(sections).toHaveLength(11);
    const headings = sections.map((section) => {
      const id = section.getAttribute("aria-labelledby");
      return id ? (section.querySelector(`#${CSS.escape(id)}`)?.textContent ?? null) : null;
    });
    expect(headings).toEqual(expectedHeadings);
  });

  it("exposes each section as a named region", async () => {
    await renderHomePage();
    const regions = screen.getAllByRole("region");
    expect(regions).toHaveLength(11);
    expectedHeadings.forEach((heading, index) => {
      expect(screen.getByRole("region", { name: heading })).toBe(regions[index]);
    });
  });

  it("labels each section with a heading inside that same section", async () => {
    const { container } = await renderHomePage();
    for (const section of Array.from(container.querySelectorAll("section"))) {
      const id = section.getAttribute("aria-labelledby");
      expect(id, "section needs aria-labelledby").toBeTruthy();
      const heading = section.querySelector(`#${CSS.escape(id as string)}`);
      expect(heading, `heading #${id} must be inside its section`).not.toBeNull();
      expect(heading?.tagName).toMatch(/^H[12]$/);
      expect(container.querySelectorAll(`#${CSS.escape(id as string)}`)).toHaveLength(1);
    }
  });

  it("has exactly one h1, the page headline", async () => {
    await renderHomePage();
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0].textContent).toBe(businessConfig.copy.homepageHeadline);
  });

  it("keeps h3 headings inside Featured Services and How It Works only", async () => {
    const { container } = await renderHomePage();
    const owners = new Set(
      Array.from(container.querySelectorAll("h3")).map(
        (h3) => h3.closest("section")?.querySelector("h2")?.textContent,
      ),
    );
    expect(owners).toEqual(new Set([content.featuredServices.heading, content.howItWorks.heading]));
  });

  it("renders no shell landmark of its own", async () => {
    await renderHomePage();
    for (const role of ["main", "banner", "navigation", "contentinfo"] as const) {
      expect(screen.queryAllByRole(role), `unexpected ${role}`).toHaveLength(0);
    }
  });

  it("gives every section visible text", async () => {
    const { container } = await renderHomePage();
    for (const section of Array.from(container.querySelectorAll("section"))) {
      expect((section.textContent ?? "").trim().length).toBeGreaterThan(0);
      // More than the eyebrow and heading alone.
      expect(section.querySelectorAll("p, li, a, figcaption").length).toBeGreaterThan(1);
    }
  });

  it("makes exactly one image non-lazy and every other image lazy", async () => {
    const { container } = await renderHomePage();
    const images = Array.from(container.querySelectorAll("img"));
    expect(images).toHaveLength(12);
    const eager = images.filter((image) => image.getAttribute("loading") !== "lazy");
    expect(eager.map((image) => image.getAttribute("src"))).toEqual([content.hero.mainImage.src]);
    for (const image of images.filter((candidate) => !eager.includes(candidate))) {
      expect(image.getAttribute("loading")).toBe("lazy");
    }
  });

  it("captions every figure of images as concept artwork", async () => {
    const { container } = await renderHomePage();
    const figures = Array.from(container.querySelectorAll("figure")).filter((figure) =>
      figure.querySelector("img"),
    );
    expect(figures).toHaveLength(4); // Hero, Signature Artistry, Client Canvas, Instagram showcase
    for (const figure of figures) {
      const caption = figure.querySelector(":scope > figcaption");
      expect(caption, "figure of images needs a direct <figcaption>").not.toBeNull();
      expect(caption?.textContent).toContain("Concept artwork");
    }
  });

  it("uses descriptive alt text on every image, none claiming real work", async () => {
    const { container } = await renderHomePage();
    for (const image of Array.from(container.querySelectorAll("img"))) {
      expect(image.getAttribute("alt") ?? "").toMatch(/^Concept artwork: .{10,}/);
    }
  });

  it("renders the Instagram link as a safe external link with a matching accessible name", async () => {
    await renderHomePage();
    const link = screen.getByRole("link", { name: /^Follow Nail Up on Instagram/ });
    const visibleText = (link.textContent ?? "").trim();
    const accessibleName = link.getAttribute("aria-label") ?? visibleText;
    expect(link.getAttribute("href")).toBe(facts.instagramUrl);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link.getAttribute("rel")).toContain("noreferrer");
    expect(accessibleName.startsWith(visibleText)).toBe(true);
    expect(accessibleName).toContain("opens in a new tab");
  });

  it("links the booking calls to action to the booking route", async () => {
    await renderHomePage();
    const bookLinks = screen.getAllByRole("link", { name: businessConfig.copy.primaryCta });
    expect(bookLinks).toHaveLength(2); // Hero and the closing Booking section
    for (const link of bookLinks) expect(link.getAttribute("href")).toBe(facts.bookingRoute);
  });

  it("does not make the concept tiles links", async () => {
    await renderHomePage();
    const section = screen.getByRole("region", { name: content.instagramShowcase.heading });
    const links = within(section).getAllByRole("link");
    expect(links).toHaveLength(1); // only the profile link
  });
});
