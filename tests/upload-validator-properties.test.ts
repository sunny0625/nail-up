vi.mock("server-only", () => ({}));

import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { UPLOAD_SIZE_LIMIT_BYTES } from "@/lib/config/uploads";
import { validateUpload, type UploadInput } from "@/lib/services/upload-validator";

/*
 * Task 13.3: property test for Property 6, "Upload acceptance is exactly size,
 * real type and consistency" (nail-up-supabase-foundation; Requirements 16.1
 * to 16.4).
 *
 * The expected outcome of every generated input comes from a test-local
 * reference predicate written independently of lib/services/upload-validator.ts:
 * a wildcard signature table, a regular-expression rule for the filename
 * extension and lookup tables for the declared MIME type. Nothing internal to
 * the validator is imported or called.
 *
 * All inputs are synthetic in-memory values. The validator checks only the
 * leading bytes, so an accepted input is not shown to be safe as a whole
 * (OD-14(c): no decoding, re-encoding or metadata stripping in this
 * foundation). The reference predicate keeps that prefix-only meaning.
 */

const NUM_RUNS = 100;

// Literal copy of the fixed `validation` sentence (deliberately not imported).
const VALIDATION_MESSAGE = "Some of the information provided is not valid. Please check it and try again.";

type Actual = ReturnType<typeof validateUpload>;
type Kind = "jpeg" | "png" | "webp";

// ---------------------------------------------------------------------------
// Independent reference predicate
// ---------------------------------------------------------------------------

/** `null` is a wildcard byte. */
type Pattern = readonly (number | null)[];

const R = 0x52;
const I = 0x49;
const F = 0x46;
const W = 0x57;
const E = 0x45;
const B = 0x42;
const P = 0x50;

const SIGNATURE_TABLE: ReadonlyArray<{ kind: Kind; pattern: Pattern }> = [
  { kind: "jpeg", pattern: [0xff, 0xd8, 0xff] },
  { kind: "png", pattern: [0x89, P, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { kind: "webp", pattern: [R, I, F, F, null, null, null, null, W, E, B, P] },
];

const SIGNATURE_LENGTH: Readonly<Record<Kind, number>> = { jpeg: 3, png: 8, webp: 12 };

/** Declared MIME type (after trimming and lower-casing) to kind. */
const MIME_TO_KIND = new Map<string, Kind>([
  ["image/jpeg", "jpeg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

/** Lower-case filename extensions accepted for each kind. */
const EXTENSIONS_FOR_KIND: Readonly<Record<Kind, ReadonlySet<string>>> = {
  jpeg: new Set(["jpg", "jpeg"]),
  png: new Set(["png"]),
  webp: new Set(["webp"]),
};

const EXPECTED_MIME: Readonly<Record<Kind, string>> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const EXPECTED_EXTENSION: Readonly<Record<Kind, string>> = { jpeg: "jpg", png: "png", webp: "webp" };

function kindFromLeadingBytes(bytes: Uint8Array): Kind | null {
  const match = SIGNATURE_TABLE.find(
    ({ pattern }) => bytes.length >= pattern.length && pattern.every((byte, i) => byte === null || bytes[i] === byte),
  );
  return match ? match.kind : null;
}

/**
 * The extension of the last path segment ("/" or "\" separated), or
 * `undefined` when there is none. A segment that is only a leading dot and a
 * name (".png") has no extension. A trailing dot gives the empty extension.
 */
function referenceExtension(filename: string): string | undefined {
  // [\s\S] matches any character, including line terminators.
  const lastSegment = filename.replace(/^[\s\S]*[\\/]/, "");
  const found = /^[\s\S]+\.([^.]*)$/.exec(lastSegment);
  return found ? found[1] : undefined;
}

function expectedFor({ bytes, declaredMimeType, filename }: UploadInput): Actual {
  const rejected: Actual = { ok: false, error: { code: "validation", message: VALIDATION_MESSAGE } };

  const sizeOk = bytes.length >= 1 && bytes.length <= UPLOAD_SIZE_LIMIT_BYTES;
  const realKind = kindFromLeadingBytes(bytes);
  const declaredKind = MIME_TO_KIND.get(declaredMimeType.replace(/^\s+|\s+$/g, "").toLowerCase());
  const extension = referenceExtension(filename);

  const accepted =
    sizeOk &&
    realKind !== null &&
    declaredKind === realKind &&
    (extension === undefined || EXTENSIONS_FOR_KIND[realKind].has(extension.toLowerCase()));

  if (!accepted || realKind === null) return rejected;
  return {
    ok: true,
    data: {
      mimeType: EXPECTED_MIME[realKind],
      extension: EXPECTED_EXTENSION[realKind],
      sizeBytes: bytes.length,
    },
  } as Actual;
}

/** Runs the validator, turning any throw into a test failure with context. */
function runValidator(input: UploadInput): Actual {
  let result: Actual | undefined;
  expect(() => {
    result = validateUpload(input);
  }).not.toThrow();
  return result as Actual;
}

// ---------------------------------------------------------------------------
// Generators (synthetic values only)
// ---------------------------------------------------------------------------

const KINDS: readonly Kind[] = ["jpeg", "png", "webp"];
const kindArb: Arbitrary<Kind> = fc.constantFrom(...KINDS);

function concreteSignature(kind: Kind, wildcard: readonly number[]): number[] {
  const pattern = SIGNATURE_TABLE.find((entry) => entry.kind === kind)?.pattern ?? [];
  let next = 0;
  return pattern.map((byte) => (byte === null ? (wildcard[next++] ?? 0) : byte));
}

const wildcardArb = fc.array(fc.integer({ min: 0, max: 255 }), { minLength: 4, maxLength: 4 });
const tailArb = fc.uint8Array({ maxLength: 48 });

/** A full valid signature for `kind`, followed by a random tail. */
const signedBytesArb = (kind: Kind): Arbitrary<Uint8Array> =>
  fc.tuple(wildcardArb, tailArb).map(([wild, tail]) => Uint8Array.from([...concreteSignature(kind, wild), ...tail]));

const anySignedBytesArb: Arbitrary<Uint8Array> = kindArb.chain(signedBytesArb);

/** A strict prefix of a signature (possibly empty), with no tail. */
const truncatedBytesArb: Arbitrary<Uint8Array> = fc
  .tuple(kindArb, wildcardArb, fc.nat())
  .map(([kind, wild, cut]) => {
    const full = concreteSignature(kind, wild);
    return Uint8Array.from(full.slice(0, cut % full.length));
  });

/** A signature with one byte altered (a wildcard byte may stay valid), plus a tail. */
const nearMissBytesArb: Arbitrary<Uint8Array> = fc
  .tuple(kindArb, wildcardArb, fc.nat(), fc.integer({ min: 1, max: 255 }), tailArb)
  .map(([kind, wild, at, delta, tail]) => {
    const full = concreteSignature(kind, wild);
    const index = at % full.length;
    full[index] = (full[index] + delta) % 256;
    return Uint8Array.from([...full, ...tail]);
  });

/** RIFF, four bytes, then a form type other than WEBP. */
const riffWithoutWebpArb: Arbitrary<Uint8Array> = fc
  .tuple(wildcardArb, fc.constantFrom("AVI ", "WAVE", "webp", "WEBQ", "XWEB"), tailArb)
  .map(([wild, form, tail]) =>
    Uint8Array.from([R, I, F, F, ...wild, ...Array.from(form, (c) => c.charCodeAt(0)), ...tail]),
  );

const bytesArb: Arbitrary<Uint8Array> = fc.oneof(
  { arbitrary: fc.uint8Array({ maxLength: 64 }), weight: 2 },
  { arbitrary: anySignedBytesArb, weight: 3 },
  { arbitrary: truncatedBytesArb, weight: 1 },
  { arbitrary: nearMissBytesArb, weight: 1 },
  { arbitrary: riffWithoutWebpArb, weight: 1 },
  { arbitrary: fc.constant(new Uint8Array(0)), weight: 1 },
);

const WHITESPACE = [" ", "  ", "\t", "\n", "\r\n", "\u00a0", "\ufeff", "\u2003"];

function randomCase(text: string): Arbitrary<string> {
  return fc
    .array(fc.boolean(), { minLength: text.length, maxLength: text.length })
    .map((flags) => Array.from(text, (c, i) => (flags[i] ? c.toUpperCase() : c)).join(""));
}

const mixedCaseMimeArb = (kind: Kind): Arbitrary<string> => randomCase(EXPECTED_MIME[kind]);

const padArb: Arbitrary<string> = fc.oneof(fc.constant(""), fc.constantFrom(...WHITESPACE));

/** Optionally surrounds a value with whitespace. */
const padded = (inner: Arbitrary<string>): Arbitrary<string> =>
  fc.tuple(padArb, inner, padArb).map(([before, value, after]) => before + value + after);

const otherMimeArb: Arbitrary<string> = fc.constantFrom(
  "image/jpg",
  "image/pjpeg",
  "image/gif",
  "image/svg+xml",
  "image/heic",
  "image/avif",
  "text/html",
  "text/plain",
  "application/octet-stream",
  "image/png; charset=binary",
  "image / png",
  "imagepng",
  "",
);

const mimeArb: Arbitrary<string> = fc.oneof(
  { arbitrary: padded(kindArb.chain(mixedCaseMimeArb)), weight: 4 },
  { arbitrary: padded(otherMimeArb), weight: 2 },
  { arbitrary: fc.string({ maxLength: 24 }), weight: 1 },
  { arbitrary: fc.string({ unit: "binary", maxLength: 24 }), weight: 1 },
);

const folderArb: Arbitrary<string> = fc.constantFrom(
  "",
  "",
  "dir/",
  "a/b/",
  "C:\\Users\\client\\",
  "dir.png/",
  "folder.jpg\\",
  "mixed/sep\\",
  "./",
  "../",
);

const baseNameArb: Arbitrary<string> = fc.oneof(
  fc.constantFrom("photo", "my.nails", "IMG_0001", "", ".hidden", "set 2", "a"),
  fc.string({ maxLength: 12 }).filter((s) => !/[./\\]/.test(s)),
);

const extensionSuffixArb: Arbitrary<string> = fc.oneof(
  { arbitrary: fc.constant(""), weight: 2 },
  {
    arbitrary: fc.constantFrom(".jpg", ".jpeg", ".JPG", ".JpEg", ".png", ".PNG", ".webp", ".WebP"),
    weight: 4,
  },
  { arbitrary: fc.constantFrom(".gif", ".html", ".svg", ".heic", ".jpe", ".pn", ".webpp", ".txt"), weight: 2 },
  { arbitrary: fc.constantFrom(".", ".png.", ".jpg..", ".."), weight: 1 },
  { arbitrary: fc.string({ maxLength: 6 }).map((s) => "." + s), weight: 1 },
);

const filenameArb: Arbitrary<string> = fc
  .tuple(folderArb, baseNameArb, extensionSuffixArb)
  .map(([folder, base, suffix]) => folder + base + suffix);

/** An input that names the same kind consistently everywhere, so acceptance is common. */
const consistentInputArb: Arbitrary<UploadInput> = kindArb.chain((kind) =>
  fc.record({
    bytes: signedBytesArb(kind),
    declaredMimeType: padded(mixedCaseMimeArb(kind)),
    filename: fc
      .tuple(folderArb, fc.constantFrom("photo", "my.nails", "x"), fc.constantFrom("", ...EXTENSIONS_FOR_KIND[kind]))
      .chain(([folder, base, ext]) =>
        (ext === "" ? fc.constant("") : randomCase(ext).map((e) => "." + e)).map((suffix) => folder + base + suffix),
      ),
  }),
);

const arbitraryInputArb: Arbitrary<UploadInput> = fc.record({
  bytes: bytesArb,
  declaredMimeType: mimeArb,
  filename: filenameArb,
});

const inputArb: Arbitrary<UploadInput> = fc.oneof(
  { arbitrary: arbitraryInputArb, weight: 1 },
  { arbitrary: consistentInputArb, weight: 1 },
);

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

describe("Property 6: upload acceptance is exactly size, real type and consistency", () => {
  it("reference predicate self-check on fixed inputs", () => {
    const png = Uint8Array.from(concreteSignature("png", [0, 0, 0, 0]));
    expect(expectedFor({ bytes: png, declaredMimeType: " IMAGE/PNG\t", filename: "dir.jpg/Photo.PNG" })).toStrictEqual(
      { ok: true, data: { mimeType: "image/png", extension: "png", sizeBytes: 8 } },
    );
    expect(expectedFor({ bytes: png, declaredMimeType: "image/png", filename: "photo." }).ok).toBe(false);
    expect(expectedFor({ bytes: png, declaredMimeType: "image/png", filename: ".png" }).ok).toBe(true);
    expect(expectedFor({ bytes: png, declaredMimeType: "image/png", filename: "a\\b.jpg" }).ok).toBe(false);
    const jpeg = Uint8Array.from(concreteSignature("jpeg", []));
    expect(expectedFor({ bytes: jpeg, declaredMimeType: "image/jpg", filename: "a.jpg" }).ok).toBe(false);
  });

  it("matches the independent reference predicate for arbitrary bytes, MIME types and filenames", () => {
    let accepted = 0;
    let rejected = 0;

    fc.assert(
      fc.property(inputArb, (input) => {
        const actual = runValidator(input);
        const expected = expectedFor(input);
        expect(actual).toStrictEqual(expected);
        if (actual.ok) {
          accepted++;
          expect(Object.keys(actual).sort()).toEqual(["data", "ok"]);
          expect(Object.keys(actual.data).sort()).toEqual(["extension", "mimeType", "sizeBytes"]);
        } else {
          rejected++;
          expect(Object.keys(actual).sort()).toEqual(["error", "ok"]);
          expect(Object.keys(actual.error).sort()).toEqual(["code", "message"]);
          expect(actual.error.code).toBe("validation");
          expect(actual.error.message).toBe(VALIDATION_MESSAGE);
        }
      }),
      { numRuns: NUM_RUNS },
    );

    // Both outcomes must be exercised (each generator branch has weight 1/2).
    expect(accepted).toBeGreaterThan(0);
    expect(rejected).toBeGreaterThan(0);
  });

  describe("size boundaries with valid signatures", () => {
    const LARGE_LENGTHS = [UPLOAD_SIZE_LIMIT_BYTES - 1, UPLOAD_SIZE_LIMIT_BYTES, UPLOAD_SIZE_LIMIT_BYTES + 1];

    // One buffer of limit + 1 bytes per kind, created on first use and shared;
    // large lengths are zero-copy views, so no 8 MB array is allocated per run.
    const largeBuffers = new Map<Kind, Uint8Array>();
    function bytesWithLength(kind: Kind, length: number): Uint8Array {
      const signature = concreteSignature(kind, [0x10, 0x20, 0x30, 0x40]);
      if (length > 64) {
        let buffer = largeBuffers.get(kind);
        if (!buffer) {
          buffer = new Uint8Array(UPLOAD_SIZE_LIMIT_BYTES + 1);
          buffer.set(signature);
          largeBuffers.set(kind, buffer);
        }
        return buffer.subarray(0, length);
      }
      const bytes = new Uint8Array(length);
      bytes.set(signature.slice(0, length));
      return bytes;
    }

    const lengthArb = (kind: Kind): Arbitrary<number> =>
      fc.oneof(
        fc.constantFrom(0, 1, 2, SIGNATURE_LENGTH[kind] - 1),
        fc.integer({ min: SIGNATURE_LENGTH[kind], max: 64 }),
        fc.constantFrom(...LARGE_LENGTHS),
      );

    const caseArb = kindArb.chain((kind) => fc.tuple(fc.constant(kind), lengthArb(kind)));

    // Every kind with every fixed boundary length always runs, as explicit examples.
    const fixedExamples: [[Kind, number]][] = KINDS.flatMap((kind) =>
      [0, 1, 2, SIGNATURE_LENGTH[kind] - 1, SIGNATURE_LENGTH[kind], ...LARGE_LENGTHS].map(
        (length): [[Kind, number]] => [[kind, length]],
      ),
    );

    it("accepts exactly the lengths from 1 to the limit that hold a full signature", () => {
      const seenLengths = new Set<number>();

      fc.assert(
        fc.property(caseArb, ([kind, length]) => {
          const input: UploadInput = {
            bytes: bytesWithLength(kind, length),
            declaredMimeType: EXPECTED_MIME[kind],
            filename: `photo.${EXPECTED_EXTENSION[kind]}`,
          };
          expect(input.bytes.length).toBe(length);
          const actual = runValidator(input);
          expect(actual).toStrictEqual(expectedFor(input));
          expect(actual.ok).toBe(length >= SIGNATURE_LENGTH[kind] && length <= UPLOAD_SIZE_LIMIT_BYTES);
          seenLengths.add(length);
        }),
        { numRuns: NUM_RUNS, examples: fixedExamples },
      );

      expect(seenLengths.has(UPLOAD_SIZE_LIMIT_BYTES)).toBe(true);
      expect(seenLengths.has(UPLOAD_SIZE_LIMIT_BYTES + 1)).toBe(true);
    });
  });
});
