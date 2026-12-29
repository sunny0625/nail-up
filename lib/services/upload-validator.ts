/**
 * Upload validation and artwork object naming (nail-up-supabase-foundation,
 * Task 13.1; Requirements 16.1 to 16.8 and 1.10).
 *
 * Pure primitives with no caller in this foundation. Nothing here uploads,
 * stores, re-encodes or strips metadata (OD-14(c)); no upload endpoint exists.
 */
import "server-only";
import { ALLOWED_IMAGE_TYPES, UPLOAD_SIZE_LIMIT_BYTES, type AllowedImageType } from "@/lib/config/uploads";
import { fail, ok, type Result } from "@/lib/db/result";

export type ArtworkExtension = "jpg" | "png" | "webp";

export type UploadInput = {
  bytes: Uint8Array;
  declaredMimeType: string;
  filename: string;
};

export type ValidatedUpload = {
  mimeType: AllowedImageType;
  extension: ArtworkExtension;
  sizeBytes: number;
};

/** Canonical extension returned for each verified type. */
const CANONICAL_EXTENSION: Readonly<Record<AllowedImageType, ArtworkExtension>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Filename extensions accepted for each verified type (compared in lower case). */
const ACCEPTED_EXTENSIONS: Readonly<Record<AllowedImageType, readonly string[]>> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
};

const ARTWORK_EXTENSIONS: readonly ArtworkExtension[] = ["jpg", "png", "webp"];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

function asciiBytes(text: string): number[] {
  return Array.from(text, (char) => char.charCodeAt(0));
}

/** Detects the real image type from the file's leading bytes, or null. */
function detectImageType(bytes: Uint8Array): AllowedImageType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, PNG_SIGNATURE)) return "image/png";
  if (startsWith(bytes, asciiBytes("RIFF")) && startsWith(bytes, asciiBytes("WEBP"), 8)) return "image/webp";
  return null;
}

/**
 * Returns the lower-case extension of the filename's last path segment, or
 * null when it has none. A leading dot alone (for example `.png`) is a name,
 * not an extension. A trailing dot yields an empty extension, which is rejected.
 */
function filenameExtension(filename: string): string | null {
  const baseName = filename.split(/[\\/]/).pop() ?? "";
  const dot = baseName.lastIndexOf(".");
  if (dot <= 0) return null;
  return baseName.slice(dot + 1).toLowerCase();
}

/**
 * Validates an upload by size, real content type and consistency with the
 * declared MIME type and filename extension (when present). Every rejection is
 * a failed Result with code `validation`.
 */
export function validateUpload({ bytes, declaredMimeType, filename }: UploadInput): Result<ValidatedUpload> {
  // 1. Size: greater than zero and not more than the Upload_Size_Limit.
  const sizeBytes = bytes.length;
  if (sizeBytes < 1 || sizeBytes > UPLOAD_SIZE_LIMIT_BYTES) return fail("validation");

  // 2. Real type from the leading bytes.
  const detected = detectImageType(bytes);
  if (detected === null) return fail("validation");

  // 3. The real type must be allowed.
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(detected)) return fail("validation");

  // 4. The declared MIME type (required) must name the same type.
  if (declaredMimeType.trim().toLowerCase() !== detected) return fail("validation");

  // 4. The filename extension, when present, must name the same type.
  const extension = filenameExtension(filename);
  if (extension !== null && !ACCEPTED_EXTENSIONS[detected].includes(extension)) return fail("validation");

  // 5. The verified type and the extension derived from it.
  return ok({ mimeType: detected, extension: CANONICAL_EXTENSION[detected], sizeBytes });
}

/**
 * Builds the Artwork_Bucket object path `submissions/{submissionId}/{uuid}.{ext}`
 * from a random UUID. The client filename is never used. Throws on an invalid
 * submission ID or extension so that an unsafe path can never be produced.
 */
export function buildArtworkObjectPath(submissionId: string, extension: ArtworkExtension): string {
  if (!UUID_PATTERN.test(submissionId)) {
    throw new TypeError("buildArtworkObjectPath: submissionId must be a UUID");
  }
  if (!ARTWORK_EXTENSIONS.includes(extension)) {
    throw new TypeError("buildArtworkObjectPath: extension must be jpg, png or webp");
  }
  return `submissions/${submissionId}/${crypto.randomUUID()}.${extension}`;
}
