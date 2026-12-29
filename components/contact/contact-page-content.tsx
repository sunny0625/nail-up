import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { getRoute } from "@/lib/config/page-metadata";
import { ContactChannels } from "./contact-channels";
import { ContactForm } from "./contact-form";

/**
 * The id of the visible h2 that names the Contact_Form group through
 * `aria-labelledby`. It must equal `CONTACT_MESSAGE_HEADING_ID` in
 * `contact-form.tsx`. It is repeated here as a literal because every export of
 * a "use client" module reaches a Server Component as a client reference, not
 * as its string value.
 */
const CONTACT_MESSAGE_HEADING_ID = "contact-message-heading";

/** Approved copy. */
export const CONTACT_MESSAGE_HEADING = "Message form (demonstration)";
export const ADDRESS_HOURS_NOTE = "The studio address and opening hours are awaiting business confirmation.";
export const PRIVACY_LINK_LABEL = "Privacy policy";

/** 44 by 44 CSS px target (Requirement 10.6), with the same hover underline as the Contact_Channel links. */
const privacyLinkClass =
  "inline-flex min-h-11 min-w-11 items-center underline decoration-1 underline-offset-4 transition-colors duration-(--motion-duration) ease-(--motion-ease) hover:decoration-2";

/**
 * The Contact page body (Requirements 8.1, 8.8, 8.9, 8.20 and 8.25). A Server
 * Component with no data fetching.
 *
 * - The Contact_Channels come first. No address, map or hours are shown.
 * - The Contact_Form section sits below the channels, so the primary links do
 *   not move when the form group replaces its static paragraph after
 *   hydration. It is headed by the visible h2 that names the group.
 * - This component is the only owner of the `/privacy` link. It renders it
 *   once, inside the Contact_Form section, immediately after `ContactForm`, as
 *   server-rendered markup outside `ContactForm`, so it is present with and
 *   without JavaScript.
 * - The note that the studio address and opening hours are awaiting business
 *   confirmation closes the section, after the `/privacy` link (approved order).
 *
 * No booking CTA is added (approved); the header's Book link is enough.
 */
export function ContactPageContent() {
  return (
    <PageContainer width="narrow">
      <div className="pb-lg">
        <ContactChannels />
      </div>
      <section aria-labelledby={CONTACT_MESSAGE_HEADING_ID} className="pb-xl">
        <h2 id={CONTACT_MESSAGE_HEADING_ID} className="font-serif text-3xl md:text-4xl">
          {CONTACT_MESSAGE_HEADING}
        </h2>
        <div className="mt-md">
          <ContactForm />
          <p className="mt-md">
            <Link href={getRoute("/privacy").path} className={privacyLinkClass}>
              {PRIVACY_LINK_LABEL}
            </Link>
          </p>
          <p className="mt-md">{ADDRESS_HOURS_NOTE}</p>
        </div>
      </section>
    </PageContainer>
  );
}
