import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ContactPage from "@/app/(public)/contact/page";

/*
 * Contact_Channels and the facts shown on the Contact page (Feature Spec 03,
 * task 17.10; Requirements 8.1 to 8.9, 8.20 and 13.7).
 *
 * Scope: the Contact route component (`app/(public)/contact/page.tsx`: the
 * PageHeader and the Contact page content), client-rendered with RTL, so the
 * hydration gate is true and no demonstration notice is shown. The static
 * fallback paragraph is therefore absent and each channel link appears once.
 * The shared site header and footer are outside this test, so it does not
 * verify the complete rendered document.
 *
 * Expected values are literals from Requirements 8.1 to 8.4 and the approved
 * copy, not values read from Business_Config.
 *
 * The 44 px checks are class presence only (jsdom computes no layout); the
 * rendered size is measured in Manual QA 7(c) (task 21.3).
 */

const WHATSAPP_URL = "https://wa.me/16473347600";
const EMAIL = "prabhvirdi3011@gmail.com";
const MAILTO = `mailto:${EMAIL}`;
const INSTAGRAM_URL = "https://www.instagram.com/nailup_/";
const PHONE = "+1-6473347600";
const LOCATION = "Brampton, Ontario, Canada";
const NAME = "Nail Up";
const PRIVACY_PATH = "/privacy";
const ADDRESS_HOURS_NOTE = "The studio address and opening hours are awaiting business confirmation.";

/* D10 patterns (design.md, "D10 — Unconfirmed business facts"), verbatim. */
// Prices and currency amounts
const CURRENCY_SYMBOL_AMOUNT = /[$\u00a2\u20ac\u00a3]\s?\d|\d\s?[$\u00a2\u20ac\u00a3]/;
const CURRENCY_WORD_AMOUNT = /\b\d+(?:[.,]\d+)?\s?(?:cad|usd|dollars?|cents?)\b|\b(?:cad|usd)\s?\$?\d/i;
const PRICE_WITH_AMOUNT = /\b(?:price[ds]?|costs?|fees?)\s*(?:is|are|of|:|from|starting\s+at)?\s*\$?\d/i;
// Opening or business hours
const CLOCK_TIME_AMPM = /\b\d{1,2}(?::[0-5]\d)?\s?(?:a\.?m\.?|p\.?m\.?)(?=[\s.,;)]|$)/i;
const CLOCK_TIME_RANGE = /\b(?:[01]?\d|2[0-3]):[0-5]\d\s?(?:-|\u2013|to|until|till)\s?(?:[01]?\d|2[0-3]):[0-5]\d\b/i;
const DAY = "(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues|tue|wed|thurs|thur|thu|fri|sat|sun)";
const DAY_RANGE = new RegExp(`\\b${DAY}\\s?(?:-|\\u2013|to|through)\\s?${DAY}\\b`, "i");
const OPENING_PHRASE = /\b(?:open|opens|opening|closed|closes|closing)\s+(?:hours?|times?|daily|from|at|until|till|\d|on\s+(?:mon|tue|wed|thu|fri|sat|sun))|\b(?:business|opening|store|studio|salon)\s+hours\b|\b24\s?\/\s?7\b/i;
// Street addresses
const STREET_ADDRESS = /\b\d+[A-Za-z]?\s+(?:[A-Z][\w'-]*\s+){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Crescent|Cres|Court|Ct|Lane|Ln|Way|Parkway|Pkwy)\b\.?/;
const UNIT_OR_BOX = /\b(?:suite|unit|apt|apartment)\s*#?\s*\d+|\bp\.?\s?o\.?\s+box\s+\d+/i;
const POSTAL_CODE = /\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d\b/i;

/* D9 rating patterns (design.md, "D9 — Testimonial authenticity protection"), verbatim. */
const STAR_SYMBOL = /[\u2605\u2606\u2B50\u2729-\u272F]/u;
const NUMERIC_RATING = /(?<![\d/.])\b(?:10|\d(?:\.\d)?)\s*(?:\/\s*(?:5|10)|out\s+of\s+(?:5|10))\b(?![/\d])/i;
const STAR_RATING_ADJECTIVE = /\b(?:[1-5](?:\.\d)?|one|two|three|four|five)[- ]star\b/i;
const STAR_RATING_END = /\b(?:[1-5](?:\.\d)?|one|two|three|four|five)\s+stars\s*(?:[!.]\s*)?$/i;
const RATING_WORD = /\b(?:rated|rating|ratings)\b/i;
/** The review-count pattern approved for Property 20. */
const REVIEW_COUNT = /\b\d[\d,]*\s+(?:reviews?|ratings?)\b/i;

/** Approved artist-detail terms. */
const ARTIST_DETAIL = [/\bartist/i, /\bbiography\b/i, /\bbio\b/i, /qualif/i, /award/i, /certif/i, /years?\s+of\s+experience/i];

const ADDRESS_PATTERNS = { STREET_ADDRESS, UNIT_OR_BOX, POSTAL_CODE };
const HOURS_PATTERNS = { CLOCK_TIME_AMPM, CLOCK_TIME_RANGE, DAY_RANGE, OPENING_PHRASE };
const PRICE_PATTERNS = { CURRENCY_SYMBOL_AMOUNT, CURRENCY_WORD_AMOUNT, PRICE_WITH_AMOUNT };
const RATING_PATTERNS = { STAR_SYMBOL, NUMERIC_RATING, STAR_RATING_ADJECTIVE, STAR_RATING_END, RATING_WORD, REVIEW_COUNT };

function renderPage() {
  return render(<ContactPage />);
}

/**
 * The page text with each text node separated by one space, so word-boundary
 * patterns see the gaps that `textContent` would remove between elements.
 * Nothing else is changed.
 */
function pageText(container: HTMLElement): string {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) parts.push(node.textContent ?? "");
  return parts.join(" ");
}

function occurrences(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

function expectNoMatch(text: string, patterns: Record<string, RegExp>) {
  for (const [label, pattern] of Object.entries(patterns)) expect(text, label).not.toMatch(pattern);
}

describe("Contact_Channel links (client-rendered, no notice)", () => {
  it("WhatsApp: exact destination, new tab, rel and accessible name", () => {
    const { container } = renderPage();
    expect(container.querySelectorAll(`a[href="${WHATSAPP_URL}"]`)).toHaveLength(1);
    const link = screen.getByRole("link", { name: "WhatsApp (opens in a new tab)" });
    expect(link.getAttribute("href")).toBe(WHATSAPP_URL);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.textContent).toBe("WhatsApp");
  });

  it("email: exact mailto destination, no target and no new-tab or external label", () => {
    const { container } = renderPage();
    expect(container.querySelectorAll(`a[href="${MAILTO}"]`)).toHaveLength(1);
    const link = screen.getByRole("link", { name: EMAIL });
    expect(link.getAttribute("href")).toBe(MAILTO);
    expect(link.hasAttribute("target")).toBe(false);
    expect(link.hasAttribute("rel")).toBe(false);
    expect(link.hasAttribute("aria-label")).toBe(false);
    expect(link.textContent).toBe(EMAIL);
  });

  it("Instagram: exact destination with no tracking parameters, new tab, rel and accessible name", () => {
    const { container } = renderPage();
    expect(container.querySelectorAll(`a[href="${INSTAGRAM_URL}"]`)).toHaveLength(1);
    const link = screen.getByRole("link", { name: "Instagram (opens in a new tab)" });
    const href = link.getAttribute("href") ?? "";
    expect(href).toBe(INSTAGRAM_URL);
    expect(href).not.toMatch(/[?#]/);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.textContent).toBe("Instagram");
  });

  it("only the WhatsApp and Instagram links carry new-tab wording", () => {
    renderPage();
    const newTab = screen
      .getAllByRole("link")
      .filter((link) => (link.getAttribute("aria-label") ?? link.textContent ?? "").toLowerCase().includes("new tab"));
    expect(newTab.map((link) => link.getAttribute("href"))).toEqual([WHATSAPP_URL, INSTAGRAM_URL]);
  });

  it("renders the Privacy policy link once", () => {
    const { container } = renderPage();
    expect(container.querySelectorAll(`a[href="${PRIVACY_PATH}"]`)).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Privacy policy" }).getAttribute("href")).toBe(PRIVACY_PATH);
  });

  it("carries the 44 by 44 CSS px minimum-size classes on every channel link and the Privacy policy link (class presence only)", () => {
    const { container } = renderPage();
    const targets = [WHATSAPP_URL, MAILTO, INSTAGRAM_URL, PRIVACY_PATH].map((href) =>
      container.querySelector(`a[href="${href}"]`),
    );
    for (const link of targets) {
      expect(link, "link rendered").not.toBeNull();
      expect(link?.classList.contains("min-h-11"), `${link?.getAttribute("href")} min-h-11`).toBe(true);
      expect(link?.classList.contains("min-w-11"), `${link?.getAttribute("href")} min-w-11`).toBe(true);
    }
  });
});

describe("Contact page facts", () => {
  it("displays the name, location, phone number, email and Instagram URL (Requirement 8.1)", () => {
    const { container } = renderPage();
    expect(pageText(container)).toContain(NAME);
    expect(screen.getByText(LOCATION).textContent).toBe(LOCATION);
    expect(screen.getByText(PHONE).textContent).toBe(PHONE);
    expect(screen.getByText(EMAIL).textContent).toBe(EMAIL);
  });

  it("displays the Instagram URL as visible text, exactly, with no tracking parameters or trailing punctuation", () => {
    renderPage();
    const urlText = screen.getByText(INSTAGRAM_URL);
    expect(urlText.tagName).not.toBe("A");
    expect(urlText.textContent).toBe(INSTAGRAM_URL);
    expect(urlText.textContent).not.toMatch(/[?#]|[.,;:!)]$/);
  });

  it("shows the approved address and opening hours note exactly once", () => {
    const { container } = renderPage();
    expect(occurrences(pageText(container), ADDRESS_HOURS_NOTE)).toBe(1);
  });
});

describe("Contact page: no invented address, map, hours, prices, artist details or ratings", () => {
  it("has no street address, unit or postal code", () => {
    const { container } = renderPage();
    expectNoMatch(pageText(container), ADDRESS_PATTERNS);
  });

  it("has no opening hours, apart from the approved note, which is removed verbatim before the check", () => {
    const { container } = renderPage();
    const text = pageText(container);
    expect(occurrences(text, ADDRESS_HOURS_NOTE)).toBe(1);
    expectNoMatch(text.replace(ADDRESS_HOURS_NOTE, ""), HOURS_PATTERNS);
  });

  it("has no map markup, map link or map wording", () => {
    const { container } = renderPage();
    expect(container.querySelector("iframe")).toBeNull();
    for (const link of container.querySelectorAll("a[href]")) {
      expect(link.getAttribute("href"), "map link").not.toMatch(/maps\.|\/maps/i);
    }
    expect(pageText(container)).not.toMatch(/\bmaps?\b/i);
  });

  it("has no price or currency amount", () => {
    const { container } = renderPage();
    expectNoMatch(pageText(container), PRICE_PATTERNS);
  });

  it("has no artist details", () => {
    const { container } = renderPage();
    const text = pageText(container);
    for (const pattern of ARTIST_DETAIL) expect(text, String(pattern)).not.toMatch(pattern);
  });

  it("has no rating, score or review count", () => {
    const { container } = renderPage();
    expectNoMatch(pageText(container), RATING_PATTERNS);
    // STAR_RATING_END is anchored at the end, so it is also applied to each element's own text.
    for (const element of container.querySelectorAll("*")) {
      expect(element.textContent ?? "", "STAR_RATING_END in an element").not.toMatch(STAR_RATING_END);
    }
  });
});
