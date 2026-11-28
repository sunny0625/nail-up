/**
 * Homepage Data_Seam types (Feature Spec 02, nail-up-homepage).
 *
 * Types only: no runtime code lives in this directory. The values are supplied
 * by `getHomepageContent()` in `lib/content/homepage.ts`, so a future Supabase
 * source can replace the in-code Temporary_Content without changing any
 * Section_Component prop interface.
 *
 * Unconfirmed facts are omitted by construction: no type below has a field for
 * a price, duration, artist name, biography, qualifications, awards,
 * experience, portrait, testimonial text, author or rating, so none can be
 * rendered by accident.
 */

/* ── Images ────────────────────────────────────────────────────────────────── */

interface ImageBase {
  readonly src: string; // e.g. "/images/hero/concept-hero-main.svg"
  readonly width: number; // intrinsic px; reserves layout space
  readonly height: number; // intrinsic px
}

/** An image that conveys content. Its alt text must equal its manifest row. */
export interface ContentImage extends ImageBase {
  readonly kind: "content";
  readonly alt: string; // non-empty; begins "Concept artwork:" for concept artwork
}

/** A purely decorative image, rendered with `alt=""`. */
export interface DecorativeImage extends ImageBase {
  readonly kind: "decorative";
}

export type HomepageImage = ContentImage | DecorativeImage;

/* ── Labels and links ──────────────────────────────────────────────────────── */

/** A visible demonstration / draft label. */
export interface DemoNotice {
  readonly title: string; // "Concept artwork", "Demonstration", "Draft process"
  readonly text: string;
}

/** An internal link. `href` always comes from Business_Config or `getRoute()`. */
export interface InternalLink {
  readonly label: string;
  readonly href: string;
}

/** An external link that opens in a new browsing context. */
export interface ExternalLink {
  readonly label: string; // visible text
  readonly accessibleLabel: string; // `${label} (opens in a new tab)`
  readonly href: string;
}

/* ── Sections ──────────────────────────────────────────────────────────────── */

interface SectionBase {
  readonly eyebrow: string;
  readonly heading: string;
}

/** Section 1: Hero. */
export interface HeroContent extends SectionBase {
  readonly supportingStatement: string;
  readonly primaryCta: InternalLink;
  readonly secondaryCta: InternalLink;
  readonly mainImage: ContentImage; // the only preloaded image
  readonly accentImage: HomepageImage;
  readonly notice: DemoNotice;
}

/** Section 2: Brand Introduction. */
export interface BrandIntroContent extends SectionBase {
  readonly facts: readonly string[]; // facts.name, facts.type, facts.location
}

/** Sections 3 and 9: Signature Nail Artistry and Client Canvas. */
export interface ImageShowcaseContent extends SectionBase {
  readonly images: readonly HomepageImage[];
  readonly notice: DemoNotice;
  readonly cta: InternalLink;
}

/** A service category preview. Deliberately has no price or duration field. */
export interface ServiceCategoryPreview {
  readonly id: string;
  readonly name: string;
  readonly status: "demonstration" | "confirmed";
  readonly summary?: string; // shown instead of the pending line once confirmed
  readonly href?: string;
}

/** Section 4: Featured Services. */
export interface FeaturedServicesContent extends SectionBase {
  readonly categories: readonly ServiceCategoryPreview[]; // at least one
  readonly pendingLine: string; // shown for items without a summary
  readonly notice?: DemoNotice; // present while any category is "demonstration"
  readonly cta: InternalLink;
}

/** Section 5: Your Art Introduction. */
export interface YourArtContent extends SectionBase {
  readonly supportingText: string;
  readonly cta: InternalLink;
}

export interface ProcessStep {
  readonly title: string;
  readonly description: string;
}

/** Section 6: How It Works. */
export interface HowItWorksContent extends SectionBase {
  /** At least three steps (Requirement 3.5). */
  readonly steps: readonly [ProcessStep, ProcessStep, ProcessStep, ...ProcessStep[]];
  readonly notice: DemoNotice;
}

/**
 * Section 7: Meet The Artist. No name, biography, qualifications, awards,
 * experience or portrait fields.
 */
export interface MeetTheArtistContent extends SectionBase {
  readonly statement: string; // contains "awaiting business confirmation"
  readonly studioFacts: readonly string[]; // facts.type, facts.location
  readonly cta: InternalLink;
}

/** Section 8: The Love Notes. No testimonial, author or rating fields. */
export interface LoveNotesContent extends SectionBase {
  readonly invitation: string;
  readonly cta: InternalLink;
}

/** Section 10: Instagram-Inspired Showcase. */
export interface InstagramShowcaseContent extends SectionBase {
  readonly images: readonly HomepageImage[];
  readonly notice: DemoNotice;
  readonly profileLink: ExternalLink;
}

/** Section 11: Booking Call-To-Action. */
export interface BookingCtaContent extends SectionBase {
  readonly cta: InternalLink;
}

/** The whole homepage, in render order (Requirement 1.2). */
export interface HomepageContent {
  readonly hero: HeroContent;
  readonly brandIntro: BrandIntroContent;
  readonly signatureArtistry: ImageShowcaseContent;
  readonly featuredServices: FeaturedServicesContent;
  readonly yourArt: YourArtContent;
  readonly howItWorks: HowItWorksContent;
  readonly meetTheArtist: MeetTheArtistContent;
  readonly loveNotes: LoveNotesContent;
  readonly clientCanvas: ImageShowcaseContent;
  readonly instagramShowcase: InstagramShowcaseContent;
  readonly bookingCta: BookingCtaContent;
}
