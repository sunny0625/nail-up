import type { Metadata } from "next";
import { CtaLink } from "@/components/home/cta-link";
import { PageContainer } from "@/components/layout/page-container";
import { LookbookGallery } from "@/components/lookbook/lookbook-gallery";
import { PageHeader } from "@/components/public-pages/page-header";
import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";
import { getLookbookItems } from "@/lib/content/lookbook";

const PATH = "/lookbook";
const { facts, copy } = businessConfig;

/**
 * The root layout's title template appends " | Nail Up", so the route label
 * alone gives the browser title "Lookbook | Nail Up". Confirmed facts come from
 * Business_Config rather than being re-typed (Requirement 2.8).
 */
export const metadata: Metadata = {
  title: getRoute(PATH).label,
  description:
    "Explore Nail Up's lookbook of nail-extension and nail-art styles in Brampton, Ontario, Canada. Concept artwork is demonstration content, not client work.",
};

/**
 * The Lookbook page (Requirements 1.1, 1.3, 4.14 and 11.2). A Server Component:
 * it awaits `getLookbookItems()`, which returns only published, validated
 * items in display order, and hands them to the single `LookbookGallery`
 * client island. The server HTML already contains every published item, so the
 * gallery is complete without JavaScript (Requirements 4.15 and 4.16).
 */
export default async function LookbookPage() {
  const items = await getLookbookItems();

  return (
    <>
      <PageHeader
        eyebrow={getRoute(PATH).label}
        heading={copy.tagline}
        intro={`Browse the ${facts.name} lookbook by style. Images marked as concept artwork are demonstration content, not ${facts.name} client work.`}
      />
      <PageContainer width="content">
        <LookbookGallery items={items} />
        <div className="py-xl">
          <CtaLink link={{ label: copy.primaryCta, href: getRoute(facts.bookingRoute).path }} />
        </div>
      </PageContainer>
    </>
  );
}
