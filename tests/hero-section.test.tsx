import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HeroSection } from "@/components/home/hero-section";
import { businessConfig } from "@/lib/config/business";
import { getHomepageContent } from "@/lib/content/homepage";

/*
 * Requirement 10.3: the Hero renders the confirmed headline and a
 * "BOOK YOUR SET" call to action linking to /book. Also covers the secondary
 * CTA, the preloaded main image and the concept-artwork caption.
 */

const { copy } = businessConfig;
const { hero } = await getHomepageContent();

describe("HeroSection", () => {
  it("renders the confirmed headline as the only h1", () => {
    render(<HeroSection content={hero} />);
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toBe(copy.homepageHeadline);
  });

  it("labels the section with its heading", () => {
    render(<HeroSection content={hero} />);
    const section = screen.getByRole("region", { name: copy.homepageHeadline });
    expect(section.tagName).toBe("SECTION");
  });

  it("links the primary CTA to /book", () => {
    render(<HeroSection content={hero} />);
    const link = screen.getByRole("link", { name: copy.primaryCta });
    expect(link.getAttribute("href")).toBe("/book");
  });

  it("links the secondary CTA to /lookbook", () => {
    render(<HeroSection content={hero} />);
    const link = screen.getByRole("link", { name: copy.secondaryCta });
    expect(link.getAttribute("href")).toBe("/lookbook");
  });

  it("does not lazy-load the main image, and gives it its registry alt text and size", () => {
    render(<HeroSection content={hero} />);
    const image = screen.getByRole("img", { name: hero.mainImage.alt });
    expect(image.getAttribute("src")).toBe(hero.mainImage.src);
    expect(image.getAttribute("loading")).not.toBe("lazy");
    expect(image.getAttribute("width")).toBe(String(hero.mainImage.width));
    expect(image.getAttribute("height")).toBe(String(hero.mainImage.height));
  });

  it("lazy-loads the accent image", () => {
    render(<HeroSection content={hero} />);
    if (hero.accentImage.kind !== "content") throw new Error("accent image is expected to be a content image");
    const accent = screen.getByRole("img", { name: hero.accentImage.alt });
    expect(accent.getAttribute("loading")).toBe("lazy");
  });

  it("captions the artwork as concept artwork", () => {
    const { container } = render(<HeroSection content={hero} />);
    const figure = container.querySelector("figure");
    expect(figure).not.toBeNull();
    const caption = figure?.querySelector(":scope > figcaption");
    expect(caption, "the figure needs a direct <figcaption>").not.toBeNull();
    expect(caption?.textContent).toContain("Concept artwork");
    expect(within(figure as HTMLElement).getAllByRole("img")).toHaveLength(2);
  });
});
