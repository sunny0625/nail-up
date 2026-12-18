import { describe, expect, it } from "vitest";
import { LOOKBOOK_ITEM_RECORDS } from "@/lib/content/sources/lookbook-items";
import { SERVICE_RECORDS } from "@/lib/content/sources/services";

/*
 * Content_Source test for Services and Lookbook items (task 7.4;
 * Requirements 3.4 and 3.6). It applies the D10 unconfirmed-business-fact
 * checks exactly as specified in design.md (Testing Strategy,
 * "Content_Source content checks (D9, D10)") to exactly six display fields:
 * Service `title`, `description`, `image.alt` and LookbookItem `alt`,
 * `image.alt`, `caption`. No other field (ids, categories, image paths or
 * dimensions, bookingHref, flags) is inspected.
 *
 * Limits: pattern matching cannot catch every fabricated price, duration,
 * opening time or address, so manual content review remains necessary.
 */

/* ── D10 patterns, verbatim from design.md ─────────────────────────────────── */

// Prices and currency amounts
const CURRENCY_SYMBOL_AMOUNT = /[$\u00a2\u20ac\u00a3]\s?\d|\d\s?[$\u00a2\u20ac\u00a3]/; // a currency symbol next to a number
const CURRENCY_WORD_AMOUNT = /\b\d+(?:[.,]\d+)?\s?(?:cad|usd|dollars?|cents?)\b|\b(?:cad|usd)\s?\$?\d/i; // a number next to a currency word or code
const PRICE_WITH_AMOUNT = /\b(?:price[ds]?|costs?|fees?)\s*(?:is|are|of|:|from|starting\s+at)?\s*\$?\d/i; // a price word followed by a number
// Service durations
const DURATION_NUMERIC = /\b\d+(?:\.\d+)?\s?(?:(?:-|\u2013|to)\s?\d+(?:\.\d+)?\s?)?(?:min|mins|minutes?|h|hr|hrs|hours?)\b/i; // a number (or range) followed by a time unit
const DURATION_WORDS = /\b(?:half\s+an?|an?|one|two|three|four)\s+(?:hours?|minutes)\b/i; // "an hour", "two hours", "half an hour"; plural "minutes" only
// Opening or business hours
const CLOCK_TIME_AMPM = /\b\d{1,2}(?::[0-5]\d)?\s?(?:a\.?m\.?|p\.?m\.?)(?=[\s.,;)]|$)/i; // "10am", "9 p.m."
const CLOCK_TIME_RANGE = /\b(?:[01]?\d|2[0-3]):[0-5]\d\s?(?:-|\u2013|to|until|till)\s?(?:[01]?\d|2[0-3]):[0-5]\d\b/i; // "10:00 to 18:00"
const DAY = "(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues|tue|wed|thurs|thur|thu|fri|sat|sun)";
const DAY_RANGE = new RegExp(`\\b${DAY}\\s?(?:-|\\u2013|to|through)\\s?${DAY}\\b`, "i"); // "Mon-Fri", "Monday to Saturday"
const OPENING_PHRASE =
  /\b(?:open|opens|opening|closed|closes|closing)\s+(?:hours?|times?|daily|from|at|until|till|\d|on\s+(?:mon|tue|wed|thu|fri|sat|sun))|\b(?:business|opening|store|studio|salon)\s+hours\b|\b24\s?\/\s?7\b/i;
// Street addresses
const STREET_ADDRESS =
  /\b\d+[A-Za-z]?\s+(?:[A-Z][\w'-]*\s+){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Crescent|Cres|Court|Ct|Lane|Ln|Way|Parkway|Pkwy)\b\.?/; // case-sensitive: number, capitalised street name, capitalised street type
const UNIT_OR_BOX = /\b(?:suite|unit|apt|apartment)\s*#?\s*\d+|\bp\.?\s?o\.?\s+box\s+\d+/i;
const POSTAL_CODE = /\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d\b/i; // Canadian postal code

const D10_PATTERNS: Readonly<Record<string, RegExp>> = {
  CURRENCY_SYMBOL_AMOUNT,
  CURRENCY_WORD_AMOUNT,
  PRICE_WITH_AMOUNT,
  DURATION_NUMERIC,
  DURATION_WORDS,
  CLOCK_TIME_AMPM,
  CLOCK_TIME_RANGE,
  DAY_RANGE,
  OPENING_PHRASE,
  STREET_ADDRESS,
  UNIT_OR_BOX,
  POSTAL_CODE,
};

/** Names of the D10 patterns that match `text`. */
function matchingPatterns(text: string): string[] {
  return Object.entries(D10_PATTERNS)
    .filter(([, pattern]) => pattern.test(text))
    .map(([name]) => name);
}

/** Exactly the six display fields in scope, for every real record. */
const DISPLAY_FIELDS = [
  ...SERVICE_RECORDS.flatMap((record) => [
    { label: `Service ${record.id} title`, value: record.title },
    { label: `Service ${record.id} description`, value: record.description },
    { label: `Service ${record.id} image.alt`, value: record.image.alt },
  ]),
  ...LOOKBOOK_ITEM_RECORDS.flatMap((record) => [
    { label: `LookbookItem ${record.id} alt`, value: record.alt },
    { label: `LookbookItem ${record.id} image.alt`, value: record.image.alt },
    ...(record.caption === undefined ? [] : [{ label: `LookbookItem ${record.id} caption`, value: record.caption }]),
  ]),
];

describe("Service and Lookbook Content_Source: D10 checks on display fields", () => {
  it("inspects exactly the six display fields of every real record", () => {
    const captions = LOOKBOOK_ITEM_RECORDS.filter((record) => record.caption !== undefined).length;
    expect(DISPLAY_FIELDS).toHaveLength(SERVICE_RECORDS.length * 3 + LOOKBOOK_ITEM_RECORDS.length * 2 + captions);
  });

  it.each(DISPLAY_FIELDS.map(({ label, value }) => [label, value] as const))(
    "%s matches no D10 pattern",
    (_label, value) => {
      expect(matchingPatterns(value)).toEqual([]);
    },
  );
});

describe("D10 patterns: the documented examples", () => {
  it.each([
    ["From $45", ["CURRENCY_SYMBOL_AMOUNT"]],
    ["45 CAD", ["CURRENCY_WORD_AMOUNT"]],
    ["Price: 60", ["PRICE_WITH_AMOUNT"]],
    ["Costs from 40", ["PRICE_WITH_AMOUNT"]],
    ["90 min", ["DURATION_NUMERIC"]],
    ["1 h 30 min", ["DURATION_NUMERIC"]],
    ["60-90 minutes", ["DURATION_NUMERIC"]],
    ["1.5 hours", ["DURATION_NUMERIC"]],
    ["takes an hour", ["DURATION_WORDS"]],
    ["about two hours", ["DURATION_WORDS"]],
    ["half an hour", ["DURATION_WORDS"]],
    ["Open 10am to 6pm", ["CLOCK_TIME_AMPM", "OPENING_PHRASE"]],
    ["until 9 p.m.", ["CLOCK_TIME_AMPM"]],
    ["10:00 to 18:00", ["CLOCK_TIME_RANGE"]],
    ["Mon-Fri", ["DAY_RANGE"]],
    ["Monday to Saturday", ["DAY_RANGE"]],
    ["Open daily", ["OPENING_PHRASE"]],
    ["Open 10", ["OPENING_PHRASE"]],
    ["Business hours vary", ["OPENING_PHRASE"]],
    ["Open 24/7", ["OPENING_PHRASE"]],
    ["123 Main Street", ["STREET_ADDRESS"]],
    ["45 Queen St E", ["STREET_ADDRESS"]],
    ["8 Ray Lawson Blvd", ["STREET_ADDRESS"]],
    ["Suite 200", ["UNIT_OR_BOX"]],
    ["Unit 5", ["UNIT_OR_BOX"]],
    ["PO Box 12", ["UNIT_OR_BOX"]],
    ["L6T 4B8", ["POSTAL_CODE"]],
  ])("rejects %j through its documented patterns", (text, expected) => {
    expect(matchingPatterns(text)).toEqual(expected);
  });

  it.each([
    "Contact Nail Up for pricing",
    "minimal line and dot",
    "a minimum of fuss",
    "the hour-glass silhouette",
    "a minute detail",
    "an open-ended design",
    "Sunday brunch nails",
    "Saturday sparkle",
    "a 16:10 frame",
    "aspect ratio 4:5",
    "1000 by 1250",
    "1200x1600 artwork",
    "since 2024",
    "2 colour swatches",
    "3 pearls in a row",
    "one nail repair",
    "2 nails the same way",
    "the Main Street look",
    "Street-style chrome",
  ])("accepts %j", (text) => {
    expect(matchingPatterns(text)).toEqual([]);
  });
});
