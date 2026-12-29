import { SERVICE_CATEGORY_LABELS, type ServiceCategoryValue } from "@/lib/content/service-categories";
import type { Service } from "@/types/content";
import { ServiceCard } from "./service-card";

type ServiceCategorySectionProps = Readonly<{
  category: ServiceCategoryValue;
  /** The published Services in this category, in display order. */
  services: readonly Service[];
  /** `true` when this section's first card is the first card on the page (its image loads eagerly). */
  containsFirstCard: boolean;
}>;

/**
 * One Service_Category: an `h2` with the category's display label and a grid
 * of its Service cards (Requirements 3.1 and 3.11). One column below 768px,
 * two from 768px and three from 1024px. A category with no Services renders
 * nothing.
 */
export function ServiceCategorySection({ category, services, containsFirstCard }: ServiceCategorySectionProps) {
  if (services.length === 0) return null;
  const headingId = `service-category-${category}`;
  return (
    <section aria-labelledby={headingId} className="py-lg">
      <h2 id={headingId} className="font-serif text-3xl md:text-4xl">
        {SERVICE_CATEGORY_LABELS[category]}
      </h2>
      <ul className="mt-lg grid grid-cols-1 gap-lg md:grid-cols-2 lg:grid-cols-3">
        {services.map((service, index) => (
          <li key={service.id}>
            <ServiceCard service={service} eager={containsFirstCard && index === 0} />
          </li>
        ))}
      </ul>
    </section>
  );
}
