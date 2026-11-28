import type { ImageShowcaseContent } from "@/types/homepage";
import { CtaLink } from "./cta-link";
import { DemoNotice } from "./demo-notice";
import { EditorialImage } from "./editorial-image";
import { HomeSection } from "./home-section";

type SignatureArtistrySectionProps = Readonly<{
  content: ImageShowcaseContent;
}>;

/**
 * Section 3: Signature Nail Artistry. Three concept artworks in a 12-column
 * large-format grid: the large image (A) takes seven columns, and B and C stack
 * in the remaining five, with C dropped lower to break the line. Below 768px
 * the images stack at full width. All three are concept artwork, captioned as
 * such, so Requirement 3.2 stays unmet until real photography exists.
 */
export function SignatureArtistrySection({ content }: SignatureArtistrySectionProps) {
  const [large, upper, lower] = content.images;

  return (
    <HomeSection
      headingId="home-signature-artistry-heading"
      eyebrow={content.eyebrow}
      heading={content.heading}
      band="ivory"
      width="wide"
    >
      <figure>
        <div className="grid gap-md md:grid-cols-12 lg:gap-lg">
          <div className="md:col-span-7">
            <EditorialImage image={large} />
          </div>
          <div className="flex flex-col gap-md md:col-span-5">
            <EditorialImage image={upper} />
            <div className="md:mt-xl">
              <EditorialImage image={lower} />
            </div>
          </div>
        </div>
        <DemoNotice notice={content.notice} as="figcaption" className="mt-sm" />
      </figure>
      <div className="mt-lg">
        <CtaLink link={content.cta} variant="text" />
      </div>
    </HomeSection>
  );
}
