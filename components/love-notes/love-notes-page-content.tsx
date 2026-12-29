import { CtaLink } from "@/components/home/cta-link";
import { PageContainer } from "@/components/layout/page-container";
import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";
import { getTestimonials } from "@/lib/content/testimonials";
import type { Testimonial } from "@/types/content";
import { AllDemoNotice } from "./all-demo-notice";
import { EmptyTestimonials } from "./empty-testimonials";
import { TestimonialQuote } from "./testimonial-quote";

const { facts, copy } = businessConfig;

/**
 * Featured Testimonials first, then the rest, keeping the source order within
 * each group: a stable partition (Requirement 6.1).
 */
export function orderTestimonials(testimonials: readonly Testimonial[]): readonly Testimonial[] {
  return [
    ...testimonials.filter((testimonial) => testimonial.featured),
    ...testimonials.filter((testimonial) => !testimonial.featured),
  ];
}

/**
 * The Love Notes page body (Requirements 6.1, 6.13 to 6.15). A Server
 * Component: it awaits `getTestimonials()`, which returns only published,
 * validated Testimonials.
 *
 * - With no published Testimonial it renders the empty state, whose booking link
 *   is the page's booking CTA (Requirements 6.14, 6.15).
 * - Otherwise it renders the all-demonstration notice when every published
 *   Testimonial is demonstration content (Requirement 6.13), the quotes in
 *   order, then the booking CTA (Requirement 6.15).
 *
 * Image loading (design: Image Loading Decision Table, `/love-notes`): no
 * `preload`. A client photograph on the first rendered Testimonial, which is
 * featured, is eager; every other photograph is lazy.
 */
export async function LoveNotesPageContent() {
  const testimonials = orderTestimonials(await getTestimonials());

  if (testimonials.length === 0) {
    return (
      <PageContainer width="narrow">
        <div className="pb-xl">
          <EmptyTestimonials />
        </div>
      </PageContainer>
    );
  }

  const allDemonstration = testimonials.every((testimonial) => testimonial.authenticity === "demonstration");

  return (
    <PageContainer width="narrow">
      {allDemonstration ? (
        <div className="mb-xl">
          <AllDemoNotice />
        </div>
      ) : null}
      <ul className="grid gap-xl">
        {testimonials.map((testimonial, index) => (
          <li key={testimonial.id}>
            <TestimonialQuote testimonial={testimonial} eagerPhoto={index === 0 && testimonial.featured} />
          </li>
        ))}
      </ul>
      <div className="py-xl">
        <CtaLink link={{ label: copy.primaryCta, href: getRoute(facts.bookingRoute).path }} />
      </div>
    </PageContainer>
  );
}
