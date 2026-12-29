import type { Metadata } from "next";
import { PageHeader } from "@/components/public-pages/page-header";
import { ServicesPageContent } from "@/components/services/services-page-content";
import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";

const PATH = "/services";
const { name, location } = businessConfig.facts;

/**
 * The root layout's title template appends " | Nail Up", so the route label
 * alone gives the browser title "Services | Nail Up". Confirmed facts come
 * from Business_Config rather than being re-typed (Requirement 2.8).
 */
export const metadata: Metadata = {
  title: getRoute(PATH).label,
  description: `Explore nail extensions and nail art services at ${name} in ${location}. Prices and appointment durations are awaiting business confirmation.`,
};

/** The Services page (Requirements 1.1, 1.3, 3.1 and 11.2). A Server Component. */
export default function ServicesPage() {
  return (
    <>
      <PageHeader
        eyebrow="Services"
        heading="The service menu"
        intro={`Explore the ${name} service menu, from nail extensions to custom nail art. Pricing and appointment durations are awaiting business confirmation.`}
      />
      <ServicesPageContent />
    </>
  );
}
