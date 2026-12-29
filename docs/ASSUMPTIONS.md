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

### Public pages demonstration content (Feature Spec 03, nail-up-public-pages)

The five public pages (`/services`, `/lookbook`, `/love-notes`, `/about`, `/contact`) read in-code
temporary content through the Data_Access_Layer (`lib/content/*.ts`, backed by
`lib/content/sources/*.ts`). Every record is **demonstration content**, visibly labelled, and none of
it is confirmed business information.

| Content | Source | What it is today |
| --- | --- | --- |
| Services | `lib/content/sources/services.ts` | Six demonstration listings, one or more per Service_Category (five published, one unpublished draft). Each published listing shows a "Demonstration" label. |
| Lookbook | `lib/content/sources/lookbook-items.ts` | Six demonstration items using concept artwork (five published, one unpublished). French, Chrome, Minimal, 3D Art and Bridal have published items. Aura, Bold, Custom and Seasonal are empty for now and show the empty-category message. |
| Love Notes | `lib/content/sources/testimonials.ts` | Four demonstration placeholders (three published, two of them featured). The attribution is exactly "Demonstration Client", each quote begins "Demonstration placeholder: ", and there is no client photograph or permission record. Each published placeholder shows a "Demonstration" label. No genuine testimonial exists. |
| About | `lib/content/sources/artist-profile.ts` | One Artist_Profile record with every field absent. |

**Unconfirmed facts stay absent (never invented).**

- **Prices and durations:** omitted from every Service. The Services page shows the
  Price_Enquiry_Message (a link to `/contact`) instead of a price, and "Awaiting business
  confirmation" instead of a duration.
- **Artist details:** name, biography, qualifications, awards, years of experience, philosophy,
  studio experience and photograph are all absent. The About page shows "Awaiting business
  confirmation" for each of the seven text fields, and shows no photograph. Specialties are derived
  only from the categories of published Services.
- **Street address and opening hours:** shown on no page. The Contact page shows the note "The
  studio address and opening hours are awaiting business confirmation."
- **When the business confirms a fact,** add it to the matching Content_Source record. Never use an
  empty string or an empty list as a placeholder: the schemas reject them.

**Price_Enquiry_Message wording (assumption for review).** The text "Contact Nail Up for pricing."
(`PRICE_ENQUIRY_MESSAGE` in `lib/formatting/price.ts`) is not fixed by the requirements or the
design. It contains no price, figure or currency symbol. Its link destination comes separately from
`getRoute("/contact").path`.

**Contact_Form is a demonstration group of controls, not an HTML form.** On 2026-11-30 the user
chose Option 2: the Contact_Form on `/contact` has no `<form>` element, no submit control and no
submit event. It is an accessible `role="group"` named by the "Message form (demonstration)"
heading, with Name, Email and Message fields and two `type="button"` buttons, "Check message" and
"Clear".

- It validates in the browser only, with Zod. It sends, stores and logs nothing, and has no
  honeypot or other anti-bot mechanism.
- After a valid check it shows a notice that it is a demonstration and that no message was sent,
  received or stored, pointing to WhatsApp and email.
- Without JavaScript, the section shows a static explanation with the WhatsApp, email and privacy
  links, and no controls.
- It must never be described as collecting, submitting or protecting real enquiries
  (Requirement 12.8). A real contact submission belongs to a later spec, which must revisit the form
  element, spam protection and the CSP header below deliberately.

**`/contact` CSP header (defence in depth).** `next.config.ts` sends `Content-Security-Policy:
form-action 'none'` on exactly `/contact`. The user approved it as defence in depth outside the
requirements. It is **not** the Contact_Form's safety mechanism, which is the absence of any form.

- The configuration shape is tested (`tests/contact-csp-header-config.test.ts`), local delivery was
  checked with `curl -I` against a local production build (task 17.16), and the Task 20 build
  confirmed `/contact` stays statically rendered.
- Browser enforcement (task 21.3(h)) has not been checked yet. `Vercel delivery not checked`.

**Image reuse, no new photography.** Feature Spec 03 adds no image files. Services and Lookbook
records reuse registered homepage concept artwork (see the "Public pages image usage" table in
`docs/IMAGE_MANIFEST.md`). The alt text begins "Concept artwork:", and the artwork is never
presented as genuine Nail Up photography or client work. Love Notes and About have no images today.
The follow-up is the same as for the homepage concept artwork above.

**Open items.**

- **IME assumption:** Enter in the Name and Email fields is ignored during IME composition, using
  `isComposing || keyCode === 229` (the MDN compatibility pattern). Safari's exact behaviour is
  assumed. Only a real-IME check in a browser (task 21.3(d)) can confirm it, and that check is
  pending.
- **Manual browser QA (Task 21) is deferred, not completed or waived.** So far, a general visual
  review by the user (2026-12-19) is recorded in `docs/PUBLIC_PAGES_QA.md`. Partial user-reported
  Task 21.1 results (horizontal overflow, with the 1280, 1440 and 1920 px results unconfirmed; and
  Lookbook columns up to 1024 px) were reported in conversation but are not yet recorded there. The rest of 21.1 and all of 21.2 to 21.4 are
  pending. See the sequencing note under Task 22 in `.kiro/specs/nail-up-public-pages/tasks.md`.
- **Contrast (Requirement 10.1):** no explicit measurement has been made. It is recorded as not
  performed unless one is done.
- **Known observations, recorded without changes:**
  - K-L1: a Lightbox layout issue observed at 1280 px, deferred.
  - K-C1: on `/contact` at 375 px, a visible gap before the full stop after the email link.
  - K-C2: on `/contact` at 375 px, uneven line spacing caused by the 44 px inline link targets, which
    stay as they are (Requirement 8.7).
  - `Vercel delivery not checked`.

## Reference sites

Studied for inspiration only (service presentation, photography, navigation, galleries, booking UX,
responsiveness, CTAs): nailashes.in, naildit.in, and Bodycraft nail care. Nail Up's identity, code,
structure, copy, and images are entirely original. If a reference is inaccessible, note it and
continue with the rest.
