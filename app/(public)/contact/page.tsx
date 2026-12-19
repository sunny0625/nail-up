import type { Metadata } from "next";
import { ContactPageContent } from "@/components/contact/contact-page-content";
import { PageHeader } from "@/components/public-pages/page-header";
import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";

const PATH = "/contact";
const { name, location } = businessConfig.facts;

/**
 * The root layout's title template appends " | Nail Up", so the route label
 * "Contact" gives the approved browser title "Contact | Nail Up". Confirmed
 * facts come from Business_Config rather than being re-typed (Requirement 2.8).
 */
export const metadata: Metadata = {
  title: getRoute(PATH).label,
  description: `Contact ${name} in ${location}, for questions about nail extensions, custom nail art and appointments.`,
};

/**
 * The Contact page (Requirements 1.1, 1.7, 1.11, 8 and 13.13). A Server
 * Component; the only Client Component inside it is the Contact_Form.
 */
export default function ContactPage() {
  return (
    <>
      <PageHeader
        eyebrow="Contact"
        heading="Let's make something lovely."
        intro={`Have a question about nail extensions, custom nail art or your next appointment? Get in touch with ${name}. We'd love to hear from you.`}
      />
      <ContactPageContent />
    </>
  );
}
