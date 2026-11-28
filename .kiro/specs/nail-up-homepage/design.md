# Design Document

## Overview

This design describes **Feature Spec 02 — nail-up-homepage**: the eleven-section editorial homepage
rendered at `/`, built as a content and composition layer on top of the completed
**nail-up-foundation** spec (hereafter "the Foundation"). It translates `requirements.md`
(Requirements 1–10) and the approved design decisions into components, data shapes, file locations,
token usage and verification steps.

**Revision status.** Revised after the design validation review. It records decision A
(Requirement 2.5) and decisions C5 and D1–D5, and fixes review findings C1–C4 and M1–M4. See
[Approved Design Decisions](#approved-design-decisions).

### Design goals

1. **Editorial, not template.** Asymmetric 12-column compositions, large-format imagery, generous
   whitespace and serif/sans pairing, following `.kiro/steering/design-system.md`.
2. **Truthful by construction.** Unknown business facts cannot be rendered because the content types
   have no fields for them (no price, duration, artist name, rating or review text). Every piece of
   temporary content, including every concept artwork, carries a visible label.
3. **Reuse, never rebuild.** The shell, Business_Config, PageContainer, tokens, button utilities,
   focus ring and reduced-motion rule are consumed as they are.
4. **Server-only rendering.** Every homepage component is a Server Component. This phase adds no
   Client Component and no new dependency.
5. **Replaceable data.** Sections receive content through a typed Data_Seam
   (`getHomepageContent()`), so a later Supabase source can replace the in-code Temporary_Content
   without changing any section's props.

### What this feature delivers

- A rewritten `app/(public)/page.tsx` that composes the eleven sections in the required order.
- Eleven Section_Components plus **four** shared homepage primitives (`HomeSection`,
  `EditorialImage`, `DemoNotice`, `CtaLink`) in `components/home/`.
- Homepage content types in `types/homepage.ts` and Temporary_Content in `lib/content/`.
- Twelve original, clearly-labelled **concept artwork** SVG placeholders under `public/images/`.
- **One** addition to the Foundation `globals.css`: a shared `text-link` utility. No new design
  token is added.
- Five unit-test files: Hero (Requirement 10.3), page composition, content integrity, token
  compliance and SVG asset safety.

### What this feature explicitly defers

- Entrance, scroll or staggered animation and the Motion for React dependency (approved decision 2).
- Real photography, real client artwork, real Instagram posts and genuine reviews. Requirements 2.5
  and 3.2 therefore remain **unmet** in this phase (decision A).
- The content of `/services`, `/lookbook`, `/love-notes`, `/your-art`, `/about`, `/book`,
  `/contact`, `/privacy` and `/terms` (their Foundation placeholders remain).
- Supabase, database, booking backend, admin, Playwright suites.
- Open Graph image, canonical URL and LocalBusiness structured data (see SEO section).
- Refactoring the Foundation footer and social links to the new `text-link` utility (decision D3).

---

## Approved Design Decisions

Recorded from the design validation review. These are final for this spec.

| Ref | Decision | Effect on this design |
|---|---|---|
| **A** | Requirement 2.5: accept labelled SVG concept artwork as a **temporary implementation compromise**. The wording of Requirement 2.5 is unchanged. | Requirements **2.5 and 3.2 are recorded as unmet** until genuine Nail Up photography is available. The compromise and its follow-up are recorded here and in `docs/ASSUMPTIONS.md`. No concept artwork is presented as genuine client work or real Nail Up photography. |
| **C5** | Use the exact `BOOK YOUR SET` value from Business_Config. | All CTA labels render the Business_Config values verbatim (`BOOK YOUR SET`, `EXPLORE THE LOOKBOOK`, `SHARE YOUR NAIL INSPIRATION`). Tests compare against the config values, not the title-case wording in the requirements. |
| **D1** | Keep the champagne background for the Booking CTA. | Section 11 uses a champagne band. |
| **D2** | Use Tailwind's built-in text-size scale as the typography scale. | `text-xs` to `text-8xl` count as typography tokens for Requirement 4.5. No font-size tokens are added. |
| **D3** | Add a shared `text-link` utility to `globals.css`, without refactoring the existing footer. | `CtaLink`'s text variant uses `text-link`. The footer and social links keep their own class. |
| **D4** | Remove unused aspect-ratio tokens; keep only tokens that are actually needed. | Every concept artwork's intrinsic ratio already equals its display ratio, so **no aspect-ratio token is needed**. All three proposed `--aspect-*` tokens are removed, along with the image `aspect` field and `object-cover` cropping. |
| **D5** | Allow literal route arguments such as `getRoute("/lookbook")`, following the existing Foundation pattern. | Requirement 7.4 is met by `getRoute()` lookups, which fail the build for a path not in Business_Config. |

---

## Existing Foundation Architecture and Reuse Strategy

Inspected at HEAD `9fee5c4` (Next.js 16.4.6, React 19.3.0, Tailwind CSS 4.3.5, TypeScript 5.9.3,
Vitest 4.1.12).

### Layout boundary

```
app/layout.tsx              Root_Layout: <html lang="en-CA">, fonts, <body>; no shell
app/(public)/layout.tsx     AnnouncementBar, Header, <main className="flex-1">, Footer
app/(public)/page.tsx       "/" route content  ← rewritten by this spec
```

The `(public)` layout already renders the only `<header>`, `<nav aria-label="Primary">`, `<main>`
and `<footer>` (Requirements 1.1, 1.6, 8.5). The homepage returns a fragment of `<section>`
elements and never renders any of those landmarks.

### Reuse catalogue

| Foundation asset | Location | Homepage use |
|---|---|---|
| Application_Shell | `app/(public)/layout.tsx`, `components/layout/*` | Unchanged; wraps the homepage (Req 1.1, 1.6, 6.7) |
| `PageContainer` (`narrow` / `content` / `wide`) | `components/layout/page-container.tsx` | Every section's content sits inside it (Req 1.5) |
| `businessConfig.copy` | `lib/config/business.ts` | Headline, supporting statement, tagline, CTA labels, Your Art copy (Req 2.1–2.4, 3.1, 3.4, 3.10, 9.1) |
| `businessConfig.facts` | same | `name`, `type`, `location`, `bookingRoute`, `instagramUrl` (Req 3.9, 7.2, 9.1) |
| `getRoute(path)` | `lib/config/page-metadata.ts` | Every other internal route path and label; throws on an unknown path, failing the build (Req 7.4, decision D5) |
| `homeMetadata` | same | Kept as the page's `metadata` export, unchanged |
| Colour, spacing, container, radius, motion, focus, breakpoint tokens | `app/globals.css` `@theme static` | All visual values (Req 4.5, 4.8) |
| `editorial-label`, `button-primary`, `button-secondary`, `border-hairline` utilities | `app/globals.css` | Eyebrows, CTAs, framed panel (Req 4.4, 5.2) |
| Global `:focus-visible` ring | `app/globals.css` | Focus on every homepage link (Req 8.3) |
| Global reduced-motion rule | `app/globals.css` | Disables the hover transitions (Req 5.3) |
| Route placeholders | `app/(public)/*/page.tsx` | Targets of homepage links; not modified (Req 7.1) |
| Unconfirmed-fact pattern, `docs/ASSUMPTIONS.md` | `types/business.ts` | "awaiting business confirmation" wording (Req 3.6, 9.4) |
| Vitest + jsdom + RTL + `tests/setup.ts` | `vitest.config.ts`, `tests/` | All new tests (Req 10.3) |

### Foundation files this spec changes

| File | Change | Why |
|---|---|---|
| `app/(public)/page.tsx` | Rewritten to compose the eleven sections | The `/` route is this spec's deliverable |
| `app/globals.css` | Add one `@utility text-link` block; no `@theme` change | Decision D3 |
| `docs/IMAGE_MANIFEST.md` | Add a marked "Homepage concept artwork" table (12 rows) | Alt text must match the manifest (Req 2.6, 8.1) |
| `docs/ASSUMPTIONS.md` | Record the concept-artwork compromise and its follow-up | Decision A (done during this design revision) |
| `README.md` | Short note on `components/home/`, `lib/content/`, `types/homepage.ts` and the concept artwork | Coding standard: update docs when structure changes |

No Foundation component, test, configuration file or dependency is modified. `next.config.ts` needs
no change (see Image Asset Strategy).

### The `text-link` utility (decision D3)

Equivalent to the class the Foundation footer already uses
(`inline-block border-b border-transparent py-xs transition-colors … hover:border-current`),
expressed once with tokens:

```css
/* Text link: a hairline underline that appears on hover. */
@utility text-link {
  display: inline-block;
  padding-block: var(--spacing-xs);
  border-bottom: var(--border-width-hairline) solid transparent;
  text-decoration: none;
  transition-property: border-color, color;
  transition-duration: var(--motion-duration);
  transition-timing-function: var(--motion-ease);

  &:hover {
    border-bottom-color: currentColor;
  }
}
```

The footer and social links are not changed. Moving them to `text-link` is a possible later
clean-up outside this spec.

### Conflicts with the Foundation

None. The homepage renders only inside `(public)`, adds no landmark and stays Server-only, so the
admin boundary (Req 7.5) and the shell are unaffected.

---

## Homepage Structure

The eleven sections, in the exact order of Requirement 1.2:

| # | Section | Component | Heading (level, size) | Band | Container | Layout | Images |
|---|---|---|---|---|---|---|---|
| 1 | Hero | `HeroSection` | `copy.homepageHeadline` (h1, hero) | ivory | `wide` | split `half` | 2 (main preloaded) |
| 2 | Brand Introduction | `BrandIntroSection` | `copy.tagline` (h2, display) | cream | `content` | split `wide-lead` | 0 |
| 3 | Signature Nail Artistry | `SignatureArtistrySection` | "Signature Nail Artistry" (h2, standard) | ivory | `wide` | stacked | 3 |
| 4 | Featured Services | `FeaturedServicesSection` | "Featured Services" (h2, standard) | cream | `content` | stacked | 0 |
| 5 | Your Art Introduction | `YourArtSection` | `copy.yourArtHeading` (h2, standard) | blush | `content` | split `offset` | 0 |
| 6 | How It Works | `HowItWorksSection` | "How It Works" (h2, standard) | ivory | `content` | stacked | 0 |
| 7 | Meet The Artist | `MeetTheArtistSection` | "Meet The Artist" (h2, standard) | cream | `content` | split `narrow-lead` | 0 |
| 8 | The Love Notes | `LoveNotesSection` | `getRoute("/love-notes").label` (h2, standard) | ivory | `narrow` | stacked, centred | 0 |
| 9 | Client Canvas | `ClientCanvasSection` | "Client Canvas" (h2, standard) | ivory, top rule | `wide` | stacked | 3 |
| 10 | Instagram-Inspired Showcase | `InstagramShowcaseSection` | "A Little Nail Inspiration" (h2, standard) | cream | `wide` | stacked | 4 |
| 11 | Booking Call-To-Action | `BookingCtaSection` | "Ready for Your Next Set?" (h2, display) | champagne | `narrow` | stacked, centred | 0 |

Sections 8 and 9 both sit on ivory. Section 9 has a top rule (`border-t border-espresso/15`, the
Foundation's hairline colour) so the two bands do not merge.

**Band rule.** A band is a full-width `<section>` with a background colour. Its content is always
inside `PageContainer`. Imagery is never full-bleed: the largest image is bounded by
`--container-wide` (90rem). This meets Requirement 1.5 while still giving full-width colour fields.

**Champagne Booking CTA (decision D1).** On an espresso band the focus ring (`--color-focus`,
plum) measures 2.08:1, below the 3:1 non-text minimum, and `button-primary` (espresso) would
disappear. On champagne, plum focus measures 5.17:1 and `button-primary` works unchanged.

---

## Section-by-Section Component Design

All components are Server Components and accept one `content` prop typed from `types/homepage.ts`.
Each owns a constant heading id (for example `home-hero-heading`), so ids are unique by
construction. All visible wording is listed in [Homepage copy](#homepage-copy), with its approval
status.

### Shared primitives (`components/home/`)

| Primitive | Responsibility |
|---|---|
| `HomeSection` | Renders `<section aria-labelledby={headingId}>`, the band background, an optional top rule, vertical padding `py-xl md:py-2xl`, and `PageContainer` at the requested width. It **always renders the section's eyebrow and heading** itself, with `id={headingId}`; `heading` is a required, non-empty prop, so a section cannot exist without an associated heading (M4). It then lays out the content (see Layouts). |
| `EditorialImage` | Wraps `next/image`. Takes a `HomepageImage` and `loading: "preload" \| "lazy"`. Passes `src`, `width`, `height` and either `alt={image.alt}` (content image) or `alt=""` (decorative image). Classes: `block w-full h-auto`. `"preload"` sets `preload`; `"lazy"` relies on the default lazy loading. |
| `DemoNotice` | The visible demo label: a title (`editorial-label text-xs text-plum`) followed by one sentence (`text-xs`). Renders as `<figcaption>` when `as="figcaption"` (inside a `<figure>` of images) or `<p>` otherwise. |
| `CtaLink` | Internal links only: `next/link` with `variant: "primary" \| "secondary" \| "text"`, mapped to `button-primary`, `button-secondary` (both with `text-sm`) or `text-link`. External links do not use it (see section 10). |

### `HomeSection` props and layouts

```ts
type SplitPreset = "half" | "wide-lead" | "offset" | "narrow-lead";

type HomeSectionProps = Readonly<{
  headingId: string;
  eyebrow: string;
  heading: string; // required: every section has an accessible heading
  level?: 1 | 2; // default 2; only HeroSection passes 1
  size?: "standard" | "display"; // ignored when level is 1
  band: "ivory" | "cream" | "blush" | "champagne";
  width: PageContainerWidth; // reused from components/layout/page-container.tsx
  rule?: boolean; // top hairline (section 9)
  align?: "start" | "center"; // default "start"; sections 8 and 11 use "center"
  layout?: "stacked" | SplitPreset; // default "stacked"
  lead?: ReactNode; // split layouts only: rendered under the heading in the lead column
  children: ReactNode; // stacked: below the header; split: the second column
}>;
```

**Stacked:** eyebrow and heading, then `children` after `mt-lg`.

**Split:** one grid, `grid gap-y-lg md:grid-cols-12 md:gap-x-md lg:gap-x-lg`. The lead column holds
the eyebrow, heading and `lead`; the second column holds `children`.

| Preset | Lead column | Second column | Vertical alignment | Used by |
|---|---|---|---|---|
| `half` | `md:col-span-6` | `md:col-span-6 md:col-start-7` | `md:items-center` | Hero |
| `wide-lead` | `md:col-span-7` | `md:col-span-4 md:col-start-9` | `md:items-end` | Brand Introduction |
| `offset` | `md:col-span-6` | `md:col-span-5 md:col-start-8` | `md:items-end` | Your Art |
| `narrow-lead` | `md:col-span-5` | `md:col-span-6 md:col-start-7` | `md:items-start` | Meet The Artist |

Below 768 px every preset is one column: lead first, then the second column, with `gap-y-lg`
between them. Source order equals visual order at every width.

### Heading and text sizes (M1)

| Element | Classes |
|---|---|
| h1 (Hero only) | `font-serif text-5xl md:text-6xl xl:text-7xl 2xl:text-8xl tracking-tight text-balance` |
| h2, `display` (sections 2, 11) | `font-serif text-4xl md:text-6xl tracking-tight text-balance` |
| h2, `standard` (all other sections) | `font-serif text-4xl md:text-5xl tracking-tight text-balance` |
| h3 (service names, step titles) | `font-serif text-2xl` |
| Eyebrow | `editorial-label text-xs text-plum`, followed by the heading at `mt-sm` |
| Lead paragraph | `text-lg md:text-xl`, `max-w-narrow` |
| Body text | `text-base md:text-lg` |
| Step numerals | `font-serif text-4xl text-plum`, `aria-hidden="true"` (the `<ol>` already conveys order) |
| Demo notice | title `editorial-label text-xs text-plum`; sentence `text-xs` |

All sizes come from Tailwind's built-in scale (decision D2).

### 1. Hero (Requirements 2.1–2.8, 4.1, 4.2)

- **Content:** eyebrow `facts.location`; h1 `copy.homepageHeadline`; `lead` = paragraph
  `copy.supportingStatement` (`mt-md`), then a CTA row (`mt-lg flex flex-wrap gap-sm`) with primary
  `CtaLink` (`copy.primaryCta` → `facts.bookingRoute`) and secondary `CtaLink` (`copy.secondaryCta`
  → `getRoute("/lookbook").path`).
- **Second column:** a `<figure>` holding the image wrapper and the demo label.
  - Image wrapper: `relative md:pl-xl xl:pl-2xl`. It contains the **main image** (3:4, preloaded),
    in flow, and the **accent image** (1:1, lazy), `absolute left-0 bottom-lg w-2/5 hidden md:block`.
  - `DemoNotice as="figcaption"` directly below the image wrapper (`mt-sm`), aligned with the main
    image's left edge (`md:pl-xl xl:pl-2xl`): "Concept artwork. Nail Up photography is coming soon."
- **Why the accent can never cover the text or a CTA (C1).** The accent is positioned inside the
  image wrapper, which sits entirely in the second grid column. `left-0` places it at that column's
  left edge, and `w-2/5` makes it narrower than the column, so it cannot extend into the column gap
  (`md:gap-x-md`, `lg:gap-x-lg`) or the lead column. The wrapper's left padding (`md:pl-xl`,
  `xl:pl-2xl`) shifts the main image right, so the accent overlaps only the main image's lower-left
  corner. The accent's height (`0.4 × column width`) plus `bottom-lg` is always less than the main
  image's height (`4/3 × (column width − padding)`), so the accent stays inside the wrapper
  vertically too. No negative offset is used anywhere on the homepage.
- **Base (<768 px):** single column: text and CTAs, then the main image at full width, then the
  caption. The accent is `hidden`, and a lazy image inside a `display: none` element is not fetched.
- **Loading:** the main image uses `preload` (Next.js 16's replacement for the deprecated
  `priority`). In Next 16.4.6's `get-img-props.js`, `preload` makes the image non-lazy
  (`isLazy = !priority && !preload && …`) and inserts `<link rel="preload">`. Next.js throws if
  `preload` is combined with `loading="lazy"` or `priority`, and the bundled docs advise against
  combining it with `fetchPriority`, so `preload` is used alone. No other homepage image is
  preloaded.

### 2. Brand Introduction (Requirement 3.1)

- **Content:** eyebrow "The Studio"; h2 (display) `copy.tagline`; second column: a `<ul>` of the
  confirmed facts `facts.name`, `facts.type`, `facts.location` (`text-base md:text-lg`, `space-y-xs`),
  with `lg:border-l lg:border-espresso/15 lg:pl-lg`.
- **Integrity:** no descriptive brand prose; anything beyond Business_Config would have to be
  labelled as demonstration content (Req 3.1). Owner-approved copy is an unresolved business
  decision.

### 3. Signature Nail Artistry (Requirements 3.2, 4.1, 4.2)

- **Content:** eyebrow "Editorial"; h2 "Signature Nail Artistry"; a `<figure>` of three concept
  artworks with `DemoNotice as="figcaption"` (`mt-sm`): "Concept artwork. Nail Up photography is
  coming soon."; then `CtaLink` text (`copy.secondaryCta` → `getRoute("/lookbook").path`) at
  `mt-lg`.
- **Image grid:** `grid gap-md md:grid-cols-12 lg:gap-lg`.
  - Image A (4:5, the **large-format image**): `md:col-span-7`.
  - Images B (1:1) and C (3:4): a `md:col-span-5` column, `flex flex-col gap-md`; image C has
    `md:mt-xl` so it sits lower than B, breaking the line.
  - Below 768 px: the images stack at full width with `gap-md`.
- **Requirement 3.2 is unmet** (decision A): the layout, `next/image` rendering and alt text are in
  place, but concept artwork cannot showcase Nail Up's actual artistry.

### 4. Featured Services (Requirement 3.3)

- **Content:** eyebrow "Services"; h2 "Featured Services"; `DemoNotice` (`<p>`): "Demonstration.
  The Nail Up service menu, prices and durations are awaiting business confirmation."; a `<ul>` of
  `ServiceCategoryPreview` items at `mt-lg`; `CtaLink` text ("View services" →
  `getRoute("/services").path`) at `mt-lg`.
- **Item:** `border-t border-espresso/15 py-md`. A serif numeral (`01`, `02`, `aria-hidden`), the
  h3 name, then either `summary` (when confirmed) or the pending line "Details awaiting business
  confirmation." When `href` is present, the name becomes a `text-link`.
- **Grid:** `grid md:grid-cols-2 md:gap-x-lg`.
- **Approved category names:** "Nail Extensions" and "Custom Nail Art". They stay labelled as
  demonstration items until the owner confirms the full menu. The "Demonstration" notice and the
  pending line are temporary development copy, not approved launch copy.
- **Extensibility:** confirmed categories are added as items with `status: "confirmed"` and an
  optional `summary` and `href`. When no item is `"demonstration"`, the notice is omitted. The type
  has no price or duration field.

### 5. Your Art Introduction (Requirement 3.4)

- **Content:** eyebrow "Your Art"; h2 `copy.yourArtHeading`; second column: paragraph
  `copy.yourArtSupporting` (`text-base md:text-lg`), then primary `CtaLink` (`copy.communityCta` →
  `getRoute("/your-art").path`) at `mt-lg`.
- All copy comes from Business_Config, so no demo label is needed.

### 6. How It Works (Requirement 3.5)

- **Content:** eyebrow "The Process"; h2 "How It Works"; `DemoNotice` (`<p>`): "Draft process. The
  exact booking steps are awaiting business confirmation."; an `<ol>` of four steps at `mt-lg`.
- **Step:** `border-t border-espresso/15 pt-md`; numeral; h3 title (`mt-sm`); one sentence
  (`mt-xs`). Step 3 states that every request is reviewed and the appointment is confirmed only
  once Nail Up approves it. No step promises instant confirmation, availability or timing.
- **Grid:** `grid gap-y-lg md:grid-cols-2 md:gap-x-lg xl:grid-cols-4`.

### 7. Meet The Artist (Requirements 3.6, 9.4)

- **Content:** eyebrow "The Artist"; h2 "Meet The Artist"; `lead` = the statement "Artist profile
  awaiting business confirmation." (`font-serif text-2xl md:text-3xl`, `mt-md`); second column: a
  `<ul>` of `facts.type` and `facts.location`, then `CtaLink` text ("About Nail Up" →
  `getRoute("/about").path`) at `mt-lg`.
- **Omitted:** artist name, biography, qualifications, awards, experience and portrait. The type
  has no field for any of them.
- **Reserved section.** The statement is temporary development copy, not approved launch copy. It
  is replaced by the owner-approved artist profile before launch.
- The asymmetry comes from the `narrow-lead` split (5 columns | gap | 6 columns starting at column
  7). No decorative monogram is used.

### 8. The Love Notes (Requirements 3.7, 1.4)

- **Content:** eyebrow "Client Words"; h2 `getRoute("/love-notes").label` ("The Love Notes");
  a panel (`border-hairline rounded-sm p-lg md:p-xl`, `mt-lg`) containing the invitation
  (`text-base md:text-lg`) and `CtaLink` text ("Visit The Love Notes" →
  `getRoute("/love-notes").path`) at `mt-md`.
- Invitation text: "Love notes from Nail Up clients will appear here once genuine reviews are
  shared and approved."
- No testimonials, quotes, names, star ratings or counts. The panel is a truthful statement, not
  demonstration content, so it needs no demo label.

### 9. Client Canvas (Requirement 3.8)

- **Content:** eyebrow "Community"; h2 "Client Canvas"; a `<figure>` of three concept artworks with
  `DemoNotice as="figcaption"` (`mt-sm`): "Concept artwork. Not client work. Approved client designs
  will appear here with their permission."; secondary `CtaLink` (`copy.communityCta` →
  `getRoute("/your-art").path`) at `mt-lg`.
- **Image grid:** `grid grid-cols-2 gap-sm md:grid-cols-3 md:gap-md`. The first image is
  `col-span-2 md:col-span-1`; the second has `md:mt-lg` (editorial stagger).

### 10. Instagram-Inspired Showcase (Requirement 3.9)

- **Content:** eyebrow "Instagram"; h2 "A Little Nail Inspiration" (used until genuine Instagram
  content is available); a `<figure>` of four concept tiles
  (1:1) in `grid grid-cols-2 gap-sm md:grid-cols-4`, with `DemoNotice as="figcaption"` (`mt-sm`):
  "Concept artwork. Not Instagram posts. See the real feed on Instagram."; then the profile link at
  `mt-lg`.
- **External anchor (M3).** A plain `<a>`, rendered directly in `InstagramShowcaseSection` (not
  `CtaLink`, which wraps `next/link` and is for internal routes only):

  ```tsx
  <a
    href={content.profileLink.href}           // facts.instagramUrl
    target="_blank"
    rel="noopener noreferrer"
    aria-label={content.profileLink.accessibleLabel}
    className="button-secondary text-sm"
  >
    {content.profileLink.label}
  </a>
  ```

  `label` = "Follow Nail Up on Instagram", built with `facts.name`. `accessibleLabel` = the label
  plus " (opens in a new tab)", so the accessible name starts with the visible text (WCAG 2.5.3).
- The tiles are not links, so no tile can be mistaken for a real post.

### 11. Booking Call-To-Action (Requirements 3.10, 7.2)

- **Content:** eyebrow "Booking"; h2 (display) "Ready for Your Next Set?"; primary `CtaLink`
  (`copy.primaryCta` → `facts.bookingRoute`) at `mt-lg`.
- Champagne band, `narrow` container, centred (decision D1).

---

## Responsive Layout Behaviour

Mobile-first on the Foundation breakpoints (Requirement 6.1). Base styles apply below 768 px;
overrides use only `md:` (768), `lg:` (1024), `xl:` (1280) and `2xl:` (1440). `sm:` is disabled in
the Foundation (`--breakpoint-sm: initial`) and is not used.

| Range | Behaviour |
|---|---|
| < 768 px (375, 390, 430) | One column everywhere; images full width; Hero accent hidden; CTA rows wrap; Client Canvas and Showcase at 2 columns; gutters `px-md` from PageContainer |
| 768–1023 px | 12-column split layouts with `gap-x-md`; Hero accent shown with `pl-xl`; Services and How It Works at 2 columns; Showcase and Client Canvas at 4 and 3 columns |
| 1024–1279 px | Split gaps widen to `gap-x-lg`; Brand Introduction facts get the vertical rule |
| 1280–1439 px | Hero wrapper padding `pl-2xl`; How It Works at 4 columns; Hero h1 `text-7xl` |
| ≥ 1440 px (1440, 1920) | Hero h1 `text-8xl`; containers stop at their token widths and centre, so 1920 px shows band colour at the sides instead of stretched content |

### Overflow and overlap safety (Requirements 6.2, 6.3)

- **No negative margins or offsets** are used in homepage components. The token test rejects any
  negative utility (`-left-*`, `-mt-*` and similar).
- **Only one absolutely positioned element** exists: the Hero accent. It is contained in the
  `relative` image wrapper inside the second grid column, as explained in section 1, so it cannot
  reach the column gap, the text, a CTA or the viewport edge.
- **Images** use `block w-full h-auto` inside their grid cells, so they never exceed their column.
- **Headings** use `text-balance`; no long unbroken strings (such as the email address) are
  rendered on the homepage.
- **CTAs** sit in `flex flex-wrap gap-sm` rows. The longest label, "SHARE YOUR NAIL INSPIRATION" at
  `text-sm` with label tracking, is checked in the browser probe at 375 px. If it does not fit in
  the 327 px content width, that CTA gets `text-xs` below `md:`. This is decided by measurement,
  not assumed.
- **Focus order** equals visual order: no `order-*` utilities, and split layouts keep source order.

**Known Foundation behaviour.** At 768 px the header nav wraps ("CONTACT" alone on a second line).
This is Foundation shell behaviour, does not clip or overlap, and is out of this spec's scope.

---

## Typography, Spacing, Colour and Token Strategy

### Typography (decision D2)

- Headings: `font-serif` (Bodoni Moda via `--font-headline`). Body: `font-sans` (DM Sans), the
  Foundation default on `<body>`.
- Sizes use Tailwind's built-in `--text-*` scale, which the Foundation already uses (`text-xs` in
  the nav, `text-3xl` in the footer, `text-4xl`/`text-6xl` in PlaceholderPage). Sizes per element
  are in [Heading and text sizes](#heading-and-text-sizes-m1).
- Eyebrows: `editorial-label` utility (Requirement 4.4).

### Spacing and containers

- Only the named spacing tokens (`xs`, `sm`, `md`, `lg`, `xl`, `2xl`) and the three container
  tokens. Numeric spacing utilities (`p-4`, `mt-8`, `gap-6`) are not used.
- Section rhythm: `py-xl md:py-2xl`. Inner rhythm: `mt-xs`, `mt-sm`, `mt-md`, `mt-lg`, `mt-xl`.
- Grid gaps: split layouts `gap-y-lg md:gap-x-md lg:gap-x-lg`; image grids `gap-sm` or `gap-md`
  as specified per section.

### Colour

- Only the eight brand tokens (Requirement 4.8): bands ivory, cream, blush, champagne; text
  espresso; eyebrows, numerals and demo-label titles plum; hairlines `espresso/15`. Rose and chrome
  appear only inside the concept artwork, never as text (rose on ivory is 2.17:1).
- Measured contrast (WCAG ratios, computed from the token hex values):

  | Pair | Ratio |
  |---|---|
  | espresso on ivory / cream / blush / champagne | 13.94 / 14.56 / 10.86 / 10.72 |
  | plum on ivory / cream / blush / champagne | 6.72 / 7.01 / 5.23 / 5.17 |
  | focus ring (plum) on every homepage band | ≥ 5.17 |

- Semantic tokens (success, error, warning) are not needed (Requirement 4.9 applies only "WHERE"
  they are needed).

### Token changes

**No new design token** (decision D4). The only `globals.css` change is the `text-link` utility
(decision D3), which consumes existing tokens.

### Allowed literal values (Requirements 4.5–4.7, C3)

Allowed in `components/home/` and `app/(public)/page.tsx`:

| Category | Allowed | Reason |
|---|---|---|
| Structural sizes | `w-full`, `h-auto`, `block`, `0` | Requirement 4.6 primitives |
| Structural fractions | `w-2/5` (Hero accent) | A proportion of the parent column, not a design value |
| Grid structure | `grid-cols-{1–12}`, `col-span-{1–12}`, `col-start-{1–12}` | Column counts and positions |
| Borders | `border-t`, `lg:border-l` (1 px), `border-hairline` | Requirement 4.6 basic border width |
| Hairline colour | `border-espresso/15` only | The Foundation's established hairline colour (header and footer); no other opacity modifier |
| Positioning | `relative`, `absolute`, `left-0` | Structural; offsets use spacing tokens (`bottom-lg`) |
| Type utilities | Tailwind text-size scale, `tracking-tight`, `text-balance`, `text-center` | Decision D2 |

Disallowed: hex, `rgb()`, `hsl()`, numeric spacing utilities, negative utilities, arbitrary values
(`[...]`) that are not `var(--token)` references, other opacity modifiers, `sm:` prefixes, and
inline `style` attributes. `tests/homepage-tokens.test.ts` enforces this list.

### Hover and interaction feedback (Requirements 5.2–5.4)

- CTAs: existing `button-primary` / `button-secondary` hover tokens (`--button-*-bg-hover`) with
  `--motion-duration` / `--motion-ease` transitions.
- Text links: the new `text-link` utility (underline appears on hover, same transition tokens).
- Images are not interactive and get no hover effect.
- The global reduced-motion rule sets transition durations to `0s`. No animation exists that could
  delay interaction (Req 5.4). No Client Component is required (Req 5.5).

---

## Image Asset Strategy

### Concept artwork: a temporary compromise (decision A)

No genuine Nail Up photography exists, and approved decision 3 forbids inventing client, artist or
Instagram imagery. The homepage therefore uses **original concept artwork**: abstract SVG
compositions of nail silhouettes and tonal shapes in the eight brand colours, authored for this
project.

- **Requirements 2.5 and 3.2 remain unmet** until genuine Nail Up photography replaces the concept
  artwork. This is recorded in `docs/ASSUMPTIONS.md` with the follow-up steps.
- **Never presented as real work or real photography.** Every concept artwork:
  1. is visibly non-photographic (flat tonal shapes, no photographic texture);
  2. has alt text beginning "Concept artwork:";
  3. sits in a `<figure>` whose `<figcaption>` is a `DemoNotice` titled "Concept artwork";
  4. in Client Canvas, is captioned "Not client work"; in the showcase, "Not Instagram posts".
- Next.js serves SVGs unoptimized automatically when `src` ends in `.svg` (bundled `image.md`,
  "dangerouslyAllowSVG"), so **no `next.config.ts` change** and no `dangerouslyAllowSVG` setting
  are needed.

### Asset list (12 files)

| File | Folder | Section | Intrinsic size (ratio) | Loading |
|---|---|---|---|---|
| `concept-hero-main.svg` | `public/images/hero/` | Hero | 1200×1600 (3:4) | `preload` |
| `concept-hero-accent.svg` | `public/images/hero/` | Hero | 1000×1000 (1:1) | lazy, md+ only |
| `concept-artistry-01.svg` | `public/images/lookbook/` | Signature Artistry | 1000×1250 (4:5) | lazy |
| `concept-artistry-02.svg` | `public/images/lookbook/` | Signature Artistry | 1000×1000 (1:1) | lazy |
| `concept-artistry-03.svg` | `public/images/lookbook/` | Signature Artistry | 1200×1600 (3:4) | lazy |
| `concept-canvas-01.svg` … `-03.svg` | `public/images/clients/` | Client Canvas | 1000×1250 (4:5) | lazy |
| `concept-feed-01.svg` … `-04.svg` | `public/images/lookbook/` | Instagram Showcase | 1000×1000 (1:1) | lazy |

Folders follow the existing `docs/IMAGE_MANIFEST.md` layout; no new folder is introduced. The
existing manifest rows (`hero-main.jpg` and others) describe the future real photographs and stay
unchanged.

### SVG content rules (M2)

Every concept SVG must satisfy all of the following. `tests/homepage-assets.test.ts` checks each
rule.

| Rule | Requirement |
|---|---|
| Root element | `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H" width="W" height="H">`, where W×H equals the registry's intrinsic size |
| Allowed elements | `svg`, `g`, `defs`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `linearGradient`, `radialGradient`, `stop`, `clipPath` |
| Forbidden content | `<script>`, `<style>`, `<foreignObject>`, `<image>`, `<use>`, `<a>`, `<text>`, any `on*` event attribute, `href` / `xlink:href`, `url(` other than `url(#id)`, `data:`, `http:` / `https:` other than the `xmlns` namespace, `@import`, `<!DOCTYPE` / `<!ENTITY` |
| Colours | `fill`, `stroke` and `stop-color` values are one of the eight brand hex values from `globals.css` (lowercase), `none`, or `url(#id)` |
| Opacity | `opacity`, `fill-opacity`, `stroke-opacity`, `stop-opacity` numeric values only |
| File size | ≤ 10 KB per file; ≤ 80 KB for all twelve |

Why: an SVG opened directly at its URL is a document that can run scripts and load resources. The
rules make each file inert static artwork. The colour rule keeps the palette at the eight brand
colours (Requirement 4.8). The brand hex values repeat in the SVG files because an image loaded
through `<img>` cannot read CSS variables; the test keeps them in sync with `globals.css`.

### Dimensions and layout stability (Requirements 2.7, 6.4, 6.5)

Each image passes its explicit intrinsic `width` and `height` and renders with `block w-full h-auto`.
The browser reserves the box from the width/height ratio before the file loads, so loading causes
no layout shift, and the image scales to its container at every width. `fill`, aspect-ratio
utilities and cropping are not used: each artwork is drawn at its display ratio.

`sizes` is omitted because SVGs are served unoptimized and have no `srcset`. Adding `sizes` is part
of the real-photography follow-up (see `docs/ASSUMPTIONS.md`).

### Alt-text rules (Requirements 2.6, 8.1, 8.6)

1. Alt text describes what is actually shown and begins "Concept artwork:", e.g. "Concept artwork:
   abstract almond nail shapes in dusty rose and champagne". It never describes a photograph that
   is not there and never says or implies real client work.
2. The registry (`lib/content/homepage-images.ts`) is the code source; the manifest table is the
   documentation source. They must match exactly (see Manifest synchronisation).
3. **Decorative images** use the `DecorativeImage` variant, rendered with `alt=""`, and the manifest
   marks them "decorative" with an empty alt. In this phase no image is decorative: every concept
   artwork stands in for content. Requirement 8.6 is met by the rule and the type, with no current
   instance.
4. The visible caption is not repeated in the alt text.

### Manifest synchronisation

An automated check is kept, made reliable by giving the test a stable, machine-readable section
instead of parsing the whole manifest:

```md
<!-- homepage-concept-artwork:start -->
| File | Folder | Intrinsic size | Alt text |
| --- | --- | --- | --- |
| concept-hero-main.svg | hero/ | 1200×1600 | Concept artwork: … |
<!-- homepage-concept-artwork:end -->
```

- The test reads only the lines between the two markers, skips the header and separator rows, and
  splits each row on `|` into exactly four cells. Alt text must not contain `|`.
- It asserts that the set of `(folder + file, size, alt)` rows equals the registry's set, and
  reports the first missing or differing row by file name.
- If the markers are missing or a row has the wrong number of cells, the test fails with that
  reason rather than passing silently.

---

## Content Integrity and Demo-Content Strategy

### Three kinds of copy

| Kind | Source | Label needed | Examples |
|---|---|---|---|
| **Confirmed copy and facts** | Business_Config only | No | headline, tagline, CTA labels, Your Art copy, name, type, location, Instagram URL |
| **Structural UI copy** | `lib/content/homepage.ts` | No | section headings ("How It Works"), eyebrows, link labels ("View services") |
| **Temporary_Content** | `lib/content/homepage.ts` | **Yes**, a visible `DemoNotice` | demonstration service categories, draft process steps, concept artwork |
| **Temporary development copy** | `lib/content/homepage.ts`, in one marked block | It is itself the label or placeholder | demo-notice wording, "Details awaiting business confirmation.", "Artist profile awaiting business confirmation." |

Structural UI copy names a section; it makes no claim about the business. Anything that describes
the business beyond Business_Config is Temporary_Content and is labelled. **Temporary development
copy** is the wording that labels or stands in for unconfirmed content. It is required while the
site is in development, but it is **not approved launch copy** and must be replaced or removed
before launch (see [Temporary development copy](#temporary-development-copy-not-launch-copy)). Wherever UI copy mentions the business name ("Follow Nail Up on Instagram", step 3,
the Love Notes invitation, demo notices), it is built from `facts.name`, so no confirmed value is
re-typed (Requirement 9.1).

### Unconfirmed facts (Requirement 9.4)

| Fact | Homepage treatment |
|---|---|
| Street address, opening hours | Not rendered anywhere on the homepage |
| Service prices, durations | No field in `ServiceCategoryPreview`; pending line "Details awaiting business confirmation." |
| Artist name, bio, qualifications, awards, experience | No field in `MeetTheArtistContent`; statement "Artist profile awaiting business confirmation." |
| Testimonials, ratings | No field in `LoveNotesContent`; invitation panel only |

### Demo label wording

| Where | Title | Sentence | Element |
|---|---|---|---|
| Hero, Signature Artistry | Concept artwork | Nail Up photography is coming soon. | `<figcaption>` |
| Featured Services | Demonstration | The Nail Up service menu, prices and durations are awaiting business confirmation. | `<p>` before the list |
| How It Works | Draft process | The exact booking steps are awaiting business confirmation. | `<p>` before the list |
| Client Canvas | Concept artwork | Not client work. Approved client designs will appear here with their permission. | `<figcaption>` |
| Instagram Showcase | Concept artwork | Not Instagram posts. See the real feed on Instagram. | `<figcaption>` |

### Homepage copy

Content approved by the project owner. All wording not taken from Business_Config is listed here in
section order, in Canadian spelling. "Nail Up" is rendered from `facts.name`. Eyebrows and notice
titles are written in title case and displayed in capitals by `editorial-label`.

Status key: **Approved** = approved homepage copy. **Temporary** = temporary development copy, not
approved launch copy.

| Section | Element | Exact text | Status |
|---|---|---|---|
| 1 | Image caption | **Concept artwork** Nail Up photography is coming soon. | Temporary |
| 2 | Eyebrow | The Studio | Approved |
| 2 | Body | None: heading "Nails, but make them art." and the confirmed facts only, no paragraph for now | Approved |
| 3 | Eyebrow / heading | Editorial / Signature Nail Artistry | Approved |
| 3 | Image caption | **Concept artwork** Nail Up photography is coming soon. | Temporary |
| 4 | Eyebrow / heading / link | Services / Featured Services / View services | Approved |
| 4 | Categories | Nail Extensions; Custom Nail Art | Approved names (still shown as demonstration items) |
| 4 | Notice | **Demonstration** The Nail Up service menu, prices and durations are awaiting business confirmation. | Temporary |
| 4 | Pending line (per category) | Details awaiting business confirmation. | Temporary |
| 5 | Eyebrow | Your Art | Approved |
| 6 | Eyebrow / heading | The Process / How It Works | Approved |
| 6 | Step 1 | **Find your inspiration.** Browse the lookbook or bring a design you love. | Approved |
| 6 | Step 2 | **Send a booking request.** Share the set you have in mind and when you would like to come in. | Approved |
| 6 | Step 3 | **We review your request.** Nail Up reviews every request and contacts you. Your appointment is confirmed only once Nail Up approves it. | Approved |
| 6 | Step 4 | **Get ready to wear your art.** Arrive for your confirmed appointment and leave with a set designed around your style. | Approved |
| 6 | Notice | **Draft process** The exact booking steps are awaiting business confirmation. | Temporary |
| 7 | Eyebrow / heading / link | The Artist / Meet The Artist / About Nail Up | Approved (section reserved) |
| 7 | Statement | Artist profile awaiting business confirmation. | Temporary |
| 8 | Eyebrow / link | Client Words / Visit The Love Notes | Approved |
| 8 | Invitation | Love notes from Nail Up clients will appear here once genuine reviews are shared and approved. | Approved |
| 9 | Eyebrow / heading | Community / Client Canvas | Approved |
| 9 | Image caption | **Concept artwork** Not client work. Approved client designs will appear here with their permission. | Temporary |
| 10 | Eyebrow / heading / link | Instagram / A Little Nail Inspiration / Follow Nail Up on Instagram | Approved (heading used until genuine Instagram content is available) |
| 10 | Image caption | **Concept artwork** Not Instagram posts. See the real feed on Instagram. | Temporary |
| 11 | Eyebrow / heading | Booking / Ready for Your Next Set? | Approved |

Business_Config copy (headline, supporting statement, tagline, `BOOK YOUR SET`,
`EXPLORE THE LOOKBOOK`, `SHARE YOUR NAIL INSPIRATION`, Your Art heading and text, name, type,
location) is already approved and is not repeated here.

Step 4 reuses the phrase "designed around your style" from the confirmed supporting statement and
adds no new claim. The steps do not mention deposits, cancellation terms, response times or
durations. No fictional testimonials are created, and concept artwork is never presented as actual
client work.

### Temporary development copy (not launch copy)

Every row marked **Temporary** above is temporary development content. It exists so that unconfirmed
content is never fabricated or left unlabelled during development. It is **not approved permanent
launch copy**.

- **In code:** all temporary development strings live in one exported block in
  `lib/content/homepage.ts` (for example `TEMPORARY_DEVELOPMENT_COPY`), with a JSDoc comment saying
  it is not approved launch copy and must be replaced before launch. Approved copy is kept outside
  that block. This is a content-organisation rule only; it changes no type, component or test
  decision.
- **Before launch:** each temporary string is replaced by owner-approved copy or removed together
  with the content it labels: the artist profile, the confirmed service menu, the confirmed booking
  steps, and genuine photography (which removes the concept-artwork captions). The list is recorded
  in `docs/ASSUMPTIONS.md`.

---

## Data Seam Architecture

### Flow

```mermaid
flowchart LR
  BC[lib/config/business.ts<br/>Business_Config] --> HC
  GR[getRoute<br/>lib/config/page-metadata.ts] --> HC
  IMG[lib/content/homepage-images.ts<br/>image registry] --> HC
  HC[lib/content/homepage.ts<br/>getHomepageContent] -->|HomepageContent| P["app/(public)/page.tsx"]
  P -->|content.hero| S1[HeroSection]
  P -->|content.*| S2[... ten more sections]
  FUT[(future Supabase source)] -.replaces Temporary_Content.-> HC
```

- `getHomepageContent(): Promise<HomepageContent>` is the single seam. It is `async` now so that a
  later Supabase-backed version keeps the same signature and the page's `await` does not change
  (Requirement 9.3).
- It composes Business_Config values by reference (`copy.homepageHeadline`, `facts.bookingRoute`,
  `getRoute("/lookbook").path`) and never re-types them (Requirement 9.1).
- Section components import **types only** from `types/homepage.ts`. They never import
  `lib/content/` or Business_Config, so swapping the data source cannot touch them.
- No database client, fetch, environment variable or runtime data access (Requirement 9.6).
- The seam is documented by this section, by JSDoc on `getHomepageContent`, and by the README note
  (Requirement 9.2).

### TypeScript interfaces (`types/homepage.ts`)

Final shapes are confirmed during implementation, following the Foundation convention of
`readonly` fields.

```ts
interface ImageBase {
  readonly src: string; // e.g. "/images/hero/concept-hero-main.svg"
  readonly width: number; // intrinsic px; reserves layout space
  readonly height: number;
}

/** Conveys content: alt text must equal its manifest row. */
export interface ContentImage extends ImageBase {
  readonly kind: "content";
  readonly alt: string; // non-empty; begins "Concept artwork:" for concept artwork
}

/** Purely decorative: rendered with alt="". */
export interface DecorativeImage extends ImageBase {
  readonly kind: "decorative";
}

export type HomepageImage = ContentImage | DecorativeImage;

/** Visible demonstration / draft label. */
export interface DemoNotice {
  readonly title: string; // "Concept artwork", "Demonstration", "Draft process"
  readonly text: string;
}

/** Internal link; href always comes from Business_Config or getRoute(). */
export interface InternalLink {
  readonly label: string;
  readonly href: string;
}

/** External link that opens in a new browsing context. */
export interface ExternalLink {
  readonly label: string; // visible text
  readonly accessibleLabel: string; // `${label} (opens in a new tab)`
  readonly href: string;
}

interface SectionBase {
  readonly eyebrow: string;
  readonly heading: string;
}

export interface HeroContent extends SectionBase {
  readonly supportingStatement: string;
  readonly primaryCta: InternalLink;
  readonly secondaryCta: InternalLink;
  readonly mainImage: ContentImage; // preloaded
  readonly accentImage: HomepageImage;
  readonly notice: DemoNotice;
}

export interface BrandIntroContent extends SectionBase {
  readonly facts: readonly string[]; // facts.name, facts.type, facts.location
}

/** Signature Nail Artistry and Client Canvas. */
export interface ImageShowcaseContent extends SectionBase {
  readonly images: readonly HomepageImage[];
  readonly notice: DemoNotice;
  readonly cta: InternalLink;
}

/** Deliberately has no price or duration field. */
export interface ServiceCategoryPreview {
  readonly id: string;
  readonly name: string;
  readonly status: "demonstration" | "confirmed";
  readonly summary?: string; // shown instead of the pending line once confirmed
  readonly href?: string;
}

export interface FeaturedServicesContent extends SectionBase {
  readonly categories: readonly ServiceCategoryPreview[]; // at least one
  readonly pendingLine: string; // shown for items without a summary
  readonly notice?: DemoNotice; // present while any category is "demonstration" (tested)
  readonly cta: InternalLink;
}

export interface YourArtContent extends SectionBase {
  readonly supportingText: string;
  readonly cta: InternalLink;
}

export interface ProcessStep {
  readonly title: string;
  readonly description: string;
}

export interface HowItWorksContent extends SectionBase {
  readonly steps: readonly [ProcessStep, ProcessStep, ProcessStep, ...ProcessStep[]]; // ≥ 3
  readonly notice: DemoNotice;
}

/** No name, biography, qualifications, awards, experience or portrait fields. */
export interface MeetTheArtistContent extends SectionBase {
  readonly statement: string; // contains "awaiting business confirmation"
  readonly studioFacts: readonly string[]; // facts.type, facts.location
  readonly cta: InternalLink;
}

/** No testimonial, author or rating fields. */
export interface LoveNotesContent extends SectionBase {
  readonly invitation: string;
  readonly cta: InternalLink;
}

export interface InstagramShowcaseContent extends SectionBase {
  readonly images: readonly HomepageImage[];
  readonly notice: DemoNotice;
  readonly profileLink: ExternalLink;
}

export interface BookingCtaContent extends SectionBase {
  readonly cta: InternalLink;
}

/** The whole homepage, in render order. */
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
```

The image registry (`lib/content/homepage-images.ts`) exports the twelve `ContentImage` objects by
name. It is the only place that holds image paths, sizes and alt text.

---

## Component Hierarchy and File Structure

### Hierarchy

```mermaid
flowchart TD
  PL["app/(public)/layout.tsx (Foundation)"] --> AB[AnnouncementBar]
  PL --> H[Header]
  PL --> M["main"]
  PL --> F[Footer]
  M --> HP["HomePage (async Server Component)"]
  HP --> GC["getHomepageContent()"]
  HP --> S1[HeroSection] & S2[BrandIntroSection] & S3[SignatureArtistrySection] & S4[FeaturedServicesSection]
  HP --> S5[YourArtSection] & S6[HowItWorksSection] & S7[MeetTheArtistSection] & S8[LoveNotesSection]
  HP --> S9[ClientCanvasSection] & S10[InstagramShowcaseSection] & S11[BookingCtaSection]
  S1 --> HS["HomeSection (eyebrow + heading) → PageContainer (Foundation)"]
  S1 --> EI["EditorialImage → next/image"]
  S1 --> CL["CtaLink → next/link"]
  S1 --> DN[DemoNotice]
```

Every node below `main` is a Server Component. `next/image` and `next/link` are framework
components usable from Server Components.

### Proposed files

```
app/(public)/page.tsx                    rewritten: await getHomepageContent(), render 11 sections
components/home/
  home-section.tsx                       <section aria-labelledby>, band, PageContainer, eyebrow + heading, layouts
  editorial-image.tsx                    next/image wrapper (content | decorative, preload | lazy)
  demo-notice.tsx                        visible demo label (<p> or <figcaption>)
  cta-link.tsx                           internal next/link: primary | secondary | text
  hero-section.tsx
  brand-intro-section.tsx
  signature-artistry-section.tsx
  featured-services-section.tsx
  your-art-section.tsx
  how-it-works-section.tsx
  meet-the-artist-section.tsx
  love-notes-section.tsx
  client-canvas-section.tsx
  instagram-showcase-section.tsx         includes the external <a>
  booking-cta-section.tsx
types/homepage.ts                        Data_Seam types (types only, like types/business.ts)
lib/content/homepage.ts                  getHomepageContent(): Temporary_Content + config references
lib/content/homepage-images.ts           image registry (src, width, height, alt)
public/images/hero/                      2 concept SVGs
public/images/lookbook/                  7 concept SVGs
public/images/clients/                   3 concept SVGs
tests/hero-section.test.tsx
tests/home-page.test.tsx
tests/homepage-content.test.ts
tests/homepage-tokens.test.ts
tests/homepage-assets.test.ts
```

Naming follows the Foundation: kebab-case files, PascalCase named exports, `Readonly<{…}>` props.
`lib/content/` is new and parallels `lib/config/`, matching `tech.md`'s separation of data from UI.

---

## Accessibility

| Concern | Design |
|---|---|
| One h1 (Req 8.2) | Only `HeroSection` passes `level={1}`. Every other section heading is h2; services and steps use h3. The Foundation footer's h2s follow. |
| Section headings (M4) | `HomeSection` always renders the heading with `id={headingId}` and sets `aria-labelledby={headingId}`; `heading` is required. A test asserts each section's `aria-labelledby` resolves to a heading inside that section. |
| Landmarks (Req 8.5) | No `<main>`, `<header>`, `<nav>` or `<footer>` is rendered. Each section is a named region. |
| Focus (Req 8.3) | All interactive elements are native `<a>` elements, so the global `:focus-visible` ring applies. No component sets `outline-none` (already guarded by `tests/focus-and-motion.test.ts`, which scans all of `components/`). The ring has ≥ 5.17:1 contrast on every band. |
| Keyboard parity (Req 8.4) | No click handlers, custom widgets or `tabindex`. Links activate with Enter exactly as with a pointer. DOM order equals visual order. |
| Images (Req 8.1, 8.6) | Alt-text rules above; decorative variant renders `alt=""`. |
| External link | New-tab behaviour announced in the accessible name; `rel="noopener noreferrer"`. |
| Decorative numerals | Step and service numerals are `aria-hidden="true"`; list semantics convey order. |
| Reduced motion (Req 5.3) | Only colour and border transitions exist; the global rule zeroes them. |
| Language | Inherited `lang="en-CA"`; Canadian spelling in all homepage copy. |

---

## SEO and Metadata

- `page.tsx` keeps `export const metadata = homeMetadata;` unchanged: title
  "Nail Up | Nails, but make them art." (absolute) and description = supporting statement.
- Semantic structure (one h1, ordered h2s, descriptive alt, real links) supports indexing.
- The hero `preload` adds `<link rel="preload">` for the likely LCP image.
- **Not added in this spec:**
  - Open Graph image: `og-default.jpg` does not exist and real photography is pending.
  - `metadataBase` / canonical: `NEXT_PUBLIC_SITE_URL` has no value yet.
  - LocalBusiness JSON-LD: it needs the street address and opening hours, which are unconfirmed.

  These are recorded as follow-ups, not silently omitted.

---

## Performance

- No new JavaScript: all homepage components are Server Components and no dependency is added.
- One preloaded image (the hero main artwork); all others lazy. The Hero accent is not fetched
  below 768 px.
- Twelve SVGs, ≤ 10 KB each and ≤ 80 KB in total (asset test).
- Intrinsic dimensions on every image prevent layout shift.
- Fonts are unchanged (Foundation self-hosted `next/font/local`).

---

## Testing and Verification Strategy

Property-based testing does not apply; the deliverables are static composition and content. Tests
use the Foundation Vitest setup (`tests/`, jsdom, RTL, explicit imports, `npm test` = `vitest
--run`).

### Unit and integration tests

1. **`tests/hero-section.test.tsx` (Requirement 10.3).** Renders `HeroSection` with the real Hero
   content and asserts:
   - the h1 text equals `businessConfig.copy.homepageHeadline`;
   - a link named `businessConfig.copy.primaryCta` (`BOOK YOUR SET`) has `href="/book"`;
   - a link named `businessConfig.copy.secondaryCta` has `href="/lookbook"`;
   - the main image has its registry alt text and no `loading="lazy"`;
   - the hero `<figure>` has a `<figcaption>` containing "Concept artwork".
2. **`tests/home-page.test.tsx` (Requirements 1.2, 1.4, 6.6, 7.2, 8.2, 8.5, 3.9).** Awaits the
   `HomePage` Server Component, renders its output and asserts:
   - eleven `<section>` regions in the required order (by heading text);
   - each section's `aria-labelledby` points to a heading inside that section;
   - exactly one h1;
   - no `main`, `banner`, `navigation` or `contentinfo` role inside the output;
   - every section has visible text;
   - exactly one image is non-lazy and all others have `loading="lazy"`;
   - every `<figure>` containing an image has a `<figcaption>` containing "Concept artwork";
   - the Instagram anchor has `href` equal to `facts.instagramUrl`, `target="_blank"`, `rel`
     containing `noopener` and `noreferrer`, and an accessible name that starts with its visible
     text and contains "opens in a new tab".
3. **`tests/homepage-content.test.ts` (Requirements 2.6, 3.3, 3.5–3.7, 8.1, 9.1, 9.4, 9.5).**
   - Every internal href is a Business_Config route path.
   - Hero and CTA strings are identical (`===`) to the Business_Config values.
   - The Meet The Artist statement contains "awaiting business confirmation".
   - A notice is present whenever any category is `"demonstration"`.
   - How It Works has at least 3 steps, and one step contains the review-before-confirmation wording.
   - No content string matches price, duration, rating or instant-confirmation patterns
     (`$`, `CAD`, `\d+ ?min`, `★`, `instant`).
   - Every content image's alt text is non-empty and begins "Concept artwork:".
   - The manifest's marked table equals the registry (see Manifest synchronisation).
   - No confirmed Business_Config value (name, email, phone, URLs, booking route, headline,
     statement, tagline, CTA labels, Your Art copy) appears as a string literal in
     `components/home/` or `lib/content/` (Requirement 9.1).
4. **`tests/homepage-tokens.test.ts` (Requirements 4.5–4.8, 6.1).** Scans `components/home/` and
   `app/(public)/page.tsx` against the allowed-literal list: rejects hex, `rgb(`, `hsl(`, numeric
   spacing utilities, negative utilities, non-token arbitrary values, opacity modifiers other than
   `border-espresso/15`, `sm:` prefixes and `style=` attributes. Structural utilities in the allowed
   list are explicitly permitted, so they do not produce false positives.
5. **`tests/homepage-assets.test.ts` (Requirements 4.8, 6.5; M2).** For each registry image:
   - the file exists under `public/`;
   - the root `<svg>` `width`, `height` and `viewBox` match the registry size;
   - only allowed elements are used; no forbidden content appears;
   - every colour is a brand hex value read from `globals.css`, `none` or `url(#id)`;
   - the file is ≤ 10 KB, and all twelve total ≤ 80 KB.

The existing 27 Foundation tests must keep passing. `focus-and-motion.test.ts` covers
`components/home/` automatically because it walks `components/`.

**Early risk check.** The first image-rendering task confirms that `next/image` renders in jsdom
under Vitest 4 (Next's default image config, an SVG `src`, and `preload` calling `ReactDOM.preload`).
If it does not, the fallback is a documented `vi.mock("next/image")` that renders a plain `<img>`
with the same props. That decision is made in that task, not assumed here.

### Browser verification (not committed; same method as Foundation Tasks 16–17)

A headless Edge probe over CDP loads `/` from `npm run start` at all eight Viewport_Set widths and
checks:

- `scrollWidth <= clientWidth` (no horizontal scroll, Req 6.2);
- no interactive element's bounding box overlaps another or extends beyond the viewport (Req 6.3);
- the Hero accent's bounding box lies inside the hero image wrapper and intersects no text or CTA
  (C1);
- the longest CTA fits at 375 px without clipping;
- focus is visible when tabbing through every homepage link (Req 8.3);
- with emulated `prefers-reduced-motion: reduce`, computed `transition-duration` is `0s` (Req 5.3);
- the hero image request starts from the preload link;
- cumulative layout shift from images is zero (`PerformanceObserver`, Req 6.5).

Results are reported per width. Playwright remains out of scope.

### Command gates (Requirement 10)

`npm run typecheck` (`next typegen && tsc --noEmit`), `npm run lint`, `npm test`, `npm run build`,
each exiting 0, run from a clean `.next` before the final commit.

---

## Dependencies and Implementation Risks

### Dependencies

| Dependency | Type | Needed before |
|---|---|---|
| Homepage copy approval | Business / review | Done: see [Homepage copy](#homepage-copy) |
| `docs/IMAGE_MANIFEST.md` marked "Homepage concept artwork" table (12 rows) | Documentation | Image registry and manifest test |
| `text-link` utility in `globals.css` | Foundation utility extension | `CtaLink` |
| 12 concept SVG files meeting the SVG content rules | Assets | Image sections and asset test |
| No npm packages | — | — |

### Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| `next/image` behaves differently in jsdom (`preload`, image config) | Medium | Verify in the first image task; documented `vi.mock` fallback |
| Concept SVGs look unfinished next to editorial typography | Medium | Restrained tonal compositions in brand colours; reviewed in a browser before commit |
| Requirements 2.5 and 3.2 stay unmet | Certain | Accepted compromise (decision A); follow-up recorded in `docs/ASSUMPTIONS.md` |
| Longest CTA wraps awkwardly at 375 px | Low | Measured in the probe; `text-xs` below `md:` if needed |
| Token or confirmed-literal scans produce false positives | Low | Explicit allow-list; scans limited to `components/home/`, `lib/content/` and `page.tsx` |
| Visible demo labels feel heavy on an editorial page | Medium | Small `editorial-label` styling, one label per section or image group |

---

## Explicitly Unresolved Business Decisions

These are outside the design's authority. Each has a safe default that the design already uses.

1. **Service menu:** final category names, summaries, prices and durations. Default: the two
   demonstration categories, labelled.
2. **Brand Introduction prose:** any owner-approved studio description. Default: tagline plus
   confirmed facts only.
3. **Booking process wording:** the exact steps, and any deposit, cancellation or response-time
   policy. Default: four draft steps, labelled, with review-before-confirmation.
4. **Artist profile:** name, biography, qualifications, awards, experience, portrait. Default:
   "Artist profile awaiting business confirmation."
5. **Genuine testimonials:** collection, consent and approval process. Default: invitation panel.
6. **Real photography and client-artwork permissions:** source, licensing, consent for Client
   Canvas. Default: labelled concept artwork (decision A); Requirements 2.5 and 3.2 unmet until then.
7. **Instagram showcase:** whether to show real posts later, which would need an Instagram
   integration in its own spec. Default: concept tiles plus a profile link.
8. **Launch copy for temporary development content:** owner-approved wording to replace every row
   marked Temporary in [Homepage copy](#homepage-copy). Default: the temporary wording, clearly
   identified as not launch copy.

---

## Requirements Traceability

| Requirement | Status | Design coverage |
|---|---|---|
| 1.1, 1.6 | Met | Inside the `(public)` layout; no shell components or landmarks |
| 1.2 | Met | Homepage Structure table; order asserted in `home-page.test.tsx` |
| 1.3 | Met | Eleven Section_Components with typed `content` props |
| 1.4 | Met | Every section has confirmed copy, labelled temporary content or a truthful statement; tested |
| 1.5 | Met | Band rule: all content inside `PageContainer` |
| 2.1, 2.2 | Met | Hero copy from Business_Config |
| 2.3, 2.4 | Met (C5) | Config labels `BOOK YOUR SET` / `EXPLORE THE LOOKBOOK`; routes `/book`, `/lookbook` |
| **2.5** | **Unmet: accepted temporary compromise (A)** | Concept artwork via `next/image`, labelled; not a photograph |
| 2.6, 8.1 | Met | Alt text in the registry equals the marked manifest table; tested |
| 2.7, 6.5 | Met | Intrinsic `width`/`height` on every image; CLS probe |
| 2.8 | Met | `preload` (Next 16 replacement for `priority`) on the hero main image only |
| 3.1 | Met | Tagline plus confirmed facts |
| **3.2** | **Unmet: accepted temporary compromise (A)** | Layout, `next/image` and alt text in place; concept artwork cannot show Nail Up's artistry |
| 3.3–3.10 | Met | Section-by-section design; content tests |
| 4.1, 4.2 | Met | Asymmetric split layouts and layered Hero; large-format Signature Artistry image |
| 4.3, 4.4 | Met | Serif/sans families; `editorial-label` eyebrows |
| 4.5–4.7 | Met (D2) | Allowed-literal list; token test |
| 4.8 | Met | Eight brand tokens in components; SVG colours limited to brand hex values (asset test) |
| 4.9 | Not triggered | No semantic states needed |
| 5.1 | Not triggered | No animation in this phase (approved decision 2) |
| 5.2–5.5 | Met | Token hover states; global reduced-motion rule; no blocking motion; no Client Components |
| 6.1 | Met | Foundation breakpoints only; `sm:` rejected by test |
| 6.2, 6.3 | Met (browser probe) | Containment rules; probe at eight widths, including the accent check |
| 6.4, 6.6, 6.7 | Met | `w-full h-auto`; lazy-loading rule; no extra navigation |
| 7.1–7.3, 7.5 | Met | Placeholders untouched; CTA routes from config; `(public)` only |
| 7.4 | Met (D5) | `facts.bookingRoute` and `getRoute()` lookups |
| 8.2–8.5 | Met | Accessibility table; heading-association test |
| 8.6 | Not triggered | Decorative rule and type exist; no decorative image this phase |
| 9.1–9.6 | Met | Data Seam, copy kinds, type-level omission, demo labels, literal-duplication test, no Supabase |
| 10.1–10.5 | Met | Five test files and command gates |

---

## Design Decisions and Rationale

- **No Client Components.** Hover is CSS and there is no animation, so nothing needs browser
  JavaScript beyond what the Foundation shell already ships.
- **SVG concept artwork (decision A).** Visibly non-photographic, small, versionable, free of
  licence questions and needing no Next.js config change. It leaves Requirements 2.5 and 3.2 unmet
  until real photography is available.
- **No aspect-ratio tokens (decision D4).** Each artwork is drawn at its display ratio, so intrinsic
  `width`/`height` with `h-auto` reserves the right space. Aspect frames become useful only when
  real photos with different ratios arrive, and belong to that follow-up.
- **Accent contained in its column.** Positioning the Hero accent inside the image column, with
  padding instead of negative offsets, makes overlap with the text or CTAs impossible by
  construction rather than by tuning.
- **`HomeSection` owns the heading.** Rendering the heading in the wrapper guarantees every section
  is labelled by a real heading.
- **`preload` alone on the hero image.** It guarantees non-lazy loading (Req 2.8) and an early fetch,
  without the combinations Next.js rejects or advises against.
- **Champagne Booking CTA band (decision D1).** Keeps the existing primary button and the focus
  token valid without new variants.
- **Type-level omission of unconfirmed facts.** Content types with no price, artist-name or review
  fields make fabrication a type error.
- **Marked manifest table.** Keeps the automated alt-text guarantee (Req 2.6, 8.1) without parsing
  free-form Markdown.
- **Async Data_Seam.** Matches the future Supabase call shape, so neither the page nor the sections
  change when real data arrives.
- **Removed during the complexity review:** the image `aspect` and `source` fields, the `sizes`
  field and its breakpoint test, all three aspect-ratio tokens, the decorative monogram, the
  optional-heading mode of `HomeSection`, the separate `SectionHeader` component (folded into
  `HomeSection`), the optional `image` on service categories, and the per-page heading-id map
  (each section owns its id).
