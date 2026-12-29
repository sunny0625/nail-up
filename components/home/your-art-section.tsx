import type { YourArtContent } from "@/types/homepage";
import { CtaLink } from "./cta-link";
import { HomeSection } from "./home-section";

type YourArtSectionProps = Readonly<{
  content: YourArtContent;
}>;

/**
 * Section 5: Your Art Introduction. The confirmed "Your Idea. Our Canvas."
 * heading in the offset split, with the supporting text and the community call
 * to action beside it. All wording comes from Business_Config, so no
 * demonstration label is needed.
 */
export function YourArtSection({ content }: YourArtSectionProps) {
  return (
    <HomeSection
      headingId="home-your-art-heading"
      eyebrow={content.eyebrow}
      heading={content.heading}
      band="blush"
      width="content"
      layout="offset"
    >
      <p className="text-base md:text-lg">{content.supportingText}</p>
      <div className="mt-lg">
        <CtaLink link={content.cta} variant="primary" compact />
      </div>
    </HomeSection>
  );
}
