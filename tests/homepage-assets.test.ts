import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as registry from "@/lib/content/homepage-images";

/*
 * Guards the homepage concept artwork (design: "SVG content rules").
 * Each SVG must be inert static artwork: an allowed set of elements, no
 * scripts, styles, links or external references, and only the eight brand
 * colours declared in app/globals.css.
 */

const root = process.cwd(); // Vitest runs from the project root.
const images = Object.values(registry);

const MAX_FILE_BYTES = 10 * 1024;
const MAX_TOTAL_BYTES = 80 * 1024;
const SVG_NAMESPACE = 'xmlns="http://www.w3.org/2000/svg"';

const ALLOWED_ELEMENTS = new Set([
  "svg",
  "g",
  "defs",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
]);

/** Each forbidden pattern with the reason reported when it matches. */
const FORBIDDEN: ReadonlyArray<readonly [RegExp, string]> = [
  [/<\s*script/i, "<script> element"],
  [/<\s*style/i, "<style> element"],
  [/<\s*foreignObject/i, "<foreignObject> element"],
  [/<\s*image\b/i, "<image> element"],
  [/<\s*use\b/i, "<use> element"],
  [/<\s*a[\s>]/i, "<a> element"],
  [/<\s*text\b/i, "<text> element"],
  [/\son[a-z]+\s*=/i, "event-handler attribute"],
  [/\bhref\s*=/i, "href or xlink:href attribute"],
  [/\sstyle\s*=/i, "inline style attribute"],
  [/data:/i, "data: URL"],
  [/@import/i, "@import"],
  [/<!DOCTYPE|<!ENTITY/i, "DOCTYPE or ENTITY declaration"],
];

/** The eight brand colours, read from the @theme block so the two cannot drift. */
function brandColours(): Set<string> {
  const css = readFileSync(resolve(root, "app/globals.css"), "utf8");
  const names = ["ivory", "cream", "rose", "blush", "espresso", "plum", "champagne", "chrome"];
  const colours = names.map((name) => {
    const match = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`));
    if (!match) throw new Error(`Brand colour --color-${name} not found in app/globals.css`);
    return match[1];
  });
  return new Set(colours);
}

const BRAND = brandColours();

function readSvg(src: string): string {
  return readFileSync(resolve(root, "public", src.replace(/^\//, "")), "utf8");
}

describe("homepage image registry", () => {
  it("holds the twelve concept artworks", () => {
    expect(images).toHaveLength(12);
  });

  it("reads all eight brand colours from globals.css", () => {
    expect(BRAND.size).toBe(8);
  });
});

describe.each(images.map((image) => [image.src, image] as const))("%s", (src, image) => {
  it("exists under public/", () => {
    expect(existsSync(resolve(root, "public", src.replace(/^\//, "")))).toBe(true);
  });

  it("has a root <svg> whose width, height and viewBox match the registry", () => {
    const svg = readSvg(src).trimStart();
    expect(svg.startsWith("<svg"), "file must start with the <svg> root element").toBe(true);
    const rootTag = svg.slice(0, svg.indexOf(">") + 1);
    expect(rootTag).toContain(SVG_NAMESPACE);
    expect(rootTag).toContain(`viewBox="0 0 ${image.width} ${image.height}"`);
    expect(rootTag).toContain(`width="${image.width}"`);
    expect(rootTag).toContain(`height="${image.height}"`);
  });

  it("uses only allowed elements", () => {
    const names = [...readSvg(src).matchAll(/<([A-Za-z][\w:.-]*)/g)].map((match) => match[1]);
    const disallowed = names.filter((name) => !ALLOWED_ELEMENTS.has(name));
    expect(disallowed, `disallowed elements: ${disallowed.join(", ")}`).toEqual([]);
  });

  it("contains no forbidden content", () => {
    const svg = readSvg(src);
    const found = FORBIDDEN.filter(([pattern]) => pattern.test(svg)).map(([, reason]) => reason);
    expect(found, `forbidden content: ${found.join(", ")}`).toEqual([]);
  });

  it("references only the SVG namespace and internal url(#id) fragments", () => {
    const svg = readSvg(src);
    const external = svg.replace(SVG_NAMESPACE, "").match(/https?:/gi) ?? [];
    expect(external, "external URL found").toEqual([]);
    const urls = svg.match(/url\([^)]*\)/g) ?? [];
    const badUrls = urls.filter((url) => !/^url\(#[A-Za-z][\w-]*\)$/.test(url));
    expect(badUrls, `non-fragment url(): ${badUrls.join(", ")}`).toEqual([]);
  });

  it("uses only brand colours, none or url(#id) for fill, stroke and stop-color", () => {
    const values = [...readSvg(src).matchAll(/(?<![\w-])(fill|stroke|stop-color)\s*=\s*"([^"]*)"/g)];
    const offBrand = values
      .map((match) => `${match[1]}="${match[2]}"`)
      .filter((attr) => {
        const value = attr.slice(attr.indexOf('"') + 1, -1);
        return !(BRAND.has(value) || value === "none" || /^url\(#[A-Za-z][\w-]*\)$/.test(value));
      });
    expect(offBrand, `non-brand colours: ${offBrand.join(", ")}`).toEqual([]);
  });

  it("uses numeric values between 0 and 1 for every opacity attribute", () => {
    const values = [
      ...readSvg(src).matchAll(/(?<![\w-])(opacity|fill-opacity|stroke-opacity|stop-opacity)\s*=\s*"([^"]*)"/g),
    ];
    const invalid = values
      .filter((match) => !/^(?:\d*\.)?\d+$/.test(match[2]) || Number(match[2]) > 1)
      .map((match) => `${match[1]}="${match[2]}"`);
    expect(invalid, `invalid opacity values: ${invalid.join(", ")}`).toEqual([]);
  });

  it(`is at most ${MAX_FILE_BYTES} bytes`, () => {
    const bytes = statSync(resolve(root, "public", src.replace(/^\//, ""))).size;
    expect(bytes).toBeLessThanOrEqual(MAX_FILE_BYTES);
  });
});

describe("homepage concept artwork total size", () => {
  it(`is at most ${MAX_TOTAL_BYTES} bytes for all twelve files`, () => {
    const total = images.reduce(
      (sum, image) => sum + statSync(resolve(root, "public", image.src.replace(/^\//, ""))).size,
      0,
    );
    expect(total).toBeLessThanOrEqual(MAX_TOTAL_BYTES);
  });
});
