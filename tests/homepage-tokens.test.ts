import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Guards the homepage design-token rule (design: "Allowed literal values";
 * Requirements 4.5–4.8, 6.1). Homepage components may use design tokens and a
 * small set of structural primitives only. Everything else is rejected:
 * hex/rgb/hsl colours, numeric spacing utilities, negative utilities,
 * arbitrary values that are not var(--…) references, opacity modifiers other
 * than the Foundation hairline `border-espresso/15`, `sm:` prefixes and inline
 * `style` attributes.
 */

const root = process.cwd(); // Vitest runs from the project root.

type Rule = "colour" | "numeric-spacing" | "negative" | "arbitrary" | "opacity" | "sm-prefix" | "style";

/** Utilities whose numeric values come from Tailwind's numeric spacing scale. */
const SPACING_PREFIXES = new Set([
  "p", "px", "py", "pt", "pr", "pb", "pl", "ps", "pe",
  "m", "mx", "my", "mt", "mr", "mb", "ml", "ms", "me",
  "gap", "gap-x", "gap-y", "space-x", "space-y",
  "inset", "inset-x", "inset-y", "top", "right", "bottom", "left", "start", "end",
  "w", "h", "size", "min-w", "min-h", "max-w", "max-h",
  "translate-x", "translate-y", "scroll-m", "scroll-p",
]);

/** The only opacity modifier allowed: the Foundation's hairline colour. */
const ALLOWED_OPACITY = new Set(["border-espresso/15"]);

/** Rule violations in a single class token such as "md:-left-md". */
function checkToken(token: string): Rule[] {
  const rules: Rule[] = [];
  const parts = token.split(":");
  const variants = parts.slice(0, -1);
  const utility = parts[parts.length - 1].replace(/^!/, "");

  if (variants.includes("sm")) rules.push("sm-prefix");
  if (utility.startsWith("-")) rules.push("negative");

  const arbitrary = utility.match(/\[([^\]]*)\]/);
  if (arbitrary && !/^var\(--[\w-]+\)$/.test(arbitrary[1])) rules.push("arbitrary");

  // `0` is a permitted structural primitive (Requirement 4.6), e.g. `left-0`.
  const spacing = utility.match(/^-?([a-z]+(?:-[xy])?)-((?!0$)\d+(?:\.\d+)?|px)$/);
  if (spacing && SPACING_PREFIXES.has(spacing[1])) rules.push("numeric-spacing");

  // A colour opacity modifier: letters immediately before "/digits" (e.g. bg-plum/40).
  // Fractions such as w-2/5 have a digit before the slash and are structural.
  if (/[a-z]\/\d+$/.test(utility) && !ALLOWED_OPACITY.has(utility)) rules.push("opacity");

  return rules;
}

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

/** Source with comments removed (string contents kept), for attribute checks. */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

/** Every violation in one source file, as "rule: detail" strings. */
function checkSource(source: string): Array<{ rule: Rule; detail: string }> {
  const found: Array<{ rule: Rule; detail: string }> = [];
  for (const literal of stringLiterals(source)) {
    for (const colour of literal.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\(/g) ?? []) {
      found.push({ rule: "colour", detail: colour });
    }
    for (const token of literal.split(/\s+/).filter(Boolean)) {
      for (const rule of checkToken(token)) found.push({ rule, detail: token });
    }
  }
  if (/\sstyle\s*=/.test(withoutComments(source))) found.push({ rule: "style", detail: "style=" });
  return found;
}

/** All .ts/.tsx files under `dir`, or none if the directory does not exist. */
function sourceFiles(dir: string): string[] {
  const absolute = resolve(root, dir);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute).flatMap((entry) => {
    const path = join(absolute, entry);
    if (statSync(path).isDirectory()) return sourceFiles(join(dir, entry));
    return /\.tsx?$/.test(entry) ? [path] : [];
  });
}

const files = [...sourceFiles("components/home"), resolve(root, "app/(public)/page.tsx")];
const violations = files.flatMap((file) =>
  checkSource(readFileSync(file, "utf8")).map((violation) => ({
    ...violation,
    file: relative(root, file).replace(/\\/g, "/"),
  })),
);

function report(rule: Rule): string[] {
  return violations.filter((v) => v.rule === rule).map((v) => `${v.file}: ${v.detail}`);
}

describe("the token checker itself", () => {
  it("accepts the structural utilities in the design's allowed list", () => {
    const allowed = [
      "w-full", "h-auto", "block", "w-2/5", "grid", "grid-cols-2", "md:grid-cols-12",
      "md:col-span-7", "md:col-start-8", "col-span-2", "border-t", "lg:border-l",
      "border-hairline", "border-espresso/15", "relative", "absolute", "left-0", "bottom-lg",
      "hidden", "md:block", "text-5xl", "2xl:text-8xl", "tracking-tight", "text-balance",
      "text-center", "md:items-end", "py-xl", "md:py-2xl", "gap-y-lg", "md:gap-x-md",
      "md:pl-xl", "xl:pl-2xl", "mt-sm", "max-w-narrow", "rounded-sm", "text-plum", "bg-champagne",
      "editorial-label", "button-primary", "text-link", "duration-(--motion-duration)",
      "max-w-[var(--container-wide)]",
    ];
    const flagged = allowed.filter((token) => checkToken(token).length > 0);
    expect(flagged, `allowed utilities flagged: ${flagged.join(", ")}`).toEqual([]);
  });

  it("rejects each disallowed form", () => {
    expect(checkToken("p-4")).toContain("numeric-spacing");
    expect(checkToken("md:mt-8")).toContain("numeric-spacing");
    expect(checkToken("gap-x-6")).toContain("numeric-spacing");
    expect(checkToken("w-96")).toContain("numeric-spacing");
    expect(checkToken("-left-md")).toContain("negative");
    expect(checkToken("md:-mt-xl")).toContain("negative");
    expect(checkToken("w-[37px]")).toContain("arbitrary");
    expect(checkToken("bg-plum/40")).toContain("opacity");
    expect(checkToken("sm:text-lg")).toContain("sm-prefix");
    expect(checkSource('const c = "#ffffff";').map((v) => v.rule)).toContain("colour");
    expect(checkSource('const c = "rgb(0 0 0)";').map((v) => v.rule)).toContain("colour");
    expect(checkSource("<div style={{ color: x }} />").map((v) => v.rule)).toContain("style");
  });
});

describe("homepage source files", () => {
  it("scans components/home/ and app/(public)/page.tsx", () => {
    expect(files.some((file) => file.includes(join("components", "home")))).toBe(true);
    expect(files.every((file) => existsSync(file))).toBe(true);
  });

  it("use no hex, rgb() or hsl() colours", () => {
    expect(report("colour")).toEqual([]);
  });

  it("use no numeric spacing utilities", () => {
    expect(report("numeric-spacing")).toEqual([]);
  });

  it("use no negative utilities", () => {
    expect(report("negative")).toEqual([]);
  });

  it("use no arbitrary values other than var(--token) references", () => {
    expect(report("arbitrary")).toEqual([]);
  });

  it("use no opacity modifier other than border-espresso/15", () => {
    expect(report("opacity")).toEqual([]);
  });

  it("use no sm: prefix (not part of the Nail Up breakpoint system)", () => {
    expect(report("sm-prefix")).toEqual([]);
  });

  it("use no inline style attributes", () => {
    expect(report("style")).toEqual([]);
  });
});
