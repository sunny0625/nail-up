import { z } from "zod";
import { NonBlankString, RecordImageSchema } from "@/lib/validation/shared";

/**
 * Testimonial Content_Schema (Feature Spec 03, nail-up-public-pages; design:
 * Data Models, Testimonial; Requirements 2.11, 2.12 and 6.8).
 *
 * A discriminated union on `authenticity` gives each branch its own shape
 * (`permission` is required only for `genuine`), and `superRefine` adds the
 * cross-field rules that span both branches' fields.
 *
 * Server-side only by convention: client components import the inferred
 * `Testimonial` type from `types/content.ts` with `import type`, never this
 * module.
 */

const DEMONSTRATION_ATTRIBUTION = "Demonstration Client" as const;

const PermissionCoverage = z.object({
  /** Reference id to the business's off-system Permission_Record. Not a FK into any table in this spec. */
  permissionRecordId: NonBlankString,
  coversText: z.boolean(),
  coversPhotograph: z.boolean(),
});

const TestimonialBase = z.object({
  id: NonBlankString,
  quote: NonBlankString,
  attribution: NonBlankString,
  clientPhoto: RecordImageSchema.optional(),
  featured: z.boolean(),
  published: z.boolean(),
});

export const TestimonialSchema = z
  .discriminatedUnion("authenticity", [
    TestimonialBase.extend({
      authenticity: z.literal("demonstration"),
      permission: PermissionCoverage.optional(), // demonstration testimonials carry no real permission record
    }),
    TestimonialBase.extend({
      authenticity: z.literal("genuine"),
      permission: PermissionCoverage, // required for every genuine record
    }),
  ])
  .superRefine((record, ctx) => {
    if (record.authenticity === "demonstration") {
      if (record.attribution !== DEMONSTRATION_ATTRIBUTION) {
        ctx.addIssue({
          code: "custom",
          path: ["attribution"],
          message: `Testimonial ${record.id}: demonstration attribution must equal "${DEMONSTRATION_ATTRIBUTION}".`,
        });
      }
      if (record.clientPhoto) {
        ctx.addIssue({
          code: "custom",
          path: ["clientPhoto"],
          message: `Testimonial ${record.id}: demonstration testimonials must not carry a client photograph.`,
        });
      }
      return;
    }

    // authenticity === "genuine"
    if (!record.permission.coversText) {
      ctx.addIssue({
        code: "custom",
        path: ["permission", "coversText"],
        message: `Testimonial ${record.id}: genuine testimonials require text Permission_Coverage.`,
      });
    }
    if (record.clientPhoto && !record.permission.coversPhotograph) {
      ctx.addIssue({
        code: "custom",
        path: ["permission", "coversPhotograph"],
        message: `Testimonial ${record.id}: a genuine testimonial with a client photograph requires photograph Permission_Coverage.`,
      });
    }
  });

export type Testimonial = z.infer<typeof TestimonialSchema>;
