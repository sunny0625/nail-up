import { businessConfig } from "@/lib/config/business";

const { facts } = businessConfig;

/** Added to the visible label to form the accessible name of a link that opens a new tab (approved copy). */
export const NEW_TAB_SUFFIX = " (opens in a new tab)";

/** The approved visible labels of the three Contact_Channels. */
export const CHANNEL_LABELS = {
  whatsapp: "WhatsApp",
  email: "Email",
  instagram: "Instagram",
} as const;

/**
 * Every Contact_Channel link is at least 44 by 44 CSS px (Requirements 8.7 and
 * 10.6): `inline-flex` with `min-h-11 min-w-11` centres the text in that box,
 * also when the link sits inside a sentence. The hover underline repeats the
 * Foundation `SocialLinks` pattern with the motion tokens. `text-link` is not
 * used here because it sets `display: inline-block`, which would conflict with
 * `inline-flex`.
 */
const channelLinkClass =
  "inline-flex min-h-11 min-w-11 items-center underline decoration-1 underline-offset-4 transition-colors duration-(--motion-duration) ease-(--motion-ease) hover:decoration-2";

type ChannelLinkProps = Readonly<{
  /** Visible link text. Defaults to the channel's approved label. */
  label?: string;
}>;

/**
 * An external Contact_Channel link (Requirement 8.5): it opens a new tab, with
 * `rel="noopener noreferrer"`, and its accessible name is the visible label
 * followed by the new-tab note, so the visible text stays inside the name
 * (WCAG 2.5.3).
 */
function ExternalChannelLink({ href, label }: Readonly<{ href: string; label: string }>) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label}${NEW_TAB_SUFFIX}`}
      className={channelLinkClass}
    >
      {label}
    </a>
  );
}

/** WhatsApp, destination exactly `businessConfig.facts.whatsappUrl` (Requirements 8.2 and 8.5). */
export function WhatsAppLink({ label = CHANNEL_LABELS.whatsapp }: ChannelLinkProps) {
  return <ExternalChannelLink href={facts.whatsappUrl} label={label} />;
}

/** Instagram, destination exactly `businessConfig.facts.instagramUrl`, with no added parameters (Requirements 8.4 and 8.5). */
export function InstagramLink({ label = CHANNEL_LABELS.instagram }: ChannelLinkProps) {
  return <ExternalChannelLink href={facts.instagramUrl} label={label} />;
}

/**
 * Email as a plain `mailto:` link (Requirements 8.3 and 8.6): no `target` and
 * no new-tab or external-site label, because it opens the visitor's email
 * application. The visible text defaults to the configured address.
 */
export function EmailLink({ label = facts.email }: ChannelLinkProps) {
  return (
    <a href={`mailto:${facts.email}`} className={`${channelLinkClass} break-all`}>
      {label}
    </a>
  );
}

/**
 * The Contact_Channels block of the Contact page (Requirements 8.1 to 8.8). A
 * Server Component. Every value comes from `businessConfig.facts`:
 *
 * - WhatsApp link, with the phone number beside it as plain text (no `tel:` link);
 * - the "Email" label with the configured address as the link text;
 * - Instagram link, with the configured profile URL beside it as plain text
 *   (Requirement 8.1). The URL sits outside the link so the link's visible
 *   text stays "Instagram" and remains inside its accessible name
 *   "Instagram (opens in a new tab)" (WCAG 2.5.3). `break-all` lets the URL
 *   wrap on narrow screens;
 * - the location as plain text.
 *
 * It shows no street address, map or opening hours. The note that the address
 * and hours are awaiting business confirmation belongs to the page content
 * (task 17.5). `WhatsAppLink` and `EmailLink` are reused by the Contact_Form's
 * demonstration notice and its no-JavaScript fallback.
 */
export function ContactChannels() {
  return (
    <div className="grid gap-md">
      <ul className="grid gap-sm">
        <li className="flex flex-wrap items-baseline gap-x-sm">
          <WhatsAppLink />
          <span>{facts.whatsappNumber}</span>
        </li>
        <li className="flex flex-wrap items-baseline gap-x-sm">
          <span className="editorial-label text-xs text-plum">{CHANNEL_LABELS.email}</span>
          <EmailLink />
        </li>
        <li className="flex flex-wrap items-baseline gap-x-sm">
          <InstagramLink />
          <span className="break-all">{facts.instagramUrl}</span>
        </li>
      </ul>
      <p>{facts.location}</p>
    </div>
  );
}
