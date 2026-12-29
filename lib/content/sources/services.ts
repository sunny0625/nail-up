import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";
import { artistryImage01, artistryImage02, artistryImage03, feedImage04, heroAccentImage, heroMainImage } from "@/lib/content/homepage-images";
import { ServiceSchema, type Service } from "@/lib/validation/service";

/*
 * The booking route comes from Business_Config through `getRoute()`
 * (Requirement 2.8). `getRoute()` types `path` as `string`, while
 * `ServiceSchema.bookingHref` is a literal, so the value is validated here
 * with the schema's own `bookingHref` field. A successful parse narrows it to
 * the literal type without a type assertion; a failure throws at module load
 * (so in tests and the build) if the configured booking route ever stops
 * satisfying the schema.
 */
const bookingHrefResult = ServiceSchema.shape.bookingHref.safeParse(
  getRoute(businessConfig.facts.bookingRoute).path,
);
if (!bookingHrefResult.success) {
  throw new Error(
    `Service Content_Source: the configured booking route "${businessConfig.facts.bookingRoute}" does not satisfy the Service booking-route schema (ServiceSchema.shape.bookingHref).`,
  );
}
const BOOKING_HREF = bookingHrefResult.data;

/**
 * Service Content_Source (Feature Spec 03, nail-up-public-pages; design:
 * Content_Source file shape).
 *
 * TEMPORARY CONTENT, see docs/ASSUMPTIONS.md. Every record is a
 * demonstration listing, not a confirmed service. No price or duration is a
 * confirmed business fact, so `priceCents` and `durationMinutes` are omitted:
 * the Services page shows the Price_Enquiry_Message and the "Awaiting
 * business confirmation" state instead.
 *
 * Images are reused concept artwork from the homepage image registry, with
 * their registered alt text unchanged. They are not service photographs or
 * client results. No new image files are added.
 *
 * Pages never import this module directly; they use the Data_Access_Layer.
 */
export const SERVICE_RECORDS: readonly Service[] = [
  {
    id: "svc-nail-extensions",
    title: "Nail Extensions",
    description: "Demonstration listing: extensions shaped to the length and silhouette you choose.",
    image: heroMainImage,
    category: "nail-extensions",
    // priceCents and durationMinutes intentionally omitted: not yet confirmed
    bookingHref: BOOKING_HREF,
    authenticity: "demonstration",
    published: true,
  },
  {
    id: "svc-signature-sets",
    title: "Signature Sets",
    description: "Demonstration listing: a complete set designed as one look, from shape to finish.",
    image: artistryImage01,
    category: "signature-sets",
    // priceCents and durationMinutes intentionally omitted: not yet confirmed
    bookingHref: BOOKING_HREF,
    authenticity: "demonstration",
    published: true,
  },
  {
    id: "svc-custom-nail-art",
    title: "Custom Nail Art",
    description: "Demonstration listing: nail art designed around your own idea or inspiration.",
    image: artistryImage03,
    category: "custom-nail-art",
    // priceCents and durationMinutes intentionally omitted: not yet confirmed
    bookingHref: BOOKING_HREF,
    authenticity: "demonstration",
    published: true,
  },
  {
    id: "svc-maintenance-refills",
    title: "Maintenance and Refills",
    description: "Demonstration listing: upkeep for an existing set.",
    image: artistryImage02,
    category: "maintenance-and-refills",
    // priceCents and durationMinutes intentionally omitted: not yet confirmed
    bookingHref: BOOKING_HREF,
    authenticity: "demonstration",
    published: true,
  },
  {
    id: "svc-removal-repairs",
    title: "Removal and Repairs",
    description: "Demonstration listing: removal of an existing set, or repair of an individual nail.",
    image: heroAccentImage,
    category: "removal-and-repairs",
    // priceCents and durationMinutes intentionally omitted: not yet confirmed
    bookingHref: BOOKING_HREF,
    authenticity: "demonstration",
    published: true,
  },
  {
    id: "svc-signature-sets-draft",
    title: "Signature Sets (draft)",
    description: "Demonstration listing kept unpublished for testing.",
    image: feedImage04,
    category: "signature-sets",
    // priceCents and durationMinutes intentionally omitted: not yet confirmed
    bookingHref: BOOKING_HREF,
    authenticity: "demonstration",
    published: false,
  },
];
