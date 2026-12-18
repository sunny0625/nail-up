import { describe, expect, it } from "vitest";
import { TESTIMONIAL_RECORDS } from "@/lib/content/sources/testimonials";

/*
 * Content_Source test for Testimonials (task 7.4; Requirements 6.9, 6.10,
 * 6.11, 6.12, 6.16, 12.5 and 13.8). It applies the D9 testimonial
 * authenticity checks and the D10 unconfirmed-business-fact checks exactly
 * as specified in design.md (Testing Strategy, "Content_Source content
 * checks (D9, D10)"), to the `quote` and `attribution` fields only.
 *
 * Scope: this is source-data coverage. It covers 6.10 and 6.12 only in part
 * (the attribution and quote text the page will show); the rendered Love
 * Notes page is covered by its own page and property tests.
 *
 * Limits: pattern matching cannot catch every implied endorsement or
 * fabricated fact, so manual content review remains necessary. The D9 rules
 * are scoped to today's demonstration-only source; if genuine testimonials
 * are introduced, the first-person and endorsement checks must be reviewed
 * for those records without weakening the demonstration checks.
 */

/* ── D9 patterns, verbatim from design.md ──────────────────────────────────── */

// Personal first-person singular language
const FIRST_PERSON_I = /\bI\b(?!\.e\.)/; // case-sensitive capital "I" (also I'm, I've, I'd); lowercase "i.e." is not matched
const FIRST_PERSON_OTHER = /\b(?:me|my|mine|myself)\b/i; // whole words only
// Honorifics and client-style signatures
const HONORIFIC = /\b(?:Mr|Mrs|Ms|Mx|Miss|Dr)\.?\s+[A-Z][a-z]/; // case-sensitive: a capitalised honorific followed by a capitalised name
const SIGNATURE = /(?:^|\s)(?:[\u2014\u2013]|--)\s*[A-Z][\p{L}'\u2019-]+(?:\s+[A-Z][\p{L}'\u2019.-]*)?\s*$/u; // em dash, en dash or "--", then one or two capitalised words, at the very end
// Contact details
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const HANDLE = /(?:^|[\s(])@[A-Za-z0-9_.]+/;
const URL = /\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|ca|net|org|io|co)\b/i;
// Ratings
const STAR_SYMBOL = /[\u2605\u2606\u2B50\u2729-\u272F]/u;
const NUMERIC_RATING = /(?<![\d/.])\b(?:10|\d(?:\.\d)?)\s*(?:\/\s*(?:5|10)|out\s+of\s+(?:5|10))\b(?![/\d])/i; // "5/5", "10/10", "4.5 out of 5"; not part of a longer date or number
const STAR_RATING_ADJECTIVE = /\b(?:[1-5](?:\.\d)?|one|two|three|four|five)[- ]star\b/i; // "5-star", "five star" (singular, used as a rating)
const STAR_RATING_END = /\b(?:[1-5](?:\.\d)?|one|two|three|four|five)\s+stars\s*(?:[!.]\s*)?$/i; // "Five stars!" ending the quote
const RATING_WORD = /\b(?:rated|rating|ratings)\b/i;
// Endorsement claims
const RECOMMENDATION =
  /\b(?:highly|totally|definitely|would|must)\s+recommend\b|\brecommend(?:s|ed)?\s+(?:her|him|them|this\s+(?:studio|salon|place)|nail\s+up)\b/i;
const SUPERLATIVE_PRAISE =
  /\bbest\s+(?:nail\s+(?:tech|technician|artist|salon|studio)|salon|studio|artist|service|experience)\b|\bbest\s+nails?\s+(?:ever|in\s+town|around)\b/i;
const LOVE_PRAISE =
  /\b(?:love[ds]?|loving|obsessed\s+with)\s+(?:it|them|my|her|the\s+(?:result|results|set|nails)|this\s+(?:set|look|studio|salon|place)|these\s+(?:nails|sets|looks))\b/i;

/** Every D9 pattern; all are applied to `quote`. */
const D9_QUOTE_PATTERNS: Readonly<Record<string, RegExp>> = {
  FIRST_PERSON_I,
  FIRST_PERSON_OTHER,
  HONORIFIC,
  SIGNATURE,
  EMAIL,
  HANDLE,
  URL,
  STAR_SYMBOL,
  NUMERIC_RATING,
  STAR_RATING_ADJECTIVE,
  STAR_RATING_END,
  RATING_WORD,
  RECOMMENDATION,
  SUPERLATIVE_PRAISE,
  LOVE_PRAISE,
};

/** The D9 patterns also applied to `attribution`. */
const D9_ATTRIBUTION_PATTERNS: Readonly<Record<string, RegExp>> = { HONORIFIC, SIGNATURE };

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

/** Names of the patterns in `patterns` that match `text`. */
function matchingPatterns(patterns: Readonly<Record<string, RegExp>>, text: string): string[] {
  return Object.entries(patterns)
    .filter(([, pattern]) => pattern.test(text))
    .map(([name]) => name);
}

/** The two fields D9 and D10 inspect, for every real record. */
const FIELDS = TESTIMONIAL_RECORDS.flatMap((record) => [
  { id: record.id, field: "quote", value: record.quote },
  { id: record.id, field: "attribution", value: record.attribution },
]);

describe("Testimonial Content_Source: authenticity", () => {
  it("contains zero genuine testimonials", () => {
    expect(TESTIMONIAL_RECORDS.filter((record) => record.authenticity === "genuine")).toEqual([]);
  });

  it.each(TESTIMONIAL_RECORDS.map((record) => [record.id, record] as const))(
    "%s has the exact Demonstration_Attribution",
    (_id, record) => {
      expect(record.attribution).toBe("Demonstration Client");
    },
  );

  it.each(TESTIMONIAL_RECORDS.map((record) => [record.id, record] as const))(
    "%s quote starts with the exact demonstration prefix",
    (_id, record) => {
      expect(record.quote.startsWith("Demonstration placeholder: ")).toBe(true);
    },
  );
});

describe("Testimonial Content_Source: D9 and D10 checks on quote and attribution", () => {
  it("inspects exactly the quote and attribution of every record", () => {
    expect(FIELDS).toHaveLength(TESTIMONIAL_RECORDS.length * 2);
  });

  it.each(TESTIMONIAL_RECORDS.map((record) => [record.id, record.quote] as const))(
    "%s quote matches no D9 pattern",
    (_id, quote) => {
      expect(matchingPatterns(D9_QUOTE_PATTERNS, quote)).toEqual([]);
    },
  );

  it.each(TESTIMONIAL_RECORDS.map((record) => [record.id, record.attribution] as const))(
    "%s attribution matches neither HONORIFIC nor SIGNATURE",
    (_id, attribution) => {
      expect(matchingPatterns(D9_ATTRIBUTION_PATTERNS, attribution)).toEqual([]);
    },
  );

  it.each(FIELDS.map(({ id, field, value }) => [`${id}.${field}`, value] as const))(
    "%s matches no D10 pattern",
    (_label, value) => {
      expect(matchingPatterns(D10_PATTERNS, value)).toEqual([]);
    },
  );
});

describe("D9 patterns: the documented examples", () => {
  it.each([
    ["I loved my nails", ["FIRST_PERSON_I", "FIRST_PERSON_OTHER", "LOVE_PRAISE"]],
    ["I'm so happy", ["FIRST_PERSON_I"]],
    ["My set was gorgeous", ["FIRST_PERSON_OTHER"]],
    ["It made me smile", ["FIRST_PERSON_OTHER"]],
    ["Thanks so much \u2014 Sarah", ["SIGNATURE"]],
    ["Lovely work -- Priya K.", ["SIGNATURE"]],
    ["Mrs Patel was thrilled", ["HONORIFIC"]],
    ["Book via jane@example.com", ["EMAIL", "URL"]],
    ["Follow @nailfan", ["HANDLE"]],
    ["See https://example.com", ["URL"]],
    ["Visit www.example.ca", ["URL"]],
    ["\u2605\u2605\u2605\u2605\u2605", ["STAR_SYMBOL"]],
    ["5/5", ["NUMERIC_RATING"]],
    ["10/10", ["NUMERIC_RATING"]],
    ["Rated 4.5 out of 5", ["NUMERIC_RATING", "RATING_WORD"]],
    ["5-star service", ["STAR_RATING_ADJECTIVE"]],
    ["a five star studio", ["STAR_RATING_ADJECTIVE"]],
    ["Five stars!", ["STAR_RATING_END"]],
    ["Great rating", ["RATING_WORD"]],
    ["Highly recommend", ["RECOMMENDATION"]],
    ["Would recommend this studio", ["RECOMMENDATION"]],
    ["Best nail artist in town", ["SUPERLATIVE_PRAISE"]],
    ["Best nails ever", ["SUPERLATIVE_PRAISE"]],
    ["Love it!", ["LOVE_PRAISE"]],
    ["Loved the results", ["LOVE_PRAISE"]],
    ["Love this set", ["LOVE_PRAISE"]],
    ["Obsessed with these nails", ["LOVE_PRAISE"]],
  ])("rejects %j through its documented patterns", (text, expected) => {
    expect(matchingPatterns(D9_QUOTE_PATTERNS, text)).toEqual(expected);
  });

  it.each([
    "Demonstration placeholder: designs you will love",
    "Demonstration placeholder: designs you will love this season",
    "Demonstration placeholder: shapes, i.e. almond or coffin",
    "Demonstration placeholder: nails for meetings",
    "Demonstration placeholder: don't miss the lookbook",
    "Demonstration placeholder: Dr. pepper-red tones",
    "Demonstration placeholder: shapes such as almond - French",
    "Demonstration placeholder: a starry chrome concept",
    "Demonstration placeholder: a design with two stars painted on",
    "Demonstration placeholder: the best nail shape for you",
    "Demonstration placeholder: we recommend booking ahead",
    "Demonstration placeholder: a scheduling note for 3/5/2025",
    "Demonstration placeholder: ratios such as 4:5",
    "Demonstration Client",
  ])("accepts %j", (text) => {
    expect(matchingPatterns(D9_QUOTE_PATTERNS, text)).toEqual([]);
  });
});
