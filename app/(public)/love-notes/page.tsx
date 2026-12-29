import type { Metadata } from "next";
import { LoveNotesPageContent } from "@/components/love-notes/love-notes-page-content";
import { PageHeader } from "@/components/public-pages/page-header";
import { businessConfig } from "@/lib/config/business";

const { name, location } = businessConfig.facts;

/**
 * The root layout's title template appends " | Nail Up", so this gives the
 * approved browser title "Love Notes | Nail Up". (The route's navigation label
 * is "The Love Notes", which would give a different title, so it is not reused
 * here.) Confirmed facts come from Business_Config rather than being re-typed
 * (Requirement 2.8).
 */
export const metadata: Metadata = {
  title: "Love Notes",
  description: `Explore Love Notes at ${name} in ${location}. Demonstration quotes are examples, not genuine client reviews.`,
};

/**
 * The Love Notes page (Requirements 1.1, 1.3, 1.7, 1.11, 6.15 and 11.2). A
 * Server Component. `LoveNotesPageContent` renders the quotes, the
 * all-demonstration notice, the empty state and the booking CTA, so this page
 * adds no CTA of its own. The homepage Love Notes section is separate and
 * unchanged (Requirement 11.7).
 */
export default function LoveNotesPage() {
  return (
    <>
      <PageHeader
        eyebrow="Love Notes"
        heading="A little love, in every detail."
        intro={`Explore Love Notes at ${name}. The examples shown here are demonstration content, not genuine client reviews.`}
      />
      <LoveNotesPageContent />
    </>
  );
}
