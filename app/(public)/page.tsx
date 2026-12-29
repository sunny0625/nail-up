import { BookingCtaSection } from "@/components/home/booking-cta-section";
import { BrandIntroSection } from "@/components/home/brand-intro-section";
import { ClientCanvasSection } from "@/components/home/client-canvas-section";
import { FeaturedServicesSection } from "@/components/home/featured-services-section";
import { HeroSection } from "@/components/home/hero-section";
import { HowItWorksSection } from "@/components/home/how-it-works-section";
import { InstagramShowcaseSection } from "@/components/home/instagram-showcase-section";
import { LoveNotesSection } from "@/components/home/love-notes-section";
import { MeetTheArtistSection } from "@/components/home/meet-the-artist-section";
import { SignatureArtistrySection } from "@/components/home/signature-artistry-section";
import { YourArtSection } from "@/components/home/your-art-section";
import { homeMetadata } from "@/lib/config/page-metadata";
import { getHomepageContent } from "@/lib/content/homepage";

export const metadata = homeMetadata;

/**
 * Home: the editorial homepage, composed of its sections in the order set by
 * Requirement 1.2. Content comes from the Data_Seam (`getHomepageContent()`),
 * and the page renders inside the public layout's single `<main>`, so it adds
 * no landmark of its own.
 */
export default async function HomePage() {
  const content = await getHomepageContent();

  return (
    <>
      <HeroSection content={content.hero} />
      <BrandIntroSection content={content.brandIntro} />
      <SignatureArtistrySection content={content.signatureArtistry} />
      <FeaturedServicesSection content={content.featuredServices} />
      <YourArtSection content={content.yourArt} />
      <HowItWorksSection content={content.howItWorks} />
      <MeetTheArtistSection content={content.meetTheArtist} />
      <LoveNotesSection content={content.loveNotes} />
      <ClientCanvasSection content={content.clientCanvas} />
      <InstagramShowcaseSection content={content.instagramShowcase} />
      <BookingCtaSection content={content.bookingCta} />
    </>
  );
}
