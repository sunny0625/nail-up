import { z } from "zod";
import { NonBlankString, RecordImageSchema } from "@/lib/validation/shared";

/**
 * ArtistProfile Content_Schema (Feature Spec 03, nail-up-public-pages;
 * design: Data Models, ArtistProfile; Requirements 2.13, 2.14 and 7).
 *
 * There is exactly one ArtistProfile record. Every field is optional: an
 * absent field renders the Awaiting_Confirmation_State, so a record with no
 * fields at all is valid. A blank string or an empty array is never accepted
 * in place of an absent value; content authors omit the field instead.
 *
 * Server-side only by convention: client components import the inferred
 * `ArtistProfile` type from `types/content.ts` with `import type`, never this
 * module.
 */

/** Optional field that must be either absent or a non-blank string — never "" or whitespace. */
const PlaceholderField = NonBlankString.optional();

export const ArtistProfileSchema = z.object({
  name: PlaceholderField,
  biography: PlaceholderField,
  qualifications: z.array(NonBlankString).min(1).optional(), // [] is rejected: omit the field instead
  awards: z.array(NonBlankString).min(1).optional(), // [] is rejected: omit the field instead
  yearsOfExperience: z.number().int().positive().optional(),
  philosophy: PlaceholderField,
  studioExperience: PlaceholderField,
  photo: RecordImageSchema.optional(),
});

export type ArtistProfile = z.infer<typeof ArtistProfileSchema>;
