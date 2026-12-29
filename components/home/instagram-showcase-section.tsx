import type { InstagramShowcaseContent } from "@/types/homepage";
import { DemoNotice } from "./demo-notice";
import { EditorialImage } from "./editorial-image";
import { HomeSection } from "./home-section";

type InstagramShowcaseSectionProps = Readonly<{
  content: InstagramShowcaseContent;
}>;

/**
 * Section 10: Instagram-Inspired Showcase. Four concept tiles that are not
 * links, so none can be mistaken for a real post, captioned "Not Instagram
 * posts". The profile link is a plain external `<a>` rather than `CtaLink`
 * (which wraps `next/link` for internal routes). Its accessible name starts
 * with the visible text (WCAG 2.5.3) and says it opens in a new tab.
 */
export function InstagramShowcaseSection({ content }: InstagramShowcaseSectionProps) {
  return (
    <HomeSection
      headingId="home-instagram-showcase-heading"
      eyebrow={content.eyebrow}
      heading={content.heading}
      band="cream"
      width="wide"
    >
      <figure>
        <div className="grid grid-cols-2 gap-sm md:grid-cols-4 md:gap-md">
          {content.images.map((image) => (
            <EditorialImage key={image.src} image={image} />
          ))}
        </div>
        <DemoNotice notice={content.notice} as="figcaption" className="mt-sm" />
      </figure>
      <div className="mt-lg">
        <a
          href={content.profileLink.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={content.profileLink.accessibleLabel}
          className="button-secondary text-sm"
        >
          {content.profileLink.label}
        </a>
      </div>
    </HomeSection>
  );
}
