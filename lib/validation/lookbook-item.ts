import { z } from "zod";
import { LOOKBOOK_CATEGORIES } from "@/lib/content/lookbook-categories";
import { NonBlankString, RecordImageSchema } from "@/lib/validation/shared";

/**
 * LookbookItem Content_Schema (Feature Spec 03, nail-up-public-pages; design:
 * Data Models, LookbookItem; Requirements 2.1 and 4.3).
 *
 * Server-side only by convention: client modules import the Zod-free
 * constants from `lib/content/lookbook-categories.ts` and the inferred
 * `LookbookItem` type from `types/content.ts` with `import type`, never this
 * module.
 */

/** The nine Lookbook_Categories, built from the shared Zod-free constant list. */
export const LookbookCategory = z.enum(LOOKBOOK_CATEGORIES);

export const LookbookItemSchema = z.object({
  id: NonBlankString,
  image: RecordImageSchema, // Gallery_Thumbnail source (also used by the Lightbox's separate Enlarged_Image render)
  alt: NonBlankString, // independent of image.alt; no equality rule
  category: LookbookCategory,
  caption: z.string().trim().optional(), // "" (after trimming) means no visible caption
  authenticity: z.enum(["demonstration", "confirmed"]),
  published: z.boolean(),
});

export type LookbookItem = z.infer<typeof LookbookItemSchema>;
