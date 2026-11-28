import type { HeroContent } from "@/types/homepage";
import { CtaLink } from "./cta-link";
import { DemoNotice } from "./demo-notice";
import { EditorialImage } from "./editorial-image";
import { HomeSection } from "./home-section";

type HeroSectionProps = Readonly<{
  content: HeroContent;
}>;

/**
 * Section 1: Hero. The page's only h1, the supporting statement and the two
 * calls to action, beside a layered editorial composition: the main concept
 * artwork (the single preloaded image) with the accent artwork overlapping its
 * lower-left corner from 768px up.
 *
 * The accent is positioned inside the image wrapper, which sits entirely in the
 * second grid column, and the wrapper's left padding shifts the main image
 * right. The accent therefore overlaps only the main image and can never reach
 * the text, a CTA or the column gap. No negative offsets are used.
 */
export function HeroSection({ content }: HeroSectionProps) {
  return (
    <HomeSection
      headingId="home-hero-heading"
      eyebrow={content.eyebrow}
      heading={content.heading}
      level={1}
      band="ivory"
      width="wide"
      layout="half"
      lead={
        <>
          <p className="mt-md max-w-narrow text-lg md:text-xl">{content.supportingStatement}</p>
          <div className="mt-lg flex flex-wrap gap-sm">
            <CtaLink link={content.primaryCta} variant="primary" />
            <CtaLink link={content.secondaryCta} variant="secondary" />
          </div>
        </>
      }
    >
      <figure>
        <div className="relative md:pl-xl xl:pl-2xl">
          <EditorialImage image={content.mainImage} loading="preload" />
          <div className="absolute left-0 bottom-lg w-2/5 hidden md:block shadow-soft">
            <EditorialImage image={content.accentImage} />
          </div>
        </div>
        <DemoNotice notice={content.notice} as="figcaption" className="mt-sm md:pl-xl xl:pl-2xl" />
      </figure>
    </HomeSection>
  );
}
