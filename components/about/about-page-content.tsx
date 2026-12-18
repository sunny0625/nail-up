import Link from "next/link";
import type { ReactNode } from "react";
import { CtaLink } from "@/components/home/cta-link";
import { PageContainer } from "@/components/layout/page-container";
import { AspectFrame } from "@/components/public-pages/aspect-frame";
import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";
import { getArtistProfile } from "@/lib/content/artist-profile";
import { getServices } from "@/lib/content/services";
import { ArtistField, formatYearsOfExperience, listValue } from "./artist-field";
import { SpecialtiesSection } from "./specialties-section";

const { facts, copy } = businessConfig;

/** The exact visible label of the Contact link (approved copy). */
export const ABOUT_CONTACT_LINK_LABEL = `Contact ${facts.name}`;

/**
 * Responsive `sizes` for the artist photograph, which fills the content box of
 * `PageContainer width="narrow"`: 48rem less 2 x 2.5rem padding from 768px, and
 * 100vw less 2 x 1.5rem padding below it. Always passed; Next.js does not render
 * it for SVG sources.
 */
export const ARTIST_PHOTO_SIZES = "(min-width: 768px) 43rem, calc(100vw - 3rem)";

/** The four section headings, in their required order (Requirement 7.1). */
export const ABOUT_SECTION_HEADINGS = ["Artist introduction", "Philosophy", "Specialties", "Studio experience"] as const;

function AboutSection({ id, heading, children }: Readonly<{ id: string; heading: string; children: ReactNode }>) {
  return (
    <section aria-labelledby={id} className="py-lg">
      <h2 id={id} className="font-serif text-3xl md:text-4xl">
        {heading}
      </h2>
      <div className="mt-md">{children}</div>
    </section>
  );
}

/**
 * The About page body (Requirements 7.1 to 7.11). A Server Component: it awaits
 * `getArtistProfile()` and `getServices()`, then renders the four sections in
 * order.
 *
 * - Every Artist_Profile field comes only from the Content_Source. An absent
 *   field shows the shared Awaiting_Confirmation_State, and no artist claim is
 *   written here.
 * - Specialties are derived from the published Services' categories.
 * - The location comes from Business_Config; no street address or hours.
 * - The artist photograph appears only when supplied, with its own alt text,
 *   and is the only About image that may use `preload` (design: Image Loading
 *   Decision Table, `/about`). `preload` is passed on its own, never with
 *   `loading="lazy"`. With no photograph no image is rendered, so nothing is
 *   preloaded.
 */
export async function AboutPageContent() {
  const [profile, services] = await Promise.all([getArtistProfile(), getServices()]);
  const { name, biography, qualifications, awards, yearsOfExperience, philosophy, studioExperience, photo } = profile;

  return (
    <PageContainer width="narrow">
      <AboutSection id="about-artist-introduction" heading={ABOUT_SECTION_HEADINGS[0]}>
        {photo ? (
          <div className="mb-md">
            <AspectFrame
              image={photo}
              sizes={ARTIST_PHOTO_SIZES}
              loading="preload"
              concept={photo.alt.startsWith("Concept artwork:")}
            />
          </div>
        ) : null}
        <dl className="grid gap-md">
          <ArtistField label="Name" value={name} />
          <ArtistField label="Biography" value={biography} />
          <ArtistField label="Qualifications" value={listValue(qualifications)} />
          <ArtistField label="Awards" value={listValue(awards)} />
          <ArtistField
            label="Years of experience"
            value={yearsOfExperience === undefined ? undefined : formatYearsOfExperience(yearsOfExperience)}
          />
        </dl>
      </AboutSection>

      <AboutSection id="about-philosophy" heading={ABOUT_SECTION_HEADINGS[1]}>
        <dl className="grid gap-md">
          <ArtistField label="Philosophy" value={philosophy} />
        </dl>
      </AboutSection>

      <AboutSection id="about-specialties" heading={ABOUT_SECTION_HEADINGS[2]}>
        <SpecialtiesSection services={services} />
      </AboutSection>

      <AboutSection id="about-studio-experience" heading={ABOUT_SECTION_HEADINGS[3]}>
        <dl className="grid gap-md">
          <ArtistField label="Studio experience" value={studioExperience} />
          <ArtistField label="Location" value={facts.location} />
        </dl>
      </AboutSection>

      <div className="flex flex-wrap items-center gap-md py-xl">
        <CtaLink link={{ label: copy.primaryCta, href: getRoute(facts.bookingRoute).path }} />
        <Link href={getRoute("/contact").path} className="text-link">
          {ABOUT_CONTACT_LINK_LABEL}
        </Link>
      </div>
    </PageContainer>
  );
}
