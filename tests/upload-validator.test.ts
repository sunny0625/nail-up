vi.mock("server-only", () => ({}));

import { describe, expect, it, vi } from "vitest";
import { UPLOAD_SIZE_LIMIT_BYTES } from "@/lib/config/uploads";
import type { Result } from "@/lib/db/result";
import { validateUpload, type ValidatedUpload } from "@/lib/services/upload-validator";

/*
 * Example and boundary tests for the upload validator
 * (nail-up-supabase-foundation, task 13.2; Requirements 16.1 to 16.4).
 *
 * All inputs are synthetic in-memory byte arrays; no file is read or written.
 * The validator checks only the leading bytes of a file (OD-14(c): no decoding,
 * re-encoding or metadata stripping in this foundation).
 */

// Literal copy of the fixed `validation` sentence from lib/db/result.ts.
const VALIDATION_MESSAGE = "Some of the information provided is not valid. Please check it and try again.";

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function ascii(text: string): number[] {
  return Array.from(text, (char) => char.charCodeAt(0));
}

/** A byte array that starts with `prefix` and is padded with zeros to `length`. */
function bytesOf(prefix: readonly number[], length = prefix.length): Uint8Array {
  const bytes = new Uint8Array(length);
  bytes.set(prefix.slice(0, length));
  return bytes;
}

const MINIMAL_JPEG = bytesOf(JPEG_SIGNATURE);
const MINIMAL_PNG = bytesOf(PNG_SIGNATURE);
const MINIMAL_WEBP = bytesOf([...ascii("RIFF"), 0x04, 0x00, 0x00, 0x00, ...ascii("WEBP")]);

function expectAccepted(result: Result<ValidatedUpload>, expected: ValidatedUpload): void {
  expect(result).toEqual({ ok: true, data: expected });
}

function expectValidationFailure(result: Result<ValidatedUpload>): void {
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error.code).toBe("validation");
  expect(result.error.message).toBe(VALIDATION_MESSAGE);
  expect(result).toEqual({ ok: false, error: { code: "validation", message: VALIDATION_MESSAGE } });
}

describe("validateUpload: size boundaries", () => {
  it("rejects a zero-byte input", () => {
    expectValidationFailure(validateUpload({ bytes: new Uint8Array(0), declaredMimeType: "image/jpeg", filename: "a.jpg" }));
  });

  it("rejects a one-byte input, which cannot hold a supported signature", () => {
    expectValidationFailure(validateUpload({ bytes: bytesOf([0xff]), declaredMimeType: "image/jpeg", filename: "a.jpg" }));
  });

  it("accepts a minimal three-byte JPEG", () => {
    expectAccepted(validateUpload({ bytes: MINIMAL_JPEG, declaredMimeType: "image/jpeg", filename: "a.jpg" }), {
      mimeType: "image/jpeg",
      extension: "jpg",
      sizeBytes: 3,
    });
  });

  it("accepts a JPEG of exactly the upload size limit", () => {
    const bytes = bytesOf(JPEG_SIGNATURE, UPLOAD_SIZE_LIMIT_BYTES);
    expectAccepted(validateUpload({ bytes, declaredMimeType: "image/jpeg", filename: "a.jpg" }), {
      mimeType: "image/jpeg",
      extension: "jpg",
      sizeBytes: 8_388_608,
    });
  });

  it("rejects a JPEG one byte over the upload size limit", () => {
    const bytes = bytesOf(JPEG_SIGNATURE, UPLOAD_SIZE_LIMIT_BYTES + 1);
    expectValidationFailure(validateUpload({ bytes, declaredMimeType: "image/jpeg", filename: "a.jpg" }));
  });
});

describe("validateUpload: minimal valid signatures", () => {
  it("accepts a JPEG signature (FF D8 FF)", () => {
    expectAccepted(validateUpload({ bytes: MINIMAL_JPEG, declaredMimeType: "image/jpeg", filename: "photo.jpg" }), {
      mimeType: "image/jpeg",
      extension: "jpg",
      sizeBytes: 3,
    });
  });

  it("accepts a PNG signature (89 50 4E 47 0D 0A 1A 0A)", () => {
    expectAccepted(validateUpload({ bytes: MINIMAL_PNG, declaredMimeType: "image/png", filename: "photo.png" }), {
      mimeType: "image/png",
      extension: "png",
      sizeBytes: 8,
    });
  });

  it("accepts a WebP signature (RIFF, four bytes, WEBP)", () => {
    expectAccepted(validateUpload({ bytes: MINIMAL_WEBP, declaredMimeType: "image/webp", filename: "photo.webp" }), {
      mimeType: "image/webp",
      extension: "webp",
      sizeBytes: 12,
    });
  });
});

describe("validateUpload: content and declaration mismatches", () => {
  it("rejects PNG content named with a .jpg extension", () => {
    expectValidationFailure(validateUpload({ bytes: MINIMAL_PNG, declaredMimeType: "image/png", filename: "photo.jpg" }));
  });

  it("rejects SVG content declared as image/png", () => {
    const svg = Uint8Array.from(ascii('<svg xmlns="http://www.w3.org/2000/svg"></svg>'));
    expectValidationFailure(validateUpload({ bytes: svg, declaredMimeType: "image/png", filename: "drawing.png" }));
  });

  it("rejects HTML content declared as image/png", () => {
    const html = Uint8Array.from(ascii("<!DOCTYPE html><html><body></body></html>"));
    expectValidationFailure(validateUpload({ bytes: html, declaredMimeType: "image/png", filename: "page.png" }));
  });

  it("rejects RIFF content without the WEBP marker", () => {
    const riff = bytesOf([...ascii("RIFF"), 0x04, 0x00, 0x00, 0x00, ...ascii("AVI ")]);
    expectValidationFailure(validateUpload({ bytes: riff, declaredMimeType: "image/webp", filename: "clip.webp" }));
  });
});

describe("validateUpload: polyglot input (prefix-only check)", () => {
  // A valid PNG signature followed by HTML and script text.
  const polyglot = Uint8Array.from([...PNG_SIGNATURE, ...ascii("<html><script>void 0</script></html>")]);

  it("accepts PNG-prefixed content declared image/png with a .png name (documents the known prefix-only limitation, OD-14(c); this does not show the content is safe)", () => {
    expectAccepted(validateUpload({ bytes: polyglot, declaredMimeType: "image/png", filename: "image.png" }), {
      mimeType: "image/png",
      extension: "png",
      sizeBytes: polyglot.length,
    });
  });

  it("rejects the same content declared text/html", () => {
    expectValidationFailure(validateUpload({ bytes: polyglot, declaredMimeType: "text/html", filename: "image.png" }));
  });

  it("rejects the same content with an .html extension", () => {
    expectValidationFailure(validateUpload({ bytes: polyglot, declaredMimeType: "image/png", filename: "image.html" }));
  });
});

describe("validateUpload: extension and MIME handling", () => {
  it("accepts a .jpeg filename for JPEG and returns the canonical jpg extension", () => {
    expectAccepted(validateUpload({ bytes: MINIMAL_JPEG, declaredMimeType: "image/jpeg", filename: "photo.jpeg" }), {
      mimeType: "image/jpeg",
      extension: "jpg",
      sizeBytes: 3,
    });
  });

  it("accepts an upper-case .PNG extension and IMAGE/PNG declaration", () => {
    expectAccepted(validateUpload({ bytes: MINIMAL_PNG, declaredMimeType: "IMAGE/PNG", filename: "PHOTO.PNG" }), {
      mimeType: "image/png",
      extension: "png",
      sizeBytes: 8,
    });
  });

  it("rejects the non-standard image/jpg declaration", () => {
    expectValidationFailure(validateUpload({ bytes: MINIMAL_JPEG, declaredMimeType: "image/jpg", filename: "photo.jpg" }));
  });

  it("accepts a filename with no extension", () => {
    expectAccepted(validateUpload({ bytes: MINIMAL_PNG, declaredMimeType: "image/png", filename: "photo" }), {
      mimeType: "image/png",
      extension: "png",
      sizeBytes: 8,
    });
  });

  it("rejects a filename with a trailing dot", () => {
    expectValidationFailure(validateUpload({ bytes: MINIMAL_PNG, declaredMimeType: "image/png", filename: "photo." }));
  });

  it("reads the extension from the last path segment of a filename that contains a path", () => {
    expectAccepted(validateUpload({ bytes: MINIMAL_PNG, declaredMimeType: "image/png", filename: "dir/photo.png" }), {
      mimeType: "image/png",
      extension: "png",
      sizeBytes: 8,
    });
    expectValidationFailure(validateUpload({ bytes: MINIMAL_PNG, declaredMimeType: "image/png", filename: "dir.png/photo.jpg" }));
  });
});
