import type { ImageShowcaseContent } from "@/types/homepage";
import { CtaLink } from "./cta-link";
import { DemoNotice } from "./demo-notice";
import { EditorialImage } from "./editorial-image";
import { HomeSection } from "./home-section";

type ClientCanvasSectionProps = Readonly<{
  content: ImageShowcaseContent;
}>;

/**
 * Section 9: Client Canvas. Three concept artworks in a staggered grid: the
 * first spans both columns on mobile, and the second drops lower from 768px.
 * The caption states plainly that this is not client work. The top rule keeps
 * this ivory band distinct from the ivory Love Notes band above it.
 */
export function ClientCanvasSection({ content }: ClientCanvasSectionProps) {
  const [first, second, third] = content.images;

  return (
    <HomeSection
      headingId="home-client-canvas-heading"
      eyebrow={content.eyebrow}
      heading={content.heading}
      band="ivory"
      width="wide"
      rule
    >
      <figure>
        <div className="grid grid-cols-2 gap-sm md:grid-cols-3 md:gap-md">
          <div className="col-span-2 md:col-span-1">
            <EditorialImage image={first} />
          </div>
          <div className="md:mt-lg">
            <EditorialImage image={second} />
          </div>
          <div>
            <EditorialImage image={third} />
          </div>
        </div>
        <DemoNotice notice={content.notice} as="figcaption" className="mt-sm" />
      </figure>
      <div className="mt-lg">
        <CtaLink link={content.cta} variant="secondary" compact />
      </div>
    </HomeSection>
  );
}
