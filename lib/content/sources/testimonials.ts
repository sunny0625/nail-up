import { businessConfig } from "@/lib/config/business";
import type { Testimonial } from "@/lib/validation/testimonial";

/**
 * Testimonial Content_Source (Feature Spec 03, nail-up-public-pages; design:
 * Content_Source file shape; Requirements 6.9 to 6.11 and 6.16).
 *
 * TEMPORARY CONTENT, see docs/ASSUMPTIONS.md. Every record is a
 * demonstration placeholder, not a customer statement: the attribution is
 * exactly "Demonstration Client", there is no client photograph and no
 * permission record, and each quote says it is placeholder text. No genuine
 * testimonial may be added until the business supplies verified feedback
 * whose Permission_Record covers the text (and, separately, any photograph).
 *
 * The studio name is taken from Business_Config rather than re-typed
 * (Requirement 2.8).
 *
 * Pages never import this module directly; they use the Data_Access_Layer.
 */
export const TESTIMONIAL_RECORDS: readonly Testimonial[] = [
  {
    id: "demo-note-01",
    quote: "Demonstration placeholder: this space is reserved for a genuine client note, shared with permission.",
    attribution: "Demonstration Client",
    featured: true,
    published: true,
    authenticity: "demonstration",
  },
  {
    id: "demo-note-02",
    quote: `Demonstration placeholder: genuine Love Notes from ${businessConfig.facts.name} clients will appear here once they are shared and approved.`,
    attribution: "Demonstration Client",
    featured: true,
    published: true,
    authenticity: "demonstration",
  },
  {
    id: "demo-note-03",
    quote: "Demonstration placeholder: this sample text shows how a client note will look on this page.",
    attribution: "Demonstration Client",
    featured: false,
    published: true,
    authenticity: "demonstration",
  },
  {
    id: "demo-note-04",
    quote: "Demonstration placeholder: an unpublished sample note, kept for layout testing.",
    attribution: "Demonstration Client",
    featured: false,
    published: false,
    authenticity: "demonstration",
  },
];
