import type { LoveNotesContent } from "@/types/homepage";
import { CtaLink } from "./cta-link";
import { HomeSection } from "./home-section";

type LoveNotesSectionProps = Readonly<{
  content: LoveNotesContent;
}>;

/**
 * Section 8: The Love Notes. A centred invitation panel and a link to the Love
 * Notes page. No testimonial, quote, client name or rating is rendered, because
 * genuine reviews do not exist yet and the content type has no field for them.
 * The panel is a true statement, not demonstration content, so it needs no demo
 * label.
 */
export function LoveNotesSection({ content }: LoveNotesSectionProps) {
  return (
    <HomeSection
      headingId="home-love-notes-heading"
      eyebrow={content.eyebrow}
      heading={content.heading}
      band="ivory"
      width="narrow"
      align="center"
    >
      <div className="border-hairline rounded-sm p-lg md:p-xl">
        <p className="text-base md:text-lg">{content.invitation}</p>
        <div className="mt-md">
          <CtaLink link={content.cta} variant="text" />
        </div>
      </div>
    </HomeSection>
  );
}
