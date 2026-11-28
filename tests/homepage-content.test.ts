import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { businessConfig } from "@/lib/config/business";
import { TEMPORARY_DEVELOPMENT_COPY, getHomepageContent } from "@/lib/content/homepage";
import * as registry from "@/lib/content/homepage-images";
import type { HomepageContent, InternalLink } from "@/types/homepage";

/*
 * Guards homepage content integrity (Task 5.2): confirmed values come from
 * Business_Config by reference, unconfirmed facts are never rendered, every
 * temporary development string lives in TEMPORARY_DEVELOPMENT_COPY, and the
 * image alt text matches the marked table in docs/IMAGE_MANIFEST.md.
 */

const root = process.cwd(); // Vitest runs from the project root.
const { copy, facts, routes } = businessConfig;
const content: HomepageContent = await getHomepageContent();

/** Every string value anywhere inside `value`. */
function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(allStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

/** Every InternalLink-shaped object (label + href, no accessibleLabel) inside `value`. */
function internalLinks(value: unknown): InternalLink[] {
  if (Array.isArray(value)) return value.flatMap(internalLinks);
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const own =
    typeof record.href === "string" && typeof record.label === "string" && !("accessibleLabel" in record)
      ? [record as unknown as InternalLink]
      : [];
  return [...own, ...Object.values(record).flatMap(internalLinks)];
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

/** All .ts/.tsx files under `dir`, or none if the directory does not exist yet. */
function sourceFiles(dir: string): string[] {
  const absolute = resolve(root, dir);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute).flatMap((entry) => {
    const path = join(absolute, entry);
    if (statSync(path).isDirectory()) return sourceFiles(join(dir, entry));
    return /\.tsx?$/.test(entry) ? [path] : [];
  });
}

describe("routes and Business_Config values", () => {
  it("uses only Business_Config route paths for every internal link", () => {
    const routePaths = new Set(routes.map((route) => route.path));
    const links = internalLinks(content);
    expect(links.length).toBeGreaterThan(0);
    const unknown = links.filter((link) => !routePaths.has(link.href)).map((link) => link.href);
    expect(unknown, `hrefs not in Business_Config: ${unknown.join(", ")}`).toEqual([]);
  });

  it("uses the Business_Config values verbatim for the Hero", () => {
    const { hero } = content;
    expect(hero.heading).toBe(copy.homepageHeadline);
    expect(hero.supportingStatement).toBe(copy.supportingStatement);
    expect(hero.eyebrow).toBe(facts.location);
    expect(hero.primaryCta.label).toBe(copy.primaryCta);
    expect(hero.primaryCta.label).toBe("BOOK YOUR SET");
    expect(hero.primaryCta.href).toBe(facts.bookingRoute);
    expect(hero.secondaryCta.label).toBe(copy.secondaryCta);
    expect(hero.secondaryCta.href).toBe("/lookbook");
  });

  it("uses the Business_Config values verbatim for every other CTA and confirmed copy", () => {
    expect(content.brandIntro.heading).toBe(copy.tagline);
    expect(content.brandIntro.facts).toEqual([facts.name, facts.type, facts.location]);
    expect(content.signatureArtistry.cta.label).toBe(copy.secondaryCta);
    expect(content.yourArt.heading).toBe(copy.yourArtHeading);
    expect(content.yourArt.supportingText).toBe(copy.yourArtSupporting);
    expect(content.yourArt.cta.label).toBe(copy.communityCta);
    expect(content.clientCanvas.cta.label).toBe(copy.communityCta);
    expect(content.bookingCta.cta.label).toBe(copy.primaryCta);
    expect(content.bookingCta.cta.href).toBe(facts.bookingRoute);
    expect(content.instagramShowcase.profileLink.href).toBe(facts.instagramUrl);
  });
});

describe("unconfirmed facts and temporary content", () => {
  it("shows the Meet The Artist statement as awaiting business confirmation", () => {
    expect(content.meetTheArtist.statement).toContain("awaiting business confirmation");
  });

  it("keeps both service categories as demonstration items with a visible notice", () => {
    const { categories, notice } = content.featuredServices;
    expect(categories.map((category) => category.name)).toEqual(["Nail Extensions", "Custom Nail Art"]);
    expect(categories.every((category) => category.status === "demonstration")).toBe(true);
    if (categories.some((category) => category.status === "demonstration")) {
      expect(notice, "a demonstration category needs a visible notice").toBeDefined();
      expect(notice?.title).toBe("Demonstration");
    }
  });

  it("has at least three How It Works steps, the review-before-confirmation step and the Draft process notice", () => {
    const { steps, notice } = content.howItWorks;
    expect(steps.length).toBeGreaterThanOrEqual(3);
    const reviewStep = steps.find(
      (step) =>
        step.description.includes("reviews every request") &&
        step.description.includes("confirmed only once"),
    );
    expect(reviewStep, "a step must say requests are reviewed before confirmation").toBeDefined();
    expect(notice.title).toBe("Draft process");
  });

  it("contains no price, duration, rating or instant-confirmation wording", () => {
    const patterns: ReadonlyArray<readonly [RegExp, string]> = [
      [/\$/, "dollar sign"],
      [/\bCAD\b/, "currency"],
      [/\d+\s?min/i, "duration"],
      [/★/, "star rating"],
      [/instant/i, "instant confirmation"],
    ];
    const hits = allStrings(content).flatMap((text) =>
      patterns.filter(([pattern]) => pattern.test(text)).map(([, reason]) => `${reason}: "${text}"`),
    );
    expect(hits, hits.join("\n")).toEqual([]);
  });

  it("takes every temporary development string from TEMPORARY_DEVELOPMENT_COPY", () => {
    const temporary = TEMPORARY_DEVELOPMENT_COPY;
    expect(content.hero.notice).toBe(temporary.heroCaption);
    expect(content.signatureArtistry.notice).toBe(temporary.signatureArtistryCaption);
    expect(content.clientCanvas.notice).toBe(temporary.clientCanvasCaption);
    expect(content.instagramShowcase.notice).toBe(temporary.instagramShowcaseCaption);
    expect(content.featuredServices.notice).toBe(temporary.servicesNotice);
    expect(content.featuredServices.pendingLine).toBe(temporary.servicesPendingLine);
    expect(content.howItWorks.notice).toBe(temporary.draftProcessNotice);
    expect(content.meetTheArtist.statement).toBe(temporary.artistProfileStatement);
  });

  it("has no temporary development wording outside the TEMPORARY_DEVELOPMENT_COPY block", () => {
    const source = readFileSync(resolve(root, "lib/content/homepage.ts"), "utf8");
    const start = source.indexOf("export const TEMPORARY_DEVELOPMENT_COPY");
    const end = source.indexOf("\n};", start);
    expect(start, "TEMPORARY_DEVELOPMENT_COPY block not found").toBeGreaterThan(-1);
    expect(end, "end of TEMPORARY_DEVELOPMENT_COPY block not found").toBeGreaterThan(start);
    const outside = source.slice(0, start) + source.slice(end + 3);
    const markers = [
      /awaiting business confirmation/i,
      /concept artwork/i,
      /\bdemonstration\b/i,
      /draft process/i,
      /coming soon/i,
      /not client work/i,
      /not instagram posts/i,
    ];
    // The bare "demonstration" status value is a type literal, not visible wording.
    const found = stringLiterals(outside).filter(
      (literal) => literal !== "demonstration" && markers.some((marker) => marker.test(literal)),
    );
    expect(found, `temporary wording outside the block: ${found.join(" | ")}`).toEqual([]);
  });
});

describe("images and alt text", () => {
  const images = Object.values(registry);

  it("gives every content image a non-empty alt text beginning \"Concept artwork:\"", () => {
    for (const image of images) {
      expect(image.kind).toBe("content");
      expect(image.alt.length, `${image.src} has an empty alt`).toBeGreaterThan("Concept artwork:".length);
      expect(image.alt.startsWith("Concept artwork:"), `${image.src} alt must begin "Concept artwork:"`).toBe(true);
    }
  });

  it("uses only registry images in the homepage content", () => {
    const registrySources = new Set(images.map((image) => image.src));
    const contentSources = allStrings(content).filter((text) => text.startsWith("/images/"));
    expect(contentSources.length).toBe(12);
    expect(contentSources.filter((src) => !registrySources.has(src))).toEqual([]);
  });

  it("matches the marked \"Homepage concept artwork\" table in docs/IMAGE_MANIFEST.md", () => {
    const manifest = readFileSync(resolve(root, "docs/IMAGE_MANIFEST.md"), "utf8");
    const startMarker = "<!-- homepage-concept-artwork:start -->";
    const endMarker = "<!-- homepage-concept-artwork:end -->";
    const start = manifest.indexOf(startMarker);
    const end = manifest.indexOf(endMarker);
    if (start === -1 || end === -1 || end < start) {
      throw new Error(`Manifest markers missing or out of order: expected ${startMarker} … ${endMarker}`);
    }

    const tableLines = manifest
      .slice(start + startMarker.length, end)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith("|"));
    const dataLines = tableLines.slice(2); // skip the header and separator rows

    const rows = new Map<string, { size: string; alt: string }>();
    for (const line of dataLines) {
      const cells = line.replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
      if (cells.length !== 4) {
        throw new Error(`Manifest row must have exactly 4 cells, found ${cells.length}: ${line}`);
      }
      const [file, folder, size, alt] = cells;
      rows.set(`${folder}${file}`, { size, alt });
    }

    expect(rows.size, "manifest table must have one row per registry image").toBe(images.length);
    for (const image of images) {
      const key = image.src.replace(/^\/images\//, "");
      const row = rows.get(key);
      expect(row, `manifest has no row for ${key}`).toBeDefined();
      expect(row?.size, `manifest size differs for ${key}`).toBe(`${image.width}×${image.height}`);
      expect(row?.alt, `manifest alt text differs for ${key}`).toBe(image.alt);
    }
  });
});

describe("no duplicated confirmed values in homepage source", () => {
  it("has no Business_Config value as a string literal in components/home/ or lib/content/", () => {
    const confirmed = [
      facts.name,
      facts.type,
      facts.location,
      facts.whatsappNumber,
      facts.whatsappUrl,
      facts.instagramUrl,
      facts.email,
      ...Object.values(copy),
    ];
    const files = [...sourceFiles("components/home"), ...sourceFiles("lib/content")];
    expect(files.length).toBeGreaterThan(0);

    const offences = files.flatMap((file) =>
      stringLiterals(readFileSync(file, "utf8")).flatMap((literal) => {
        const values = confirmed.filter((value) => literal.includes(value));
        // The booking route is short, so it is matched exactly rather than as a substring.
        if (literal === facts.bookingRoute) values.push(facts.bookingRoute);
        return values.map((value) => `${file.replace(root, "")}: "${value}"`);
      }),
    );
    expect(offences, `confirmed values re-typed as literals:\n${offences.join("\n")}`).toEqual([]);
  });
});
