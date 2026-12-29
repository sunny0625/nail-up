import Link from "next/link";
import type { FeaturedServicesContent } from "@/types/homepage";
import { CtaLink } from "./cta-link";
import { DemoNotice } from "./demo-notice";
import { HomeSection } from "./home-section";

type FeaturedServicesSectionProps = Readonly<{
  content: FeaturedServicesContent;
}>;

/**
 * Section 4: Featured Services. The demonstration notice, then the service
 * categories in two columns from 768px. Each item shows a numeral, its name and
 * either its confirmed summary or the pending line. The content type has no
 * price or duration field, so neither can appear here.
 */
export function FeaturedServicesSection({ content }: FeaturedServicesSectionProps) {
  return (
    <HomeSection
      headingId="home-featured-services-heading"
      eyebrow={content.eyebrow}
      heading={content.heading}
      band="cream"
      width="content"
    >
      {content.notice ? <DemoNotice notice={content.notice} /> : null}
      <ul className="mt-lg grid md:grid-cols-2 md:gap-x-lg">
        {content.categories.map((category, index) => (
          <li key={category.id} className="border-t border-espresso/15 py-md">
            <span aria-hidden="true" className="block font-serif text-4xl text-plum">
              {String(index + 1).padStart(2, "0")}
            </span>
            <h3 className="mt-sm font-serif text-2xl">
              {category.href ? (
                <Link href={category.href} className="text-link">
                  {category.name}
                </Link>
              ) : (
                category.name
              )}
            </h3>
            <p className="mt-xs text-base md:text-lg">{category.summary ?? content.pendingLine}</p>
          </li>
        ))}
      </ul>
      <div className="mt-lg">
        <CtaLink link={content.cta} variant="text" />
      </div>
    </HomeSection>
  );
}
