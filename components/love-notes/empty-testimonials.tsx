import { CtaLink } from "@/components/home/cta-link";
import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";

const { facts, copy } = businessConfig;

/**
 * The exact empty-state invitation (approved copy; Requirement 6.14). The studio
 * name comes from Business_Config rather than being re-typed (Requirement 2.8).
 */
export const EMPTY_TESTIMONIALS_MESSAGE = `Love notes from ${facts.name} clients will appear here once genuine reviews are shared and approved.`;

/**
 * Shown in place of the quotes when no Testimonial is published (Requirement
 * 6.14): the invitation and a link to the booking route, labelled with the
 * approved primary CTA. The destination comes from `getRoute()`.
 */
export function EmptyTestimonials() {
  return (
    <div className="border-hairline rounded-sm p-lg md:p-xl">
      <p className="text-base md:text-lg">{EMPTY_TESTIMONIALS_MESSAGE}</p>
      <div className="mt-md">
        <CtaLink link={{ label: copy.primaryCta, href: getRoute(facts.bookingRoute).path }} />
      </div>
    </div>
  );
}
