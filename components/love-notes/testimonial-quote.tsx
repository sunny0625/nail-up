import { AspectFrame } from "@/components/public-pages/aspect-frame";
import { DemonstrationLabel } from "@/components/public-pages/demonstration-label";
import type { Testimonial } from "@/types/content";

/** The exact label for a genuine, permission-covered Testimonial (approved copy; Requirement 6.7). */
export const AUTHENTIC_REVIEW_LABEL = "Authentic customer review";

/**
 * Responsive `sizes` for a client photograph, which fills the content box of
 * `PageContainer width="narrow"`. That container is `max-w-narrow` (48rem) with
 * border-box sizing, so its side padding is inside the 48rem:
 * - from 768px (= 48rem), padding `md:px-lg` is 2 x 2.5rem, leaving 48rem - 5rem = 43rem;
 * - below 768px, padding `px-md` is 2 x 1.5rem, leaving 100vw - 3rem.
 * Always passed; Next.js does not render it for SVG sources.
 */
export const CLIENT_PHOTO_SIZES = "(min-width: 768px) 43rem, calc(100vw - 3rem)";

type TestimonialQuoteProps = Readonly<{
  testimonial: Testimonial;
  /** True only for the first rendered Testimonial (featured); every other photograph is lazy. */
  eagerPhoto?: boolean;
}>;

/**
 * The alt text for a client photograph. Requirement 6.3 asks that it names the
 * client, so the attribution is added in front when the supplied alt text does
 * not already contain it. Nothing else is invented.
 */
function clientPhotoAlt(alt: string, attribution: string): string {
  return alt.includes(attribution) ? alt : `${attribution}: ${alt}`;
}

/**
 * One Testimonial (Requirements 6.2 to 6.7, 6.10 and 6.12).
 *
 * - The quote is a semantic `blockquote`, attributed in a `figcaption`.
 * - A photograph appears only when the record has `clientPhoto`. The schema
 *   allows that only for a `genuine` record whose Permission_Record covers the
 *   photograph, so demonstration quotes never show one. No placeholder avatar is
 *   ever rendered.
 * - Demonstration records carry the visible "Demonstration" label; only genuine
 *   records carry "Authentic customer review".
 * - No rating, score or review count is rendered.
 */
export function TestimonialQuote({ testimonial, eagerPhoto = false }: TestimonialQuoteProps) {
  const { quote, attribution, clientPhoto, featured, authenticity } = testimonial;

  return (
    <figure>
      {clientPhoto ? (
        <div className="mb-md">
          <AspectFrame
            image={{ ...clientPhoto, alt: clientPhotoAlt(clientPhoto.alt, attribution) }}
            sizes={CLIENT_PHOTO_SIZES}
            loading={eagerPhoto ? "eager" : "lazy"}
          />
        </div>
      ) : null}
      <blockquote>
        <p className={featured ? "font-serif text-2xl md:text-4xl text-balance" : "font-serif text-xl md:text-2xl"}>
          {quote}
        </p>
      </blockquote>
      <figcaption className="mt-sm flex flex-wrap items-baseline gap-x-sm gap-y-xs">
        <span className="editorial-label text-xs">{attribution}</span>
        {authenticity === "demonstration" ? <DemonstrationLabel /> : null}
        {authenticity === "genuine" ? <span className="editorial-label text-xs text-plum">{AUTHENTIC_REVIEW_LABEL}</span> : null}
      </figcaption>
    </figure>
  );
}
