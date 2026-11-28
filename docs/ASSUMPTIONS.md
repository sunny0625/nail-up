# Nail Up — Assumptions & Unknown Business Information

This document records technical assumptions and the business facts that are **not yet known**. Per
project rules, unknown facts are never invented — they are configurable (via the `settings` table or
environment) and clearly flagged in the UI as **"awaiting business confirmation."**

## Awaiting business confirmation (do NOT invent)

| Item | Needed for | Status |
| --- | --- | --- |
| Street address | Contact page, SEO LocalBusiness schema, map | ❓ Unknown — no map until provided |
| Opening hours | Booking availability, Contact, SEO | ❓ Unknown — booking shows request/contact fallback until set |
| Service prices (CAD) | Services page, Booking | ❓ Unknown — admin-editable, placeholders only |
| Service durations | Services, Booking slot math | ❓ Unknown — admin-editable |
| Appointment buffer times | Booking conflict rules | ❓ Unknown — admin-configurable, sensible default documented |
| Pending-hold duration | How long a pending booking reserves a slot | ❓ To be decided & documented in booking spec |
| Artist name / bio / qualifications / awards | About page | ❓ Unknown — editable placeholders, never fabricated |
| Genuine testimonials & ratings | Love Notes | ❓ Unknown — demo content clearly labelled, real ones admin-published |
| Real photography (hero, services, lookbook, artist, clients) | All visual pages | ❓ Unknown — replaceable placeholders, never copied from reference sites |
| Blocked dates / holidays | Booking availability | ❓ Unknown — admin-configurable |

## Confirmed business facts

See `.kiro/steering/product.md` (name, type, location=Brampton ON, WhatsApp +1-6473347600,
Instagram https://www.instagram.com/nailup_/, email prabhvirdi3011@gmail.com, CAD, America/Toronto,
English Canadian spelling, and all brand copy).

## Technical assumptions

- **Stack:** Next.js (App Router) + TypeScript + Tailwind + shadcn/ui + Supabase + Resend + Vercel, per `.kiro/steering/tech.md`. Exact versions pinned at install time against latest stable.
- **Booking is in-house** (no external booking service as default), with server + DB-level conflict protection.
- **Until hours/availability are configured**, the booking flow presents an appointment-**request** / contact-the-studio fallback rather than fake available times.
- **Bookings are never auto-confirmed**; an admin must approve. Statuses: pending, confirmed, completed, cancelled, no_show.
- **Artwork submissions** default to private + pending; never auto-published; two content fields only (client name, image); JPEG/PNG/WebP; ≤ 8 MB; validated server-side.
- **Initial admin** is created through a documented secure process (seed/CLI/Supabase dashboard), never a public signup route.

## Temporary compromises

### Homepage concept artwork (Feature Spec 02, nail-up-homepage)

Approved as a temporary implementation compromise (decision A in
`.kiro/specs/nail-up-homepage/design.md`).

- **What:** the homepage uses original, abstract SVG **concept artwork** in place of photography,
  because no genuine Nail Up photography exists yet.
- **Unmet requirements:** homepage Requirement **2.5** (an editorial nail photograph in the Hero) and
  Requirement **3.2** (an editorial showcase of Nail Up's artistry) stay **unmet** until genuine
  Nail Up photography is available. Their wording is unchanged.
- **Safeguards:** concept artwork is never presented as genuine client work or real Nail Up
  photography. Every artwork has alt text beginning "Concept artwork:" and a visible "Concept
  artwork" caption. The Client Canvas caption says "Not client work", and the Instagram showcase
  caption says "Not Instagram posts".
- **Follow-up, when genuine photography is available:**
  1. Replace each SVG with the real photograph (or properly licensed asset) in
     `public/images/`, with permission recorded for any client work.
  2. Update the image registry (`lib/content/homepage-images.ts`) and the marked "Homepage concept
     artwork" table in `docs/IMAGE_MANIFEST.md` with accurate alt text and dimensions.
  3. Add `sizes` to each `next/image`, and aspect-ratio frames if photo ratios differ from the
     layout.
  4. Remove the "Concept artwork" captions for the replaced images, and update the homepage tests
     that expect concept artwork (alt prefix, captions, SVG asset rules).
  5. Re-verify Requirements 2.5 and 3.2 and mark them met.

### Homepage temporary development copy (Feature Spec 02, nail-up-homepage)

The following homepage wording is **temporary development content, not approved launch copy**. It
labels or stands in for unconfirmed content and must be replaced with owner-approved copy, or
removed with the content it labels, before launch. The full list is in the "Homepage copy" table of
`.kiro/specs/nail-up-homepage/design.md`.

| Wording | Replaced or removed when |
| --- | --- |
| "Demonstration" notice and "Details awaiting business confirmation." (Featured Services) | The owner confirms the service menu |
| "Draft process" notice (How It Works) | The owner confirms the booking steps |
| "Artist profile awaiting business confirmation." (Meet The Artist) | The owner approves the artist profile |
| "Concept artwork" captions (Hero, Signature Nail Artistry, Client Canvas, Instagram showcase) | Genuine photography or approved client work replaces the concept artwork |

The Instagram showcase heading "A Little Nail Inspiration" is approved copy, used until genuine
Instagram content is available.

## Reference sites

Studied for inspiration only (service presentation, photography, navigation, galleries, booking UX,
responsiveness, CTAs): nailashes.in, naildit.in, and Bodycraft nail care. Nail Up's identity, code,
structure, copy, and images are entirely original. If a reference is inaccessible, note it and
continue with the rest.
