import { z } from "zod";

/**
 * Shared Zod building blocks for the Feature Spec 03 content schemas
 * (design: Data Models, "Shared primitives"; Requirements 2.1, 2.9 and 3.9).
 *
 * Server-side only by convention: client components never import a module from
 * `lib/validation/` at runtime, only `import type` aliases from
 * `types/content.ts`, so Zod stays out of the client bundle.
 */

/** Non-empty after trimming. Used for every "fabricated placeholder" guard. */
export const NonBlankString = z.string().trim().min(1);

/** CAD integer cents (Requirement 3.9). Non-negative integer; zero is valid. */
export const PriceCents = z.number().int().nonnegative();

/** Integer minutes (Requirement 3.9). Positive integer; zero is invalid. */
export const DurationMinutes = z.number().int().positive();

export const PublishedFlag = z.object({ published: z.boolean() });

/*
 * Images.
 *
 * These mirror the homepage image types in `types/homepage.ts` field for
 * field, including the `kind` discriminant, so a parsed value can be passed to
 * components that take a homepage image (such as `AspectFrame`). The homepage
 * types themselves are unchanged.
 */

/**
 * A content image: it conveys content, so its alt text is required and must
 * be non-blank. Mirrors the homepage `ContentImage`.
 */
const ContentImageBranch = z.object({
  kind: z.literal("content"),
  src: z.string(),
  width: z.number(),
  height: z.number(),
  alt: NonBlankString,
});

/** A purely decorative image, rendered with `alt=""`. Mirrors the homepage `DecorativeImage`. */
const DecorativeImageBranch = z.object({
  kind: z.literal("decorative"),
  src: z.string(),
  width: z.number(),
  height: z.number(),
});

/**
 * Any page image: the full union of content and decorative images, mirroring
 * the homepage `HomepageImage`. JSON-safe (strings and finite numbers only).
 */
export const ContentImageSchema = z.discriminatedUnion("kind", [ContentImageBranch, DecorativeImageBranch]);

/**
 * The image of a content record (`Service.image`, `LookbookItem.image`,
 * `Testimonial.clientPhoto`, `ArtistProfile.photo`). It is the content branch
 * of `ContentImageSchema` itself, not a copy, so the two cannot drift. A record
 * image must carry non-blank descriptive alt text; a decorative image
 * (`alt=""`) is rejected.
 */
export const RecordImageSchema = ContentImageBranch;

/** Any page image, content or decorative (output of `ContentImageSchema`). */
export type PageImage = z.infer<typeof ContentImageSchema>;

/** The image of a content record; always a content image with alt text (output of `RecordImageSchema`). */
export type RecordImage = z.infer<typeof RecordImageSchema>;
