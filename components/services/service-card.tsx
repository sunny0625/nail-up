import { CtaLink } from "@/components/home/cta-link";
import { AspectFrame } from "@/components/public-pages/aspect-frame";
import { DemonstrationLabel } from "@/components/public-pages/demonstration-label";
import { SERVICE_CATEGORY_LABELS } from "@/lib/content/service-categories";
import type { Service } from "@/types/content";
import { DurationDisplay } from "./duration-display";
import { PriceDisplay } from "./price-display";

/** Responsive `sizes` for a card image in the 1 / 2 / 3-column grid (Requirement 9.3). */
export const SERVICE_CARD_IMAGE_SIZES = "(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw";

type ServiceCardProps = Readonly<{
  service: Service;
  /**
   * `true` only for the first rendered card on the page, whose image loads
   * eagerly (design: Image Loading Decision Table, `/services`). Every other
   * card image is lazy. No card uses `preload` or `priority`.
   */
  eager: boolean;
}>;

/**
 * One Service (Requirements 3.2, 3.7, 3.10 and 3.13): image, demonstration
 * label, category, title, description, price, duration and booking link.
 *
 * - The image shows the "Concept artwork" caption when its registered alt
 *   text begins "Concept artwork:" (Requirement 9.5).
 * - The visible booking text includes the service title, so the link's
 *   accessible name names the service (Requirement 10.4).
 * - The booking destination is the record's validated `bookingHref`.
 */
export function ServiceCard({ service, eager }: ServiceCardProps) {
  return (
    <article className="flex h-full flex-col">
      <AspectFrame
        image={service.image}
        sizes={SERVICE_CARD_IMAGE_SIZES}
        loading={eager ? "eager" : "lazy"}
        concept={service.image.alt.startsWith("Concept artwork:")}
      />
      <div className="mt-md flex flex-wrap items-center gap-sm">
        <p className="editorial-label text-xs">{SERVICE_CATEGORY_LABELS[service.category]}</p>
        {service.authenticity === "demonstration" ? <DemonstrationLabel /> : null}
      </div>
      <h3 className="mt-sm font-serif text-2xl">{service.title}</h3>
      <p className="mt-sm">{service.description}</p>
      <dl className="mt-md grid gap-xs">
        <div className="flex flex-wrap gap-x-sm">
          <dt className="editorial-label text-xs">Price</dt>
          <dd>
            <PriceDisplay priceCents={service.priceCents} />
          </dd>
        </div>
        <div className="flex flex-wrap gap-x-sm">
          <dt className="editorial-label text-xs">Duration</dt>
          <dd>
            <DurationDisplay durationMinutes={service.durationMinutes} />
          </dd>
        </div>
      </dl>
      <div className="mt-md">
        <CtaLink link={{ label: `Book ${service.title}`, href: service.bookingHref }} variant="secondary" />
      </div>
    </article>
  );
}
