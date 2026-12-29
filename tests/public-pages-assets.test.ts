import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ARTIST_PROFILE_RECORD } from "@/lib/content/sources/artist-profile";
import { LOOKBOOK_ITEM_RECORDS } from "@/lib/content/sources/lookbook-items";
import { SERVICE_RECORDS } from "@/lib/content/sources/services";
import { TESTIMONIAL_RECORDS } from "@/lib/content/sources/testimonials";

/*
 * Image assets for the Feature Spec 03 content sources (task 7.6;
 * Requirements 9.2, 9.5, 9.7 and 9.9).
 *
 * - 9.2: every image path referenced by the new Content_Source files exists
 *   under public/images/.
 * - 9.7: docs/IMAGE_MANIFEST.md lists every image used. This spec adds no new
 *   image files, so the marked "Public pages image usage" table records which
 *   registered concept artwork each Service and Lookbook record reuses.
 * - 9.5 (alt-text part only): every referenced concept image has alt text
 *   beginning "Concept artwork:". The visible "Concept artwork" caption is a
 *   rendering requirement, verified by the page tasks, not here.
 * - 9.9: the images are registered original concept artwork. That is a
 *   recorded fact, stated in the manifest section, not something a test can
 *   prove.
 */

const root = process.cwd(); // Vitest runs from the project root.

const REPLACEMENT_NOTE =
  "Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available.";
const NO_NEW_FILES_STATEMENT =
  "No new image files are added by this spec. All referenced artwork is existing registered original concept artwork.";

interface ImageReference {
  owner: string;
  src: string;
  alt: string;
}

/** Every image referenced by the four Feature Spec 03 Content_Source files. */
const referencedImages: readonly ImageReference[] = [
  ...SERVICE_RECORDS.map((record) => ({ owner: `Service ${record.id}`, ...record.image })),
  ...LOOKBOOK_ITEM_RECORDS.map((record) => ({ owner: `LookbookItem ${record.id}`, ...record.image })),
  ...TESTIMONIAL_RECORDS.flatMap((record) =>
    record.clientPhoto ? [{ owner: `Testimonial ${record.id}`, ...record.clientPhoto }] : [],
  ),
  ...(ARTIST_PROFILE_RECORD.photo ? [{ owner: "ArtistProfile", ...ARTIST_PROFILE_RECORD.photo }] : []),
];

/** The Service and Lookbook records the manifest table must list, keyed as "Type id". */
const tableRecords = [
  ...SERVICE_RECORDS.map((record) => ({ key: `Service ${record.id}`, published: record.published, image: record.image })),
  ...LOOKBOOK_ITEM_RECORDS.map((record) => ({
    key: `LookbookItem ${record.id}`,
    published: record.published,
    image: record.image,
  })),
];

interface ManifestRow {
  published: string;
  path: string;
  dimensions: string;
  alt: string;
  note: string;
}

/** The text between the public-pages markers, and the rows of its table. */
function readUsageSection(): { text: string; rows: { key: string; row: ManifestRow }[] } {
  const manifest = readFileSync(resolve(root, "docs/IMAGE_MANIFEST.md"), "utf8");
  const startMarker = "<!-- public-pages-image-usage:start -->";
  const endMarker = "<!-- public-pages-image-usage:end -->";
  const start = manifest.indexOf(startMarker);
  const end = manifest.indexOf(endMarker);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`Manifest markers missing or out of order: expected ${startMarker} … ${endMarker}`);
  }
  const sectionStart = manifest.lastIndexOf("## Public pages image usage", start);
  const text = manifest.slice(sectionStart === -1 ? start : sectionStart, end);

  const tableLines = manifest
    .slice(start + startMarker.length, end)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|"));
  const rows = tableLines.slice(2).map((line) => {
    const cells = line.replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
    if (cells.length !== 6) {
      throw new Error(`Manifest row must have exactly 6 cells, found ${cells.length}: ${line}`);
    }
    const [key, published, path, dimensions, alt, note] = cells;
    return { key, row: { published, path, dimensions, alt, note } };
  });
  return { text, rows };
}

describe("Feature Spec 03 content-source images", () => {
  it("references at least one image", () => {
    expect(referencedImages.length).toBeGreaterThan(0);
  });

  it.each(referencedImages.map((image) => [image.owner, image.src] as const))(
    "%s references an image that exists under public/images/ (%s)",
    (_owner, src) => {
      expect(src.startsWith("/images/")).toBe(true);
      expect(existsSync(resolve(root, "public", `.${src}`))).toBe(true);
    },
  );

  it.each(referencedImages.map((image) => [image.owner, image.alt] as const))(
    "%s has concept-artwork alt text beginning \"Concept artwork:\"",
    (_owner, alt) => {
      expect(alt.startsWith("Concept artwork:")).toBe(true);
    },
  );
});

describe('docs/IMAGE_MANIFEST.md "Public pages image usage" table', () => {
  const { text, rows } = readUsageSection();
  const rowsByKey = new Map(rows.map(({ key, row }) => [key, row]));

  it("states that no new image files are added", () => {
    expect(text.replace(/\s+/g, " ")).toContain(NO_NEW_FILES_STATEMENT);
  });

  it("lists every Service and Lookbook record exactly once, and nothing else", () => {
    const keys = rows.map(({ key }) => key);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual(tableRecords.map(({ key }) => key).sort());
  });

  it("lists every image path referenced by the content sources", () => {
    const listedPaths = new Set(rows.map(({ row }) => row.path));
    expect(referencedImages.map(({ src }) => src).filter((src) => !listedPaths.has(src))).toEqual([]);
  });

  it.each(tableRecords.map((record) => [record.key, record] as const))(
    "%s row matches the source exactly",
    (key, record) => {
      expect(rowsByKey.get(key)).toEqual({
        published: record.published ? "yes" : "no",
        path: record.image.src,
        dimensions: `${record.image.width}×${record.image.height}`,
        alt: record.image.alt,
        note: REPLACEMENT_NOTE,
      });
    },
  );
});
