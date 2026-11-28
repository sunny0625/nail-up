import type { BrandIntroContent } from "@/types/homepage";
import { HomeSection } from "./home-section";

type BrandIntroSectionProps = Readonly<{
  content: BrandIntroContent;
}>;

/**
 * Section 2: Brand Introduction. The tagline as a display heading beside the
 * confirmed business facts. There is deliberately no descriptive paragraph:
 * anything beyond Business_Config would be unapproved brand copy. On large
 * screens a hairline rule separates the facts from the heading.
 */
export function BrandIntroSection({ content }: BrandIntroSectionProps) {
  return (
    <HomeSection
      headingId="home-brand-intro-heading"
      eyebrow={content.eyebrow}
      heading={content.heading}
      size="display"
      band="cream"
      width="content"
      layout="wide-lead"
    >
      <ul className="space-y-xs text-base md:text-lg lg:border-l lg:border-espresso/15 lg:pl-lg">
        {content.facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
    </HomeSection>
  );
}
