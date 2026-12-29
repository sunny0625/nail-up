import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it } from "vitest";
import { ContactFormSchema } from "@/lib/validation/contact-form";

/*
 * Example tests for ContactFormSchema (task 17.1; Requirements 8.11 and 13.5).
 * They pin the boundaries and confirm, against the installed Zod, that trim()
 * runs before the length bounds and that the trimmed email is what is checked.
 * Property 25 is added to this file by task 17.2.
 *
 * The values below are test fixtures only, not business facts. Lengths are
 * built with String.prototype.repeat so the expected count is visible in code.
 */

/** Padding of leading and trailing whitespace (spaces, a tab and a newline). */
const PAD_START = "  \t ";
const PAD_END = " \n  ";

function padded(value: string): string {
  return `${PAD_START}${value}${PAD_END}`;
}

const VALID = {
  name: "Fixture Name",
  email: "fixture@example.com",
  message: "A fixture message.",
} as const;

type Field = keyof typeof VALID;

function parse(overrides: Partial<Record<Field, string>>) {
  return ContactFormSchema.safeParse({ ...VALID, ...overrides });
}

/** The issue messages the schema reports for `field` (empty when it passes). */
function messagesFor(overrides: Partial<Record<Field, string>>, field: Field): string[] {
  const result = parse(overrides);
  if (result.success) return [];
  return result.error.issues.filter((issue) => issue.path[0] === field).map((issue) => issue.message);
}

describe("ContactFormSchema: baseline", () => {
  it("accepts a valid record and returns the trimmed values", () => {
    const result = parse({ name: padded(VALID.name), email: padded(VALID.email), message: padded(VALID.message) });
    expect(result.success).toBe(true);
    expect(result.data).toEqual(VALID);
  });

  it("leaves internal whitespace untouched", () => {
    const result = parse({ name: "  Fixture   Name  ", message: "  two   spaces  inside  " });
    expect(result.success).toBe(true);
    expect(result.data?.name).toBe("Fixture   Name");
    expect(result.data?.message).toBe("two   spaces  inside");
  });
});

describe("ContactFormSchema: name (trim, then 1 to 100)", () => {
  it("accepts a single character, even when padded", () => {
    expect(parse({ name: "a" }).success).toBe(true);
    expect(parse({ name: padded("a") }).success).toBe(true);
  });

  it("accepts exactly 100 characters", () => {
    expect(parse({ name: "n".repeat(100) }).success).toBe(true);
  });

  it("accepts 100 characters padded with spaces, so the bound measures the trimmed value", () => {
    const name = `   ${"n".repeat(100)}   `;
    expect(name.length).toBe(106);
    expect(parse({ name }).success).toBe(true);
  });

  it("rejects 101 characters, with or without padding", () => {
    expect(messagesFor({ name: "n".repeat(101) }, "name")).toEqual(["Name must be 100 characters or fewer."]);
    expect(messagesFor({ name: padded("n".repeat(101)) }, "name")).toEqual(["Name must be 100 characters or fewer."]);
  });

  it("rejects an empty name", () => {
    expect(messagesFor({ name: "" }, "name")).toEqual(["Enter your name."]);
  });

  it("rejects a whitespace-only name, so the bound measures the trimmed value", () => {
    expect(messagesFor({ name: "     " }, "name")).toEqual(["Enter your name."]);
    expect(messagesFor({ name: PAD_START + PAD_END }, "name")).toEqual(["Enter your name."]);
  });
});

describe("ContactFormSchema: email (trim, then a valid address)", () => {
  it("accepts a valid address", () => {
    expect(parse({ email: VALID.email }).success).toBe(true);
  });

  it("accepts a valid address padded with whitespace and returns it trimmed", () => {
    const result = parse({ email: padded(VALID.email) });
    expect(result.success).toBe(true);
    expect(result.data?.email).toBe(VALID.email);
  });

  it("rejects an empty email", () => {
    expect(messagesFor({ email: "" }, "email")).toEqual(["Enter a valid email address."]);
  });

  it("rejects a whitespace-only email", () => {
    expect(messagesFor({ email: "     " }, "email")).toEqual(["Enter a valid email address."]);
    expect(messagesFor({ email: PAD_START + PAD_END }, "email")).toEqual(["Enter a valid email address."]);
  });
});

describe("ContactFormSchema: message (trim, then 10 to 2,000)", () => {
  it("accepts exactly 10 trimmed characters, with or without padding", () => {
    expect(parse({ message: "m".repeat(10) }).success).toBe(true);
    expect(parse({ message: padded("m".repeat(10)) }).success).toBe(true);
  });

  it("accepts exactly 2,000 trimmed characters, with or without padding", () => {
    expect(parse({ message: "m".repeat(2000) }).success).toBe(true);
    expect(parse({ message: padded("m".repeat(2000)) }).success).toBe(true);
  });

  it("rejects 9 trimmed characters, even when padding makes the raw string longer than 10", () => {
    const message = padded("m".repeat(9));
    expect(message.length).toBeGreaterThan(10);
    expect(messagesFor({ message }, "message")).toEqual(["Message must be at least 10 characters."]);
    expect(messagesFor({ message: "m".repeat(9) }, "message")).toEqual(["Message must be at least 10 characters."]);
  });

  it("rejects 2,001 trimmed characters, with or without padding", () => {
    expect(messagesFor({ message: "m".repeat(2001) }, "message")).toEqual([
      "Message must be 2,000 characters or fewer.",
    ]);
    expect(messagesFor({ message: padded("m".repeat(2001)) }, "message")).toEqual([
      "Message must be 2,000 characters or fewer.",
    ]);
  });

  it("rejects a whitespace-only message", () => {
    expect(messagesFor({ message: " ".repeat(20) }, "message")).toEqual(["Message must be at least 10 characters."]);
  });
});

describe("ContactFormSchema: per-field errors", () => {
  it("reports one message for each failing field and none for passing fields", () => {
    const result = ContactFormSchema.safeParse({ name: " ", email: "", message: "short" });
    expect(result.success).toBe(false);
    const byField = Object.fromEntries((result.error?.issues ?? []).map((issue) => [issue.path[0], issue.message]));
    expect(byField).toEqual({
      name: "Enter your name.",
      email: "Enter a valid email address.",
      message: "Message must be at least 10 characters.",
    });
    expect(messagesFor({ email: "" }, "name")).toEqual([]);
    expect(messagesFor({ email: "" }, "message")).toEqual([]);
  });
});

/*
 * Property 25 generators (task 17.2). Each generated email carries a `valid`
 * tag that says which generator produced it, so the reference predicate never
 * re-implements an email grammar: "valid" means "drawn from the valid-email
 * generator", as the design specifies.
 */

/** Whitespace that String.prototype.trim removes, ASCII and Unicode. */
const WHITESPACE = [" ", "\t", "\n", "\r", "\v", "\f", "\u00a0", "\u2003", "\u2028", "\u3000", "\ufeff"] as const;

/** Leading or trailing whitespace padding, possibly empty. */
const paddingArb = fc.string({ unit: fc.constantFrom(...WHITESPACE), maxLength: 4 });

/** Single UTF-16 code unit characters that are not whitespace, so each counts as exactly 1. */
const EDGE_CHARS = ["a", "Z", "7", "\u00e9", "!", "-", "'", ".", ","] as const;
const edgeCharArb = fc.constantFrom(...EDGE_CHARS);
/** Interior characters: the edge characters plus internal whitespace, which trim() leaves alone. */
const innerCharArb = fc.constantFrom(...EDGE_CHARS, " ", "\t");

/**
 * Text whose trimmed length is exactly `length`: non-whitespace first and last
 * characters around an interior that may contain whitespace. The predicate
 * still measures the trimmed length itself; this only steers the distribution.
 */
function textOfTrimmedLength(length: number): Arbitrary<string> {
  if (length === 0) return fc.constant("");
  if (length === 1) return edgeCharArb;
  return fc
    .tuple(edgeCharArb, fc.string({ unit: innerCharArb, minLength: length - 2, maxLength: length - 2 }), edgeCharArb)
    .map(([first, middle, last]) => `${first}${middle}${last}`);
}

/** Padded text with a trimmed length drawn uniformly from 0 to `max`, or from the boundary values. */
function paddedTextArb(max: number, boundaries: readonly number[]): Arbitrary<string> {
  return fc
    .oneof(fc.integer({ min: 0, max }), fc.constantFrom(...boundaries))
    .chain(textOfTrimmedLength)
    .chain((core) => fc.tuple(paddingArb, paddingArb).map(([start, end]) => `${start}${core}${end}`));
}

/** Names: trimmed length 0 to 150, with padding (length 0 plus padding is whitespace-only). */
const nameArb = paddedTextArb(150, [0, 1, 2, 99, 100, 101]);
/** Messages: trimmed length 0 to 2,100, with padding. */
const messageArb = paddedTextArb(2100, [0, 9, 10, 11, 1999, 2000, 2001]);

/*
 * The valid-email generator. Built strictly inside the pattern of the
 * installed Zod 4.6.7 default email check: dot-separated local segments of
 * letters, digits, "_", "+" and "-", "@", one or two alphanumeric domain
 * labels, then a letters-only top-level domain of 2 to 6 characters.
 */
const ALNUM = "abcxyzABCXYZ0189".split("");
const localSegmentArb = fc.string({ unit: fc.constantFrom(...ALNUM, "_", "+", "-"), minLength: 1, maxLength: 8 });
const localPartArb = fc.array(localSegmentArb, { minLength: 1, maxLength: 3 }).map((segments) => segments.join("."));
const domainArb = fc
  .array(fc.string({ unit: fc.constantFrom(...ALNUM), minLength: 1, maxLength: 8 }), { minLength: 1, maxLength: 2 })
  .map((labels) => labels.join("."));
const topLevelDomainArb = fc.string({ unit: fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz".split("")), minLength: 2, maxLength: 6 });

type TaggedEmail = Readonly<{ value: string; valid: boolean }>;

const validEmailArb: Arbitrary<TaggedEmail> = fc
  .tuple(paddingArb, localPartArb, domainArb, topLevelDomainArb, paddingArb)
  .map(([start, local, domain, tld, end]) => ({ value: `${start}${local}@${domain}.${tld}${end}`, valid: true }));

/** The fixed list of known-invalid strings from the design. Padding them gives the whitespace-only cases. */
const INVALID_EMAILS = ["", "a", "a@", "@b.com", "a b@c.com"] as const;

const invalidEmailArb: Arbitrary<TaggedEmail> = fc
  .tuple(paddingArb, fc.constantFrom(...INVALID_EMAILS), paddingArb)
  .map(([start, core, end]) => ({ value: `${start}${core}${end}`, valid: false }));

const emailArb = fc.oneof({ arbitrary: validEmailArb, weight: 3 }, { arbitrary: invalidEmailArb, weight: 1 });

type ContactCase = Readonly<{ name: string; email: TaggedEmail; message: string }>;

const contactCaseArb: Arbitrary<ContactCase> = fc.record({ name: nameArb, email: emailArb, message: messageArb });

/** The independent reference predicate: String.prototype.trim().length bounds and the email generator tag. */
function referenceAccepts({ name, email, message }: ContactCase): boolean {
  const nameLength = name.trim().length;
  const messageLength = message.trim().length;
  return nameLength >= 1 && nameLength <= 100 && email.valid && messageLength >= 10 && messageLength <= 2000;
}

const OK: ContactCase = {
  name: "Fixture Name",
  email: { value: "fixture@example.com", valid: true },
  message: "A fixture message.",
};

/** Cases that must always run: every boundary and every entry of the fixed invalid list. */
const PROPERTY_25_EXAMPLES: [ContactCase][] = [
  [OK],
  [{ ...OK, name: "" }],
  [{ ...OK, name: " \t\u00a0 " }],
  [{ ...OK, name: " a " }],
  [{ ...OK, name: ` ${"n".repeat(100)} ` }],
  [{ ...OK, name: ` ${"n".repeat(101)} ` }],
  [{ ...OK, message: ` ${"m".repeat(9)}\n` }],
  [{ ...OK, message: ` ${"m".repeat(10)}\n` }],
  [{ ...OK, message: ` ${"m".repeat(2000)}\n` }],
  [{ ...OK, message: ` ${"m".repeat(2001)}\n` }],
  [{ ...OK, message: " ".repeat(20) }],
  [{ ...OK, email: { value: " \u3000fixture@example.com\n", valid: true } }],
  [{ ...OK, email: { value: "   ", valid: false } }],
  ...INVALID_EMAILS.map((value): [ContactCase] => [{ ...OK, email: { value, valid: false } }]),
];

describe("ContactFormSchema properties", () => {
  // Feature: nail-up-public-pages, Property 25: Contact_Form validation matches the trim-then-bound rule exactly
  it("Property 25: safeParse succeeds exactly when the trimmed lengths are in bounds and the email is from the valid generator", () => {
    const property = fc.property(contactCaseArb, (contactCase) => {
      const result = ContactFormSchema.safeParse({
        name: contactCase.name,
        email: contactCase.email.value,
        message: contactCase.message,
      });
      expect(result.success).toBe(referenceAccepts(contactCase));
    });

    // 1. The randomized runs: exactly 100 generated cases.
    fc.assert(property, { numRuns: 100 });
    // 2. The deterministic examples only. fast-check counts examples inside `numRuns`, so
    //    `numRuns` equal to the number of examples runs every example and no random case.
    fc.assert(property, { numRuns: PROPERTY_25_EXAMPLES.length, examples: PROPERTY_25_EXAMPLES });
  });
});
