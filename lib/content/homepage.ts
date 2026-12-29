import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";
import type { DemoNotice, HomepageContent } from "@/types/homepage";
import {
  artistryImage01,
  artistryImage02,
  artistryImage03,
  canvasImage01,
  canvasImage02,
  canvasImage03,
  feedImage01,
  feedImage02,
  feedImage03,
  feedImage04,
  heroAccentImage,
  heroMainImage,
} from "./homepage-images";

const { copy, facts } = businessConfig;

/**
 * TEMPORARY DEVELOPMENT COPY: NOT APPROVED LAUNCH COPY.
 *
 * Every string here labels or stands in for content the business has not
 * confirmed yet (see the "Homepage copy" table in
 * `.kiro/specs/nail-up-homepage/design.md` and `docs/ASSUMPTIONS.md`). It
 * exists so unconfirmed content is never fabricated or left unlabelled during
 * development. Each entry must be replaced with owner-approved copy, or removed
 * together with the content it labels, before launch:
 *
 * - concept-artwork captions: when genuine Nail Up photography or approved
 *   client work replaces the concept artwork;
 * - services notice and pending line: when the full service menu, prices and
 *   durations are confirmed;
 * - draft-process notice: when the owner confirms the booking workflow;
 * - artist statement: when the owner approves the artist profile.
 *
 * All temporary development wording lives in this block and nowhere else.
 */
export const TEMPORARY_DEVELOPMENT_COPY: Readonly<{
  heroCaption: DemoNotice;
  signatureArtistryCaption: DemoNotice;
  clientCanvasCaption: DemoNotice;
  instagramShowcaseCaption: DemoNotice;
  servicesNotice: DemoNotice;
  servicesPendingLine: string;
  draftProcessNotice: DemoNotice;
  artistProfileStatement: string;
}> = {
  heroCaption: {
    title: "Concept artwork",
    text: `${facts.name} photography is coming soon.`,
  },
  signatureArtistryCaption: {
    title: "Concept artwork",
    text: `${facts.name} photography is coming soon.`,
  },
  clientCanvasCaption: {
    title: "Concept artwork",
    text: "Not client work. Approved client designs will appear here with their permission.",
  },
  instagramShowcaseCaption: {
    title: "Concept artwork",
    text: "Not Instagram posts. See the real feed on Instagram.",
  },
  servicesNotice: {
    title: "Demonstration",
    text: `The ${facts.name} service menu, prices and durations are awaiting business confirmation.`,
  },
  servicesPendingLine: "Details awaiting business confirmation.",
  draftProcessNotice: {
    title: "Draft process",
    text: "The exact booking steps are awaiting business confirmation.",
  },
  artistProfileStatement: "Artist profile awaiting business confirmation.",
};

/**
 * Data_Seam: the single source of homepage content.
 *
 * Section components receive slices of `HomepageContent` as props and never
 * import this module or Business_Config, so a future Supabase-backed version
 * can replace the in-code Temporary_Content here without changing any
 * Section_Component interface. It is `async` now so that replacement keeps the
 * same signature.
 *
 * Confirmed facts and brand copy are taken by reference from Business_Config,
 * and internal paths from `getRoute()` (which fails the build for an unknown
 * path). This module performs no fetch, reads no environment variable and has
 * no database or Supabase access.
 */
export async function getHomepageContent(): Promise<HomepageContent> {
  const lookbook = getRoute("/lookbook");
  const services = getRoute("/services");
  const yourArt = getRoute("/your-art");
  const about = getRoute("/about");
  const loveNotes = getRoute("/love-notes");
  const temporary = TEMPORARY_DEVELOPMENT_COPY;
  const instagramLabel = `Follow ${facts.name} on Instagram`;

  return {
    hero: {
      eyebrow: facts.location,
      heading: copy.homepageHeadline,
      supportingStatement: copy.supportingStatement,
      primaryCta: { label: copy.primaryCta, href: facts.bookingRoute },
      secondaryCta: { label: copy.secondaryCta, href: lookbook.path },
      mainImage: heroMainImage,
      accentImage: heroAccentImage,
      notice: temporary.heroCaption,
    },

    brandIntro: {
      eyebrow: "The Studio",
      heading: copy.tagline,
      facts: [facts.name, facts.type, facts.location],
    },

    signatureArtistry: {
      eyebrow: "Editorial",
      heading: "Signature Nail Artistry",
      images: [artistryImage01, artistryImage02, artistryImage03],
      notice: temporary.signatureArtistryCaption,
      cta: { label: copy.secondaryCta, href: lookbook.path },
    },

    featuredServices: {
      eyebrow: "Services",
      heading: "Featured Services",
      // Approved names; they stay demonstration items until the full service
      // menu, prices and durations are confirmed.
      categories: [
        { id: "nail-extensions", name: "Nail Extensions", status: "demonstration" },
        { id: "custom-nail-art", name: "Custom Nail Art", status: "demonstration" },
      ],
      pendingLine: temporary.servicesPendingLine,
      notice: temporary.servicesNotice,
      cta: { label: "View services", href: services.path },
    },

    yourArt: {
      eyebrow: "Your Art",
      heading: copy.yourArtHeading,
      supportingText: copy.yourArtSupporting,
      cta: { label: copy.communityCta, href: yourArt.path },
    },

    howItWorks: {
      eyebrow: "The Process",
      heading: "How It Works",
      steps: [
        {
          title: "Find your inspiration.",
          description: "Browse the lookbook or bring a design you love.",
        },
        {
          title: "Send a booking request.",
          description: "Share the set you have in mind and when you would like to come in.",
        },
        {
          title: "We review your request.",
          description: `${facts.name} reviews every request and contacts you. Your appointment is confirmed only once ${facts.name} approves it.`,
        },
        {
          title: "Get ready to wear your art.",
          description:
            "Arrive for your confirmed appointment and leave with a set designed around your style.",
        },
      ],
      notice: temporary.draftProcessNotice,
    },

    meetTheArtist: {
      eyebrow: "The Artist",
      heading: "Meet The Artist",
      statement: temporary.artistProfileStatement,
      studioFacts: [facts.type, facts.location],
      cta: { label: `About ${facts.name}`, href: about.path },
    },

    loveNotes: {
      eyebrow: "Client Words",
      heading: loveNotes.label,
      invitation: `Love notes from ${facts.name} clients will appear here once genuine reviews are shared and approved.`,
      cta: { label: `Visit ${loveNotes.label}`, href: loveNotes.path },
    },

    clientCanvas: {
      eyebrow: "Community",
      heading: "Client Canvas",
      images: [canvasImage01, canvasImage02, canvasImage03],
      notice: temporary.clientCanvasCaption,
      cta: { label: copy.communityCta, href: yourArt.path },
    },

    instagramShowcase: {
      eyebrow: "Instagram",
      heading: "A Little Nail Inspiration",
      images: [feedImage01, feedImage02, feedImage03, feedImage04],
      notice: temporary.instagramShowcaseCaption,
      profileLink: {
        label: instagramLabel,
        accessibleLabel: `${instagramLabel} (opens in a new tab)`,
        href: facts.instagramUrl,
      },
    },

    bookingCta: {
      eyebrow: "Booking",
      heading: "Ready for Your Next Set?",
      cta: { label: copy.primaryCta, href: facts.bookingRoute },
    },
  };
}
