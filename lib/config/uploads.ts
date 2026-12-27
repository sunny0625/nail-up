/**
 * Upload configuration (nail-up-supabase-foundation, Task 13.1; decisions
 * OD-14(a) and OD-14(b), recorded at gate G3).
 *
 * Fixed values. Any change to them is an explicit decision.
 */

/** Upload_Size_Limit: 8 MB, exactly 8,388,608 bytes (8 x 1024 x 1024; OD-14(a)). */
export const UPLOAD_SIZE_LIMIT_BYTES = 8_388_608;

/** Allowed_Image_Types: JPEG, PNG and WebP. */
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

/** Lifetime of an Administrator's signed URL for a pending artwork image (OD-14(b)). */
export const SIGNED_URL_TTL_SECONDS = 60;
