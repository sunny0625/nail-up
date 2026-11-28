import type { MeetTheArtistContent } from "@/types/homepage";
import { CtaLink } from "./cta-link";
import { HomeSection } from "./home-section";

type MeetTheArtistSectionProps = Readonly<{
  content: MeetTheArtistContent;
}>;

/**
 * Section 7: Meet The Artist. A reserved section: the artist profile is not
 * confirmed, so the lead column carries only the temporary "awaiting business
 * confirmation" statement, and the second column the confirmed studio facts and
 * a link to the About page. The content type has no field for a name,
 * biography, qualifications, awards, experience or portrait, so none can render.
 */
export function MeetTheArtistSection({ content }: MeetTheArtistSectionProps) {
  return (
    <HomeSection
      headingId="home-meet-the-artist-heading"
      eyebrow={content.eyebrow}
      heading={content.heading}
      band="cream"
      width="content"
      layout="narrow-lead"
      lead={<p className="mt-md font-serif text-2xl md:text-3xl">{content.statement}</p>}
    >
      <ul className="space-y-xs text-base md:text-lg">
        {content.studioFacts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
      <div className="mt-lg">
        <CtaLink link={content.cta} variant="text" />
      </div>
    </HomeSection>
  );
}
