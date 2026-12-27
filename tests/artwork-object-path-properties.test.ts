// @vitest-environment node
vi.mock("server-only", () => ({}));

import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it, vi } from "vitest";
import {
  buildArtworkObjectPath,
  validateUpload,
  type ArtworkExtension,
  type UploadInput,
} from "@/lib/services/upload-validator";

/*
 * Task 13.4: property test for Property 7, "Object paths are safe and
 * independent of the client filename" (nail-up-supabase-foundation;
 * Requirements 16.5 and 16.6).
 *
 * The client filename goes through the validation flow: validateUpload with
 * synthetic valid signature bytes and a matching declared MIME type gives the
 * verified extension, and buildArtworkObjectPath(submissionId, extension)
 * builds the path. buildArtworkObjectPath never receives the filename.
 *
 * Filename independence is checked structurally. The path must equal
 * `submissions/{submissionId}/{uuid}.{ext}` exactly. With only the generated
 * UUID masked, the paths for two different filenames must be identical. The
 * test does not claim that no single filename character can appear in the
 * path, because arbitrary filenames can share characters with the fixed path
 * text and the extension.
 *
 * The node environment is used because the builder calls crypto.randomUUID().
 * All inputs are synthetic in-memory values.
 */

const NUM_RUNS = 100;

type Kind = "jpeg" | "png" | "webp";

const KINDS: readonly Kind[] = ["jpeg", "png", "webp"];

// Literal expectations (deliberately not imported from the code under test).
const MIME_FOR_KIND: Readonly<Record<Kind, string>> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const CANONICAL_EXTENSION: Readonly<Record<Kind, ArtworkExtension>> = { jpeg: "jpg", png: "png", webp: "webp" };
const FILENAME_EXTENSIONS: Readonly<Record<Kind, readonly string[]>> = {
  jpeg: ["jpg", "jpeg"],
  png: ["png"],
  webp: ["webp"],
};

const SIGNATURE_BYTES: Readonly<Record<Kind, readonly number[]>> = {
  jpeg: [0xff, 0xd8, 0xff],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  webp: [0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50],
};

/** Lower-case hexadecimal UUID v4: version digit 4, variant digit 8, 9, a or b. */
const UUID_V4 = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const PATH_PATTERN = new RegExp(`^submissions/([^/]+)/(${UUID_V4})\\.(jpg|png|webp)$`);
const UUID_MASK = "<uuid>";

/** The only characters a path can contain (the submission ID may be upper-case). */
const PATH_ALPHABET = /^[0-9A-Za-z/.-]+$/;

// ---------------------------------------------------------------------------
// Generators (synthetic values only)
// ---------------------------------------------------------------------------

const kindArb: Arbitrary<Kind> = fc.constantFrom(...KINDS);

/** Valid submission IDs in lower-case and upper-case form. */
const submissionIdArb: Arbitrary<string> = fc
  .tuple(fc.uuid(), fc.boolean())
  .map(([id, upper]) => (upper ? id.toUpperCase() : id.toLowerCase()));

function randomCase(text: string): Arbitrary<string> {
  return fc
    .array(fc.boolean(), { minLength: text.length, maxLength: text.length })
    .map((flags) => Array.from(text, (c, i) => (flags[i] ? c.toUpperCase() : c)).join(""));
}

const SAMPLE_NAMES = [
  "ネイルアート",
  "маникюр",
  "नाखून",
  "مانيكير",
  "美甲设计",
  "💅✨🎨",
  "👩🏽‍🎨 set",
  "nails\u0000hidden",
  "\u0000",
  "café\u0301 näils",
  "IMG_0001",
  "",
];

const FOLDERS = [
  "",
  "",
  "../",
  "../../",
  "..\\",
  "..\\..\\",
  "dir/",
  "a/b/",
  "C:\\Users\\client\\",
  "mixed/sep\\",
  "./",
  "\u0000/",
  "dossier/ネイル\\",
];

/**
 * A base name with no "." and no path separator, so the extension (if any)
 * is always the generated suffix and always matches the verified type.
 */
const baseNameArb: Arbitrary<string> = fc
  .oneof(
    { arbitrary: fc.constantFrom(...SAMPLE_NAMES), weight: 3 },
    { arbitrary: fc.string({ unit: "grapheme", maxLength: 40 }), weight: 2 },
    { arbitrary: fc.string({ unit: "binary", maxLength: 40 }), weight: 2 },
    { arbitrary: fc.string({ unit: "binary", minLength: 2_000, maxLength: 6_000 }), weight: 1 },
  )
  .map((name) => name.replace(/[./\\]/g, "_"));

/** A filename whose extension, when present, is allowed for `kind` (mixed case). */
const filenameArb = (kind: Kind): Arbitrary<string> =>
  fc
    .tuple(
      fc.constantFrom(...FOLDERS),
      baseNameArb,
      fc.option(fc.constantFrom(...FILENAME_EXTENSIONS[kind]).chain(randomCase), { nil: undefined }),
    )
    .map(([folder, base, ext]) => folder + base + (ext === undefined ? "" : "." + ext));

const tailArb = fc.uint8Array({ maxLength: 32 });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Runs the validation flow and returns the verified extension. */
function verifiedExtension(kind: Kind, filename: string, tail: Uint8Array): ArtworkExtension {
  const input: UploadInput = {
    bytes: Uint8Array.from([...SIGNATURE_BYTES[kind], ...tail]),
    declaredMimeType: MIME_FOR_KIND[kind],
    filename,
  };
  const result = validateUpload(input);
  if (!result.ok) {
    throw new Error(`validateUpload rejected a generated ${kind} input; the generator is wrong`);
  }
  return result.data.extension;
}

function maskUuid(path: string): string {
  return path.replace(new RegExp(`/${UUID_V4}\\.`), `/${UUID_MASK}.`);
}

/** Every structural assertion for one generated path. */
function expectSafePath(path: string, submissionId: string, kind: Kind, filename: string): void {
  const match = PATH_PATTERN.exec(path);
  expect(match, `path does not follow the required form: ${path}`).not.toBeNull();
  if (!match) return;

  const [, idSegment, uuid, extension] = match;
  // The submission ID is preserved exactly, in its supplied case.
  expect(idSegment).toBe(submissionId);
  // The generated UUID is lower-case hexadecimal UUID v4.
  expect(uuid).toMatch(new RegExp(`^${UUID_V4}$`));
  // The extension is the canonical one for the verified type.
  expect(extension).toBe(CANONICAL_EXTENSION[kind]);

  // Only structural ASCII characters; no traversal, backslash or control byte.
  expect(path).toMatch(PATH_ALPHABET);
  expect(path).not.toContain("..");
  expect(path).not.toContain("\\");
  expect(path).not.toContain("\u0000");
  expect(path.split("/")).toHaveLength(3);

  // Nothing but the submission ID, the UUID and the extension is in the path.
  expect(maskUuid(path)).toBe(`submissions/${submissionId}/${UUID_MASK}.${CANONICAL_EXTENSION[kind]}`);

  // A filename that cannot be spelled with path characters never appears in it.
  if (filename.length > 0 && !PATH_ALPHABET.test(filename)) {
    expect(path.includes(filename)).toBe(false);
  }
}

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

describe("Property 7: object paths are safe and independent of the client filename", () => {
  it("builds submissions/{submissionId}/{uuid}.{ext} for arbitrary filenames, IDs and verified types", () => {
    const seenIdCases = new Set<"lower" | "upper">();

    fc.assert(
      fc.property(
        kindArb.chain((kind) => fc.tuple(fc.constant(kind), submissionIdArb, filenameArb(kind), tailArb)),
        ([kind, submissionId, filename, tail]) => {
          const extension = verifiedExtension(kind, filename, tail);
          expect(extension).toBe(CANONICAL_EXTENSION[kind]);

          const path = buildArtworkObjectPath(submissionId, extension);
          expectSafePath(path, submissionId, kind, filename);

          if (/[a-f]/.test(submissionId)) seenIdCases.add("lower");
          if (/[A-F]/.test(submissionId)) seenIdCases.add("upper");
        },
      ),
      { numRuns: NUM_RUNS },
    );

    // Both submission ID cases were exercised.
    expect(seenIdCases).toEqual(new Set(["lower", "upper"]));
  });

  it("gives identical paths (UUID masked) for two different filenames with the same ID and type", () => {
    fc.assert(
      fc.property(
        kindArb.chain((kind) =>
          fc.tuple(fc.constant(kind), submissionIdArb, filenameArb(kind), filenameArb(kind), tailArb, tailArb),
        ),
        ([kind, submissionId, filenameA, filenameB, tailA, tailB]) => {
          fc.pre(filenameA !== filenameB);

          const pathA = buildArtworkObjectPath(submissionId, verifiedExtension(kind, filenameA, tailA));
          const pathB = buildArtworkObjectPath(submissionId, verifiedExtension(kind, filenameB, tailB));

          // Each call conforms to the required structure on its own.
          expectSafePath(pathA, submissionId, kind, filenameA);
          expectSafePath(pathB, submissionId, kind, filenameB);

          // Masking only the generated UUID leaves identical paths.
          expect(maskUuid(pathA)).toBe(maskUuid(pathB));
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
