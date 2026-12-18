import type { Metadata } from "next";
import { AboutPageContent } from "@/components/about/about-page-content";
import { PageHeader } from "@/components/public-pages/page-header";
import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";

const PATH = "/about";
const { name, location } = businessConfig.facts;

/**
 * The root layout's title template appends " | Nail Up", so the route label
 * "About" alone gives the approved browser title "About | Nail Up". Confirmed
 * facts come from Business_Config rather than being re-typed (Requirement 2.8).
 */
export const metadata: Metadata = {
  title: getRoute(PATH).label,
  description: `Learn about ${name} in ${location}, including its philosophy, specialties and studio experience. Artist profile details are awaiting business confirmation.`,
};

/**
 * The About page (Requirements 1.1, 1.3, 1.7, 1.11 and 11.2). A Server
 * Component. `AboutPageContent` renders the four sections and owns the booking
 * and Contact links, so this page adds none of its own.
 */
export default function AboutPage() {
  return (
    <>
      <PageHeader
        eyebrow={`About ${name}`}
        heading={`The heart behind ${name}.`}
        intro={`Discover the approach and experience behind ${name} in ${location}. Artist profile details are awaiting business confirmation.`}
      />
      <AboutPageContent />
    </>
  );
}
