import type { BookingCtaContent } from "@/types/homepage";
import { CtaLink } from "./cta-link";
import { HomeSection } from "./home-section";

type BookingCtaSectionProps = Readonly<{
  content: BookingCtaContent;
}>;

/**
 * Section 11: Booking Call-To-Action. The closing prompt on a champagne band:
 * the plum focus ring and the espresso primary button both keep their contrast
 * there, which an espresso band would not allow (design decision D1).
 */
export function BookingCtaSection({ content }: BookingCtaSectionProps) {
  return (
    <HomeSection
      headingId="home-booking-cta-heading"
      eyebrow={content.eyebrow}
      heading={content.heading}
      size="display"
      band="champagne"
      width="narrow"
      align="center"
    >
      <CtaLink link={content.cta} variant="primary" />
    </HomeSection>
  );
}
