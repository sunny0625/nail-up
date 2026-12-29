import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { businessConfig } from "@/lib/config/business";

/*
 * Source scan of the Feature Spec 03 public-page files (task 19.2;
 * Requirements 1.2, 1.4, 1.9, 1.10, 2.3, 2.7, 2.8, 7.10, 9.4, 9.11, 9.13,
 * 11.3, 12.1, 12.2, 12.4 and 13.11; design: Testing Strategy,
 * `tests/public-pages-tokens.test.ts`).
 *
 * The token and Business_Config rules reuse the semantics of
 * tests/homepage-tokens.test.ts and tests/homepage-content.test.ts; the
 * helpers are copied (importing a test file would run its tests).
 *
 * Limitations. This is a text scan, not a parser. String literals are found
 * by a small tokenizer that skips comments and the `${...}` parts of template
 * literals; code rules run on source with comments removed by regular
 * expressions. It proves only what these files contain: it does not inspect
 * Spec 01/02 files (their own scans cover them), third-party code, generated
 * output, the browser, or values built at runtime.
 */

const root = process.cwd(); // Vitest runs from the project root.

/* ====================================================================== */
/* Scan scope                                                             */
/* ====================================================================== */

const SCANNED_DIRECTORIES = [
  "components/services",
  "components/lookbook",
  "components/love-notes",
  "components/about",
  "components/contact",
  "components/public-pages",
  "lib/content",
  "lib/formatting",
  "lib/validation",
] as const;

/** Spec 02 content files under lib/content/, covered by the homepage scans. */
const EXCLUDED_FILES = new Set(["lib/content/homepage.ts", "lib/content/homepage-images.ts"]);

/** The five Spec 03 route pages. */
const ROUTE_PAGES = ["services", "lookbook", "love-notes", "about", "contact"].map((route) => `app/(public)/${route}/page.tsx`);

/** The only files allowed to be Client Components in this scope (design: Components). */
const ALLOWED_CLIENT_FILES = ["components/lookbook/lookbook-gallery.tsx", "components/contact/contact-form.tsx"] as const;

/** The shared image primitive that implements `preload`, and the one page that uses it. */
const PRELOAD_PRIMITIVE = "components/public-pages/aspect-frame.tsx";
const PRELOAD_USER = "components/about/about-page-content.tsx";

function toRelative(path: string): string {
  return relative(root, path).replace(/\\/g, "/");
}

/** All .ts/.tsx files under `dir` (relative paths), or none if the directory does not exist. */
function sourceFiles(dir: string): string[] {
  const absolute = resolve(root, dir);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute).flatMap((entry) => {
    const path = join(absolute, entry);
    if (statSync(path).isDirectory()) return sourceFiles(join(dir, entry));
    return /\.tsx?$/.test(entry) ? [toRelative(path)] : [];
  });
}

function scopeFiles(): string[] {
  const inDirectories = SCANNED_DIRECTORIES.flatMap((dir) => sourceFiles(dir)).filter((file) => !EXCLUDED_FILES.has(file));
  return [...inDirectories, ...ROUTE_PAGES.filter((page) => existsSync(resolve(root, page)))];
}

type SourceFile = Readonly<{ path: string; source: string }>;

/* ====================================================================== */
/* Helpers copied from tests/homepage-tokens.test.ts                      */
/* ====================================================================== */

/**
 * The text of every string literal in a TypeScript source, comments excluded.
 * Template literals contribute their static text only (`${...}` is skipped).
 */
function stringLiterals(source: string): string[] {
  const literals: string[] = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    const next = source[i + 1];
    if (char === "/" && next === "/") {
      i = source.indexOf("\n", i);
      if (i === -1) break;
    } else if (char === "/" && next === "*") {
      i = source.indexOf("*/", i + 2);
      if (i === -1) break;
      i += 2;
    } else if (char === '"' || char === "'" || char === "`") {
      let text = "";
      let depth = 0;
      i += 1;
      while (i < source.length) {
        const c = source[i];
        if (c === "\\") {
          text += source[i + 1] ?? "";
          i += 2;
          continue;
        }
        if (char === "`" && depth === 0 && c === "$" && source[i + 1] === "{") {
          depth = 1;
          text += " ";
          i += 2;
          continue;
        }
        if (depth > 0) {
          if (c === "{") depth += 1;
          if (c === "}") depth -= 1;
          i += 1;
          continue;
        }
        if (c === char) break;
        text += c;
        i += 1;
      }
      literals.push(text);
      i += 1;
    } else {
      i += 1;
    }
  }
  return literals;
}

/** Source with comments removed (string contents kept), for code checks. */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

/**
 * The utility part of a class token ("md:hover:x" -> "x") and its variants.
 * Colons inside square brackets (an arbitrary property such as
 * `[mask-type:luminance]`) do not separate variants.
 */
function splitToken(token: string): { variants: string[]; utility: string } {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of token) {
    if (char === "[") depth += 1;
    if (char === "]") depth = Math.max(0, depth - 1);
    if (char === ":" && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current);
  return { variants: parts.slice(0, -1), utility: parts[parts.length - 1].replace(/^!/, "") };
}

/** Every whitespace-separated token of every string literal. */
function classTokens(source: string): string[] {
  return stringLiterals(source).flatMap((literal) => literal.split(/\s+/).filter(Boolean));
}

/* ====================================================================== */
/* Rule: allowed token literals                                           */
/* ====================================================================== */

type TokenRule = "colour" | "numeric-spacing" | "negative" | "arbitrary" | "opacity" | "sm-prefix" | "style" | "duration";

/** Utilities whose numeric values come from Tailwind's numeric spacing scale (homepage-tokens.test.ts). */
const SPACING_PREFIXES = new Set([
  "p", "px", "py", "pt", "pr", "pb", "pl", "ps", "pe",
  "m", "mx", "my", "mt", "mr", "mb", "ml", "ms", "me",
  "gap", "gap-x", "gap-y", "space-x", "space-y",
  "inset", "inset-x", "inset-y", "top", "right", "bottom", "left", "start", "end",
  "w", "h", "size", "min-w", "min-h", "max-w", "max-h",
  "translate-x", "translate-y", "scroll-m", "scroll-p",
]);

/** The only opacity modifier allowed: the Foundation's hairline colour (homepage-tokens.test.ts). */
const ALLOWED_OPACITY = new Set(["border-espresso/15"]);

/**
 * The only numeric spacing utilities allowed in this scope: the 44 by 44 CSS px
 * minimum target size required for the approved interactive controls
 * (Requirements 8.7 and 10.6; design: Accessibility Approach, "min-h-11 min-w-11").
 * Exact tokens only: a prefixed form such as `md:min-h-11` is still flagged.
 */
const ALLOWED_TARGET_SIZE_TOKENS = new Set(["min-h-11", "min-w-11"]);

/**
 * Rule violations in a single class token: the homepage rules, plus literal
 * durations, with three narrow adaptations for this scope (each covered by a
 * self-test below):
 * - the spacing prefix may be hyphenated (`min-h`, `max-w`, `scroll-m`). The
 *   homepage pattern `[a-z]+(?:-[xy])?` never matched those prefixes, so
 *   `min-h-12` would have passed; only names in SPACING_PREFIXES count;
 * - "negative" needs a letter after the leading `-`, so a bare `-` (for
 *   example the static text of a template key `${index}-${item}`) is not a utility;
 * - "arbitrary" needs Tailwind's arbitrary shape, `name-[value]` or
 *   `[property:value]`, so CSS selector strings such as `[href],` or
 *   `button:not([disabled]),` are not treated as classes.
 */
function checkToken(token: string): TokenRule[] {
  if (ALLOWED_TARGET_SIZE_TOKENS.has(token)) return [];
  const rules: TokenRule[] = [];
  const { variants, utility } = splitToken(token);

  if (variants.includes("sm")) rules.push("sm-prefix");
  if (/^-[a-z]/.test(utility)) rules.push("negative");

  const arbitrary = utility.match(/^-?[a-z][\w-]*-\[([^\]]+)\]$|^\[([^\]]+)\]$/);
  const arbitraryValue = arbitrary ? (arbitrary[1] ?? arbitrary[2]) : undefined;
  if (arbitraryValue !== undefined && !/^var\(--[\w-]+\)$/.test(arbitraryValue)) rules.push("arbitrary");

  // `0` is a permitted structural primitive, e.g. `left-0`.
  const spacing = utility.match(/^-?([a-z]+(?:-[a-z]+)?)-((?!0$)\d+(?:\.\d+)?|px)$/);
  if (spacing && SPACING_PREFIXES.has(spacing[1])) rules.push("numeric-spacing");

  // A colour opacity modifier: letters immediately before "/digits" (e.g. bg-plum/40).
  if (/[a-z]\/\d+$/.test(utility) && !ALLOWED_OPACITY.has(utility)) rules.push("opacity");

  // Literal durations (design: "never a literal duration"); `duration-(--motion-duration)` passes.
  if (/^(?:duration|delay)-\d+$/.test(utility)) rules.push("duration");

  return rules;
}

function tokenViolations(file: SourceFile): Array<{ rule: TokenRule; detail: string }> {
  const found: Array<{ rule: TokenRule; detail: string }> = [];
  for (const literal of stringLiterals(file.source)) {
    for (const colour of literal.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\(/g) ?? []) {
      found.push({ rule: "colour", detail: colour });
    }
    for (const token of literal.split(/\s+/).filter(Boolean)) {
      for (const rule of checkToken(token)) found.push({ rule, detail: token });
    }
  }
  if (/\sstyle\s*=/.test(withoutComments(file.source))) found.push({ rule: "style", detail: "style=" });
  return found;
}

/* ====================================================================== */
/* Rule: "use client" only in the two allowed files                       */
/* ====================================================================== */

function hasUseClient(source: string): boolean {
  return /^\s*(["'])use client\1/.test(withoutComments(source));
}

function clientDirectiveViolations(file: SourceFile): string[] {
  return hasUseClient(file.source) && !(ALLOWED_CLIENT_FILES as readonly string[]).includes(file.path) ? ['"use client"'] : [];
}

/* ====================================================================== */
/* Rule: components/lookbook/ imports no lib/validation at runtime         */
/* ====================================================================== */

function lookbookValidationImportViolations(file: SourceFile): string[] {
  if (!file.path.startsWith("components/lookbook/")) return [];
  const code = withoutComments(file.source);
  const staticImports = [...code.matchAll(/\bimport\s+([^;]*?)\s+from\s*["']@\/lib\/validation[^"']*["']/g)]
    .filter((match) => !/^type\b/.test(match[1].trim()))
    .map((match) => match[0]);
  const dynamicImports = [...code.matchAll(/\bimport\(\s*["']@\/lib\/validation[^"']*["']\s*\)/g)].map((match) => match[0]);
  const reExports = [...code.matchAll(/\bexport\s+(?!type\b)[^;]*?\s+from\s*["']@\/lib\/validation[^"']*["']/g)].map((match) => match[0]);
  return [...staticImports, ...dynamicImports, ...reExports];
}

/* ====================================================================== */
/* Rule: no hardcoded internal href (links use getRoute())                 */
/* ====================================================================== */

function hardcodedHrefViolations(file: SourceFile): string[] {
  const code = withoutComments(file.source);
  return [...code.matchAll(/\bhref\s*=\s*\{?\s*["'`]\/[^"'`]*["'`]|\bhref\s*:\s*["'`]\/[^"'`]*["'`]/g)].map((match) => match[0]);
}

/* ====================================================================== */
/* Rule: no re-typed Business_Config literal (homepage-content.test.ts)    */
/* ====================================================================== */

const { facts, copy } = businessConfig;
const CONFIRMED_VALUES = [
  facts.name,
  facts.type,
  facts.location,
  facts.whatsappNumber,
  facts.whatsappUrl,
  facts.instagramUrl,
  facts.email,
  ...Object.values(copy),
];

/**
 * Exact (file, full literal) pairs that are approved and kept as they are.
 * An exemption covers only that literal in that file: the same literal
 * elsewhere, or any change to the literal, is still flagged. Every exemption
 * must match, so a stale one fails the scan.
 */
const EXACT_LITERAL_EXEMPTIONS: readonly Readonly<{ file: string; literal: string; reason: string }>[] = [
  {
    file: "app/(public)/lookbook/page.tsx",
    literal:
      "Explore Nail Up's lookbook of nail-extension and nail-art styles in Brampton, Ontario, Canada. Concept artwork is demonstration content, not client work.",
    reason: "approved Lookbook metadata description (task 12.4)",
  },
  {
    file: "lib/formatting/price.ts",
    literal: "Contact Nail Up for pricing.",
    reason: "approved Price_Enquiry_Message wording (task 5.2)",
  },
  {
    file: "lib/validation/service.ts",
    literal: "/book",
    reason: "the design's ServiceSchema `bookingHref: z.literal(\"/book\")`",
  },
];

function exemptionKey(file: string, literal: string): string {
  return `${file}\u0000${literal}`;
}

const EXEMPTION_KEYS = new Set(EXACT_LITERAL_EXEMPTIONS.map((e) => exemptionKey(e.file, e.literal)));

function retypedLiteralViolations(file: SourceFile, usedExemptions: Set<string>): string[] {
  const offences: string[] = [];
  for (const literal of stringLiterals(file.source)) {
    const values = CONFIRMED_VALUES.filter((value) => literal.includes(value));
    // The booking route is short, so it is matched exactly rather than as a substring.
    if (literal === facts.bookingRoute) values.push(facts.bookingRoute);
    if (values.length === 0) continue;
    const key = exemptionKey(file.path, literal);
    if (EXEMPTION_KEYS.has(key)) {
      usedExemptions.add(key);
      continue;
    }
    offences.push(...values.map((value) => `"${value}"`));
  }
  return offences;
}

/* ====================================================================== */
/* Rules: no priority; preload only on the About photo; no innerHTML       */
/* ====================================================================== */

function priorityViolations(file: SourceFile): string[] {
  return [...withoutComments(file.source).matchAll(/\bpriority\b/g)].map((match) => match[0]);
}

function preloadViolations(file: SourceFile): string[] {
  const occurrences = [...withoutComments(file.source).matchAll(/\bpreload\b/g)].length;
  if (occurrences === 0 || file.path === PRELOAD_PRIMITIVE) return [];
  if (file.path === PRELOAD_USER) {
    const asLoadingProp = [...withoutComments(file.source).matchAll(/\bloading="preload"/g)].length;
    return occurrences === 1 && asLoadingProp === 1 ? [] : [`${occurrences} preload occurrence(s)`];
  }
  return [`${occurrences} preload occurrence(s)`];
}

function innerHtmlViolations(file: SourceFile): string[] {
  return [...withoutComments(file.source).matchAll(/dangerouslySetInnerHTML/g)].map((match) => match[0]);
}

/* ====================================================================== */
/* Rule: no CSS order, *-reverse or dense in components/lookbook/          */
/* ====================================================================== */

function lookbookOrderViolations(file: SourceFile): string[] {
  if (!file.path.startsWith("components/lookbook/")) return [];
  return classTokens(file.source).filter((token) => {
    const { utility } = splitToken(token);
    return /^order-/.test(utility) || /-reverse$/.test(utility) || /^grid-flow-(?:row-|col-)?dense$/.test(utility);
  });
}

/* ====================================================================== */
/* Rule: no credentials (whole file text, comments included)               */
/* ====================================================================== */

const CREDENTIAL_PATTERNS: readonly Readonly<{ name: string; pattern: RegExp }>[] = [
  { name: "service-role key name", pattern: /SUPABASE_SERVICE_ROLE_KEY/ },
  { name: "Resend key name", pattern: /RESEND_API_KEY/ },
  { name: "environment variable read", pattern: /\bprocess\.env\b/ },
  { name: "Stripe-style secret", pattern: /\bsk_(?:live|test)_[A-Za-z0-9]{8,}/ },
  { name: "Resend-style key", pattern: /\bre_[A-Za-z0-9]{20,}/ },
  { name: "JWT", pattern: /\beyJ[\w-]{10,}\.[\w-]{10,}\./ },
  { name: "private key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "assigned secret", pattern: /\b(?:api[_-]?key|secret|password|token)\s*[:=]\s*["'][^"'\s]{8,}["']/i },
];

function credentialViolations(file: SourceFile): string[] {
  return CREDENTIAL_PATTERNS.filter(({ pattern }) => pattern.test(file.source)).map(({ name }) => name);
}

/* ====================================================================== */
/* The scan                                                               */
/* ====================================================================== */

type RuleId =
  | TokenRule
  | "use-client"
  | "lookbook-validation-import"
  | "hardcoded-href"
  | "retyped-business-config"
  | "priority"
  | "preload"
  | "inner-html"
  | "lookbook-order"
  | "credentials";

type Violation = Readonly<{ rule: RuleId; file: string; detail: string }>;

function scan(files: readonly SourceFile[]): { violations: Violation[]; usedExemptions: Set<string> } {
  const usedExemptions = new Set<string>();
  const violations: Violation[] = [];
  const add = (rule: RuleId, file: SourceFile, details: string[]) => {
    for (const detail of details) violations.push({ rule, file: file.path, detail });
  };
  for (const file of files) {
    for (const { rule, detail } of tokenViolations(file)) violations.push({ rule, file: file.path, detail });
    add("use-client", file, clientDirectiveViolations(file));
    add("lookbook-validation-import", file, lookbookValidationImportViolations(file));
    add("hardcoded-href", file, hardcodedHrefViolations(file));
    add("retyped-business-config", file, retypedLiteralViolations(file, usedExemptions));
    add("priority", file, priorityViolations(file));
    add("preload", file, preloadViolations(file));
    add("inner-html", file, innerHtmlViolations(file));
    add("lookbook-order", file, lookbookOrderViolations(file));
    add("credentials", file, credentialViolations(file));
  }
  return { violations, usedExemptions };
}

function rulesIn(files: readonly SourceFile[]): RuleId[] {
  return [...new Set(scan(files).violations.map((violation) => violation.rule))];
}

/* ====================================================================== */
/* Self-tests: every rule flags a violation and passes a near miss         */
/* ====================================================================== */

const NEUTRAL = "components/services/sample.tsx";
const LOOKBOOK = "components/lookbook/sample.tsx";

function sample(source: string, path = NEUTRAL): SourceFile[] {
  return [{ path, source }];
}

describe("the public-pages checker itself", () => {
  it("token rules: flags each disallowed form", () => {
    expect(rulesIn(sample('const c = "#c99aa0";'))).toContain("colour");
    expect(rulesIn(sample('const c = "rgb(0 0 0)";'))).toContain("colour");
    expect(rulesIn(sample('<div className="p-4" />'))).toContain("numeric-spacing");
    expect(rulesIn(sample('<div className="md:min-h-11" />'))).toContain("numeric-spacing");
    expect(rulesIn(sample('<div className="min-h-12" />'))).toContain("numeric-spacing");
    expect(rulesIn(sample('<div className="-mt-md" />'))).toContain("negative");
    expect(rulesIn(sample('<div className="w-[37px]" />'))).toContain("arbitrary");
    expect(rulesIn(sample('<div className="duration-[200ms]" />'))).toContain("arbitrary");
    expect(rulesIn(sample('<div className="bg-plum/40" />'))).toContain("opacity");
    expect(rulesIn(sample('<div className="sm:text-lg" />'))).toContain("sm-prefix");
    expect(rulesIn(sample("<div style={{ color: x }} />"))).toContain("style");
    expect(rulesIn(sample('<div className="duration-200" />'))).toContain("duration");
    expect(rulesIn(sample('<div className="hover:delay-75" />'))).toContain("duration");
  });

  it("token rules: passes tokens, durations and target sizes that are allowed", () => {
    const allowed =
      '<div className="min-h-11 min-w-11 w-full h-full left-0 py-xl md:py-2xl gap-x-md max-w-narrow border-espresso/15 text-2xl md:text-4xl underline decoration-1 underline-offset-4 hover:decoration-2 duration-(--motion-duration) ease-(--motion-ease) transition-colors max-w-[var(--container-wide)]" />';
    expect(rulesIn(sample(allowed))).toEqual([]);
    // Copy text is split into words that are not utilities.
    expect(rulesIn(sample('const hint = "10 to 2,000 characters; spaces at the start and end are ignored.";'))).toEqual([]);
    // Comments are not scanned for tokens.
    expect(rulesIn(sample('// className="p-4 #ffffff"\nconst a = 1;'))).toEqual([]);
    // Narrow adaptations: a template key's bare "-", and CSS selector strings, are not utilities.
    expect(rulesIn(sample("<li key={`${index}-${item}`} />"))).toEqual([]);
    expect(rulesIn(sample('const FOCUSABLE = ["a[href]", "[href],", "button:not([disabled]),", \'[tabindex]:not([tabindex="-1"])\'];'))).toEqual([]);
    // ...while real negative and arbitrary utilities, and hyphenated spacing prefixes, are still flagged.
    expect(rulesIn(sample('<div className="md:-left-md" />'))).toContain("negative");
    expect(rulesIn(sample('<div className="[mask-type:luminance]" />'))).toContain("arbitrary");
    expect(rulesIn(sample('<div className="max-w-2 scroll-m-4 gap-x-6" />'))).toContain("numeric-spacing");
  });

  it('"use client": flags it outside the two allowed files and passes them', () => {
    expect(rulesIn(sample('"use client";\nexport const a = 1;'))).toContain("use-client");
    expect(rulesIn(sample("'use client';\nexport const a = 1;"))).toContain("use-client");
    for (const allowedFile of ALLOWED_CLIENT_FILES) {
      expect(rulesIn(sample('"use client";\nexport const a = 1;', allowedFile))).toEqual([]);
    }
    // A mention that is not the directive is not flagged.
    expect(rulesIn(sample('// "use client" is not used here\nexport const a = 1;'))).toEqual([]);
  });

  it("lookbook validation imports: flags runtime imports in components/lookbook/ only", () => {
    expect(rulesIn(sample('import { LookbookItemSchema } from "@/lib/validation/lookbook-item";', LOOKBOOK))).toContain(
      "lookbook-validation-import",
    );
    expect(rulesIn(sample('const m = import("@/lib/validation/shared");', LOOKBOOK))).toContain("lookbook-validation-import");
    expect(rulesIn(sample('export { LookbookCategory } from "@/lib/validation/lookbook-item";', LOOKBOOK))).toContain(
      "lookbook-validation-import",
    );
    expect(rulesIn(sample('import type { LookbookItem } from "@/lib/validation/lookbook-item";', LOOKBOOK))).toEqual([]);
    expect(rulesIn(sample('import { ServiceSchema } from "@/lib/validation/service";', NEUTRAL))).toEqual([]);
  });

  it("hardcoded href: flags literal internal paths and passes getRoute()", () => {
    expect(rulesIn(sample('<a href="/contact">Contact</a>'))).toContain("hardcoded-href");
    expect(rulesIn(sample('<Link href={"/privacy"}>Privacy</Link>'))).toContain("hardcoded-href");
    expect(rulesIn(sample("<Link href={`/book`}>Book</Link>"))).toContain("hardcoded-href");
    expect(rulesIn(sample('const link = { label: "Book", href: "/book" };'))).toContain("hardcoded-href");
    expect(rulesIn(sample('<Link href={getRoute("/contact").path}>Contact</Link>'))).toEqual([]);
    expect(rulesIn(sample('const PATH = "/services";\nconst r = getRoute(PATH);'))).toEqual([]);
    expect(rulesIn(sample("<a href={facts.whatsappUrl}>WhatsApp</a>"))).toEqual([]);
  });

  it("re-typed Business_Config literal: flags confirmed values and passes values read from config", () => {
    expect(rulesIn(sample(`const name = "${facts.name}";`))).toContain("retyped-business-config");
    expect(rulesIn(sample(`const text = "Visit ${facts.location} today";`))).toContain("retyped-business-config");
    expect(rulesIn(sample(`const cta = "${copy.primaryCta}";`))).toContain("retyped-business-config");
    expect(rulesIn(sample(`const route = "${facts.bookingRoute}";`))).toContain("retyped-business-config");
    // Read from Business_Config: the static text does not contain the value.
    expect(rulesIn(sample("const text = `To reach ${facts.name}, use WhatsApp.`;"))).toEqual([]);
    // The booking route is matched exactly, not as a substring.
    expect(rulesIn(sample('const route = "/booking-help";'))).toEqual([]);
  });

  it("exact exemptions: the approved pair passes; the same literal elsewhere and a changed literal fail", () => {
    for (const exemption of EXACT_LITERAL_EXEMPTIONS) {
      const source = `export const value = ${JSON.stringify(exemption.literal)};`;
      const exact = scan(sample(source, exemption.file));
      expect(exact.violations.filter((v) => v.rule === "retyped-business-config"), exemption.reason).toEqual([]);
      expect(exact.usedExemptions.has(exemptionKey(exemption.file, exemption.literal))).toBe(true);

      expect(rulesIn(sample(source, NEUTRAL)), `${exemption.reason} elsewhere`).toContain("retyped-business-config");

      // A changed literal that still re-types a Business_Config value is not covered.
      const changed = `export const value = ${JSON.stringify(`${exemption.literal} ${facts.name}`)};`;
      expect(rulesIn(sample(changed, exemption.file)), `${exemption.reason} changed`).toContain("retyped-business-config");

      // The exemption covers one literal, not the file: another re-typed value there still fails.
      expect(rulesIn(sample(`export const other = "${facts.email}";`, exemption.file))).toContain("retyped-business-config");
    }
  });

  it("priority: flags the prop and passes comments and fetchPriority", () => {
    expect(rulesIn(sample("<Image priority src={src} alt={alt} />"))).toContain("priority");
    expect(rulesIn(sample("// No `priority` prop is used.\nconst a = 1;"))).toEqual([]);
    expect(rulesIn(sample('<Image fetchPriority="high" src={src} alt={alt} />'))).toEqual([]);
  });

  it("preload: only the About photo may use it; the image primitive may implement it", () => {
    expect(rulesIn(sample('<AspectFrame image={i} sizes={s} loading="preload" />'))).toContain("preload");
    expect(rulesIn(sample("<Image preload src={src} alt={alt} />"))).toContain("preload");
    expect(rulesIn(sample('<AspectFrame image={i} sizes={s} loading="preload" />', PRELOAD_USER))).toEqual([]);
    expect(
      rulesIn(sample('<AspectFrame loading="preload" />\n<AspectFrame loading="preload" />', PRELOAD_USER)),
    ).toContain("preload");
    expect(rulesIn(sample("<Image preload src={src} alt={alt} />", PRELOAD_USER))).toContain("preload");
    expect(rulesIn(sample('preload={loading === "preload" ? true : undefined}', PRELOAD_PRIMITIVE))).toEqual([]);
    expect(rulesIn(sample("// Never uses `preload`.\nconst a = 1;"))).toEqual([]);
  });

  it("dangerouslySetInnerHTML: flags it in code and passes a comment", () => {
    expect(rulesIn(sample('<div dangerouslySetInnerHTML={{ __html: "" }} />'))).toContain("inner-html");
    expect(rulesIn(sample("// dangerouslySetInnerHTML is never used.\nconst a = 1;"))).toEqual([]);
  });

  it("lookbook order: flags order, *-reverse and dense in components/lookbook/ only", () => {
    expect(rulesIn(sample('<li className="order-2" />', LOOKBOOK))).toContain("lookbook-order");
    expect(rulesIn(sample('<ul className="md:order-first" />', LOOKBOOK))).toContain("lookbook-order");
    expect(rulesIn(sample('<ul className="flex flex-row-reverse" />', LOOKBOOK))).toContain("lookbook-order");
    expect(rulesIn(sample('<ul className="lg:flex-col-reverse" />', LOOKBOOK))).toContain("lookbook-order");
    expect(rulesIn(sample('<ul className="grid grid-flow-row-dense" />', LOOKBOOK))).toContain("lookbook-order");
    expect(rulesIn(sample('<ul className="columns-1 md:columns-2 lg:columns-3 break-inside-avoid" />', LOOKBOOK))).toEqual([]);
    expect(rulesIn(sample('<ul className="order-2" />', NEUTRAL))).toEqual([]);
  });

  it("credentials: flags each pattern with synthetic placeholders and passes ordinary code", () => {
    const placeholders = [
      "const k = SUPABASE_SERVICE_ROLE_KEY;",
      "const k = RESEND_API_KEY;",
      "const k = process.env.EXAMPLE_ONLY;",
      'const k = "sk_test_EXAMPLEONLY00";',
      'const k = "re_EXAMPLEONLYEXAMPLEONLY00";',
      'const k = "eyJEXAMPLEONLYXX.EXAMPLEONLYXX.signature";',
      "-----BEGIN EXAMPLE PRIVATE KEY-----",
      'const password = "example-only-not-real";',
    ];
    for (const source of placeholders) expect(rulesIn(sample(source)), source).toContain("credentials");
    expect(rulesIn(sample('const hint = "Enter your email address.";\nconst token = splitToken(x);'))).toEqual([]);
  });
});

/* ====================================================================== */
/* The real scan                                                          */
/* ====================================================================== */

const files = scopeFiles();
const realScan = scan(files.map((path) => ({ path, source: readFileSync(resolve(root, path), "utf8") })));

function report(rule: RuleId): string[] {
  return realScan.violations.filter((v) => v.rule === rule).map((v) => `${v.file}: ${v.detail}`);
}

describe("public-pages source files: scope", () => {
  it("scans every scanned directory, the five route pages and the two allowed client files", () => {
    for (const dir of SCANNED_DIRECTORIES) {
      expect(files.some((file) => file.startsWith(`${dir}/`)), `${dir} has files`).toBe(true);
    }
    for (const page of ROUTE_PAGES) expect(files, page).toContain(page);
    for (const client of ALLOWED_CLIENT_FILES) {
      expect(existsSync(resolve(root, client)), `${client} exists`).toBe(true);
      expect(files, client).toContain(client);
    }
    for (const excluded of EXCLUDED_FILES) expect(files).not.toContain(excluded);
  });
});

describe("public-pages source files: rules", () => {
  const TOKEN_RULES: readonly TokenRule[] = [
    "colour",
    "numeric-spacing",
    "negative",
    "arbitrary",
    "opacity",
    "sm-prefix",
    "style",
    "duration",
  ];

  it.each(TOKEN_RULES)("rule %s: no violation", (rule) => {
    expect(report(rule)).toEqual([]);
  });

  it('rule use-client: "use client" only in lookbook-gallery.tsx and contact-form.tsx', () => {
    expect(report("use-client")).toEqual([]);
    const clients = files.filter((path) => hasUseClient(readFileSync(resolve(root, path), "utf8")));
    expect(clients.sort()).toEqual([...ALLOWED_CLIENT_FILES].sort());
  });

  it("rule lookbook-validation-import: components/lookbook/ imports no lib/validation at runtime", () => {
    expect(report("lookbook-validation-import")).toEqual([]);
  });

  it("rule hardcoded-href: every internal link uses getRoute()", () => {
    expect(report("hardcoded-href")).toEqual([]);
  });

  it("rule retyped-business-config: no Business_Config value is re-typed as a literal", () => {
    expect(report("retyped-business-config")).toEqual([]);
  });

  it("rule retyped-business-config: every exact exemption is still used", () => {
    const unused = EXACT_LITERAL_EXEMPTIONS.filter((e) => !realScan.usedExemptions.has(exemptionKey(e.file, e.literal)));
    expect(unused.map((e) => `${e.file}: ${e.literal}`)).toEqual([]);
  });

  it("rule priority: no priority prop", () => {
    expect(report("priority")).toEqual([]);
  });

  it("rule preload: preload only on the About artist photo", () => {
    expect(report("preload")).toEqual([]);
  });

  it("rule inner-html: no dangerouslySetInnerHTML", () => {
    expect(report("inner-html")).toEqual([]);
  });

  it("rule lookbook-order: no CSS order, *-reverse or dense in components/lookbook/", () => {
    expect(report("lookbook-order")).toEqual([]);
  });

  it("rule credentials: no credential or environment value", () => {
    expect(report("credentials")).toEqual([]);
  });
});
