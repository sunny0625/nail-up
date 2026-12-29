import { z } from "zod";
import { DurationMinutes, NonBlankString, PriceCents, RecordImageSchema } from "@/lib/validation/shared";

/**
 * Service Content_Schema (Feature Spec 03, nail-up-public-pages; design: Data
 * Models, Service; Requirements 2.1, 3.1 and 3.9).
 *
 * Server-side only by convention: client components import the inferred
 * `Service` type from `types/content.ts` with `import type`, never this module.
 */

/**
 * The five Service_Categories. The enum order is the fixed display order of
 * the Services page (Requirement 3.1); the Data_Access_Layer sorts by it.
 */
export const ServiceCategory = z.enum([
  "nail-extensions",
  "signature-sets",
  "custom-nail-art",
  "maintenance-and-refills",
  "removal-and-repairs",
]);

export const ServiceSchema = z.object({
  id: NonBlankString,
  title: NonBlankString,
  description: NonBlankString,
  image: RecordImageSchema, // content image only; requires non-blank alt text
  category: ServiceCategory,
  priceCents: PriceCents.optional(), // absent => Price_Enquiry_Message
  durationMinutes: DurationMinutes.optional(), // absent => "Awaiting business confirmation"
  bookingHref: z.literal("/book"), // always Business_Config's booking route
  authenticity: z.enum(["demonstration", "confirmed"]),
  published: z.boolean(),
});

export type Service = z.infer<typeof ServiceSchema>;
