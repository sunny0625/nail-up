import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AboutPageContent } from "@/components/about/about-page-content";

/*
 * Structural example tests for the About page content (task 15.3; Requirements
 * 7.1, 7.3, 7.6, 7.8 and 13.9). Nothing is mocked: the real `getArtistProfile()`
 * and `getServices()` read the real Content_Source, whose Artist_Profile record
 * has every field absent and no photograph. The expected copy is written out
 * here from the approved wording, not imported from the components under test.
 *
 * Not covered here: the photo-present case (Property 24, task 15.4 onwards) and
 * generated Artist_Profile and Service inputs (Properties 22 and 23).
 */

const AWAITING = "Awaiting business confirmation";
const SECTION_HEADINGS = ["Artist introduction", "Philosophy", "Specialties", "Studio experience"];
const LOCATION = "Brampton, Ontario, Canada";

/** The seven absent Artist_Profile fields: their section and label, in page order. */
const ABSENT_FIELDS: readonly (readonly [section: string, label: string])[] = [
  ["Artist introduction", "Name"],
  ["Artist introduction", "Biography"],
  ["Artist introduction", "Qualifications"],
  ["Artist introduction", "Awards"],
  ["Artist introduction", "Years of experience"],
  ["Philosophy", "Philosophy"],
  ["Studio experience", "Studio experience"],
];

/*
 * Street-address and opening-hours patterns of the approved D10 checks (design:
 * "Content_Source content checks (D9, D10)"), written out here.
 */
const DAY = "(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues|tue|wed|thurs|thur|thu|fri|sat|sun)";
const ADDRESS_AND_HOURS_PATTERNS: readonly RegExp[] = [
  /\b\d+[A-Za-z]?\s+(?:[A-Z][\w'-]*\s+){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Crescent|Cres|Court|Ct|Lane|Ln|Way|Parkway|Pkwy)\b\.?/, // STREET_ADDRESS
  /\b(?:suite|unit|apt|apartment)\s*#?\s*\d+|\bp\.?\s?o\.?\s+box\s+\d+/i, // UNIT_OR_BOX
  /\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d\b/i, // POSTAL_CODE
  /\b\d{1,2}(?::[0-5]\d)?\s?(?:a\.?m\.?|p\.?m\.?)(?=[\s.,;)]|$)/i, // CLOCK_TIME_AMPM
  /\b(?:[01]?\d|2[0-3]):[0-5]\d\s?(?:-|\u2013|to|until|till)\s?(?:[01]?\d|2[0-3]):[0-5]\d\b/i, // CLOCK_TIME_RANGE
  new RegExp(`\\b${DAY}\\s?(?:-|\\u2013|to|through)\\s?${DAY}\\b`, "i"), // DAY_RANGE
  /\b(?:open|opens|opening|closed|closes|closing)\s+(?:hours?|times?|daily|from|at|until|till|\d|on\s+(?:mon|tue|wed|thu|fri|sat|sun))|\b(?:business|opening|store|studio|salon)\s+hours\b|\b24\s?\/\s?7\b/i, // OPENING_PHRASE
];

/** Renders the async Server Component the way the page does. */
async function renderContent() {
  return render(await AboutPageContent());
}

/** The section (landmark region) named by its heading. */
function section(name: string): HTMLElement {
  return screen.getByRole("region", { name });
}

/** The definition that belongs to the term `label` inside `container`. */
function definitionFor(container: HTMLElement, label: string): HTMLElement {
  const terms = within(container).getAllByRole("term").filter((element) => element.textContent === label);
  expect(terms, `exactly one "${label}" label`).toHaveLength(1);
  const definition = terms[0].nextElementSibling;
  expect(definition?.tagName, `"${label}" is followed by its definition`).toBe("DD");
  return definition as HTMLElement;
}

describe("About page content: sections (Requirement 7.1)", () => {
  it("renders the four sections, each named by its heading, in the required order", async () => {
    await renderContent();

    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(SECTION_HEADINGS);

    // Each section is a region whose accessible name is its heading, in the same order.
    for (const name of SECTION_HEADINGS) expect(section(name)).toBeTruthy();
    const regionHeadings = screen
      .getAllByRole("region")
      .map((region) => within(region).getByRole("heading", { level: 2 }).textContent);
    expect(regionHeadings).toEqual(SECTION_HEADINGS);
  });
});

describe("About page content: absent Artist_Profile fields (Requirements 7.3, 13.9)", () => {
  it.each(ABSENT_FIELDS)("%s: the %s field shows its label and the awaiting-confirmation text", async (sectionName, label) => {
    await renderContent();
    expect(definitionFor(section(sectionName), label).textContent).toBe(AWAITING);
  });

  it("uses the same wording for all seven absent fields and labels them in order", async () => {
    await renderContent();
    const terms = screen.getAllByRole("term").map((term) => term.textContent);
    expect(terms).toEqual([...ABSENT_FIELDS.map(([, label]) => label), "Location"]);
    expect(screen.getAllByText(AWAITING)).toHaveLength(7);
  });

  it("renders absent qualifications and awards as ordinary fields, with no empty list or list heading", async () => {
    await renderContent();
    const introduction = section("Artist introduction");

    for (const label of ["Qualifications", "Awards"]) {
      const definition = definitionFor(introduction, label);
      expect(within(definition).queryAllByRole("list"), `${label} has no list`).toHaveLength(0);
      expect(screen.queryByRole("heading", { name: label }), `${label} is not a heading`).toBeNull();
    }

    // The artist introduction holds no list at all, and the page holds no empty list.
    expect(within(introduction).queryAllByRole("list")).toHaveLength(0);
    for (const list of screen.queryAllByRole("list")) {
      expect(within(list).queryAllByRole("listitem").length, "no empty list").toBeGreaterThan(0);
    }
  });
});

describe("About page content: location (Requirement 7.6)", () => {
  it("shows the configured location in Studio experience", async () => {
    await renderContent();
    expect(definitionFor(section("Studio experience"), "Location").textContent).toBe(LOCATION);
  });

  it("introduces no street address and no opening hours", async () => {
    const { container } = await renderContent();
    const text = container.textContent ?? "";
    for (const pattern of ADDRESS_AND_HOURS_PATTERNS) {
      expect(pattern.test(text), `no match for ${pattern}`).toBe(false);
    }
  });
});

describe("About page content: links (Requirement 7.8)", () => {
  it("links to booking with the approved label and to the Contact page", async () => {
    await renderContent();
    expect(screen.getByRole("link", { name: "BOOK YOUR SET" }).getAttribute("href")).toBe("/book");
    expect(screen.getByRole("link", { name: "Contact Nail Up" }).getAttribute("href")).toBe("/contact");
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });
});

describe("About page content: no photograph (Requirement 7.7)", () => {
  it("renders no image and emits no image preload while the profile has no photograph", async () => {
    const { container } = await renderContent();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(document.head.querySelectorAll('link[rel="preload"][as="image"]')).toHaveLength(0);
  });
});
