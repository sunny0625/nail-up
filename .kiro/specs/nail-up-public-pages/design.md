# Design Document

## Overview

This is the technical design for **Feature Spec 03, "nail-up-public-pages"**. It builds the complete content of five public routes — `/services`, `/lookbook`, `/love-notes`, `/about`, `/contact` — on top of the Foundation (Spec 01) and Homepage (Spec 02) deliverables already in the repository. These five routes currently render `PlaceholderPage` (`components/layout/placeholder-page.tsx`).

Inspected at the current HEAD (`4e83168`, "feat: implemented spec2 homepage feature"), from `package.json`: Next.js 16.4.6, React / React DOM 19.3.0, `@types/react` 19.3.0 (declares `inert?: boolean`), TypeScript 5.9.3 (strict), Tailwind CSS 4.3.5, ESLint 9.39.5 with `eslint-config-next` 16.4.6 (flat config), Vitest 4.1.12, jsdom 31.0.1, `@testing-library/react` 16.3.3 and `@testing-library/dom` 10.4.2. `zod` 4.6.7 is present in `node_modules` only as a transitive dependency (via `eslint-plugin-react-hooks` → `zod-validation-error`); it is **not** a direct `dependencies`/`devDependencies` entry in `package.json`, so application code must not import it until the user approves it as a direct dependency (see Dependencies).

**Revision note (2026-11-30).** The user explicitly chose **Option 2** for the earlier Contact question (historically labelled A1): drop the semantic HTML `<form>`. The Contact_Form is now an accessible group of controls with explicit `type="button"` buttons, matching the approved revised requirements.md (Requirement 8 criteria 21 to 25). The earlier hydration-gated `<form>` design (native submit guard, `method="dialog"`, React `onSubmit`, form-navigation prevention) is **rejected**, and the residual-risk question tied to it is resolved by this architectural change rather than by accepting the risk. The strict no-network-request and no-persistence requirements are unchanged. The separate, earlier approval of the `/contact` CSP header is retained as defence in depth (see "Approved CSP safeguard").

### Design goals

1. **Reuse, don't duplicate.** Every page sits inside the existing Application_Shell (`app/(public)/layout.tsx`), uses the existing design tokens (`app/globals.css`), and reuses `PageContainer`, `CtaLink`, `DemoNotice`, the `HomeSection`-style patterns, `getRoute()`, and `businessConfig` wherever their contracts fit. No shadow copies of these are created.
2. **One seam, swappable backend.** A single `Data_Access_Layer` module per content type is the only way pages read content. Internally it reads an in-code `Content_Source` today; tomorrow the same exported async function signatures can be backed by Supabase queries without touching a single page or component.
3. **Never fabricate.** Every optional business fact (address, hours, prices, durations, artist bio, reviews) is modelled as an **absent** value, not a fabricated placeholder string. Rendering turns "absent" into one consistent `Awaiting_Confirmation_State`, never into invented content.
4. **Server-first, JavaScript-optional.** Pages are Server Components. Client Components are limited to the interactive islands the requirements name: the Lookbook gallery island (category filter and Lightbox, one Client Component tree), the Contact_Form, and (reused as-is) `MobileNav`/`NavLink`. Every island is rendered on the server first and must produce safe, honest HTML without JavaScript: the Lookbook shows its whole gallery with no operable controls, and the Contact page shows a static explanation, the working WhatsApp and email links and the privacy link, with no Contact_Form control presented as operable (the accessible group of controls is rendered only after hydration, so it is never shown inert without JavaScript). The Contact interaction contains no HTML `<form>` element at any time.
5. **Accessible and responsive by construction**, not by late audit: every new component is built directly against the Foundation's design tokens, focus/landmark rules and the eight-breakpoint Viewport_Set. Claims about real browser focus, layout and screen readers are assigned to the manual browser QA list, never to jsdom tests.

### What this feature delivers

- Zod `Content_Schema`s and inferred types for `Service`, `LookbookItem`, `Testimonial`, `ArtistProfile` (`lib/validation/*.ts`).
- A `Content_Source` module per content type plus one Data_Access_Layer module exposing `getServices()`, `getLookbookItems()`, `getTestimonials()`, `getArtistProfile()` (`lib/content/*.ts`).
- Five route implementations replacing `PlaceholderPage` in `app/(public)/services`, `/lookbook`, `/love-notes`, `/about`, `/contact`.
- New page-specific components under `components/services/`, `components/lookbook/`, `components/love-notes/`, `components/about/`, `components/contact/`.
- Updated `lib/config/page-metadata.ts` call sites (new `Metadata` exports per page) — the module itself (`getRoute`, `placeholderMetadata`) is reused unchanged.
- Updated `docs/IMAGE_MANIFEST.md` entries for any new image placeholders this spec introduces (plan only; see Image Loading Decision Table — this spec reuses the `IMAGE_MANIFEST.md` table rows that already exist for `services/`, `lookbook/`, `artist/`, `clients/` and will not invent photography).
- Unit and component tests under `tests/` for every testable acceptance criterion (Requirement 13), plus a Manual Browser QA checklist for what jsdom cannot verify.

### What this feature explicitly defers (reaffirming Out of Scope)

- Writing the user-approved `/contact` CSP response header (`form-action 'none'`, defence in depth only, outside the requirements) into `next.config.ts`. This document specifies it (see "Approved CSP safeguard"); the change itself belongs to the implementation phase.
- Supabase connection of any kind (no client, schema, migration, or env read). The Data_Access_Layer is structured so this is a drop-in replacement later.
- `/book` and `/your-art` page content and their backends.
- Server-side contact processing, rate limiting, email sending.
- Genuine photography, prices, durations, artist details, reviews.
- Admin CMS.
- Playwright end-to-end tests. The requirements do not demand them (Requirement 13 names unit tests, component tests, static checks and build checks only), so browser behaviour is covered by the manual QA checklist in this design.

---

## Architecture

### Layering

```
app/(public)/{services,lookbook,love-notes,about,contact}/page.tsx   (Server Components, "the page")
        │  calls
        ▼
lib/content/{services,lookbook,testimonials,artist-profile}.ts       (Data_Access_Layer, async fns)
        │  validates EVERY record (published or not) against
        ▼
lib/validation/{service,lookbook-item,testimonial,artist-profile}.ts (Zod Content_Schema + inferred types)
        │  reads
        ▼
lib/content/sources/{services,lookbook-items,testimonials,artist-profile}.ts (Content_Source: in-code records)
        │  references
        ▼
lib/config/business.ts (Business_Config: confirmed facts, routes, copy)   public/images/** (existing assets)
```

Components only ever import from `lib/content/*.ts` (the Data_Access_Layer) and `@/types/content` (inferred types). They never import `lib/content/sources/*` or any Zod schema module directly — this is what makes the future Supabase swap invisible to the page layer (Requirement 2.3). The two exceptions are intentional and listed in the Components section: the Contact_Form imports its own Zod schema (Requirement 8.11 requires Zod in the browser), and client modules import only plain constants and `import type` aliases, never a Zod schema, so the Lookbook client bundle carries no Zod.

### Data_Access_Layer validation rule (single rule)

`getServices()`, `getLookbookItems()` and `getTestimonials()` follow exactly this order:

1. Read **all** source records for the content type, published and unpublished alike.
2. Parse **every** record with its Content_Schema. If any record fails (published or not), raise the documented error naming the content type, the record id and the failing field path, and return nothing. This is why a malformed unpublished record cannot silently become public later when someone flips its `published` flag.
3. Only after all records have parsed, filter to `published === true`, apply the documented ordering, and return.

`getArtistProfile()` applies steps 1 and 2 to its single record, raising the same error with record id `<unknown>` (ArtistProfile has no `id`), and returns the parsed record directly. ArtistProfile has no `published` field, so step 3 does not apply to it.

Requirement check: Requirement 2.4 says the layer validates "each returned record" and 2.5 says "IF a Content_Source record fails Content_Schema validation, THEN raise an error". Validating every record is stricter than 2.4 and is exactly what 2.5 says, so this is compatible with the requirements and weakens nothing. Requirement 2.6 (return only published records) is applied in step 3 to the three content types that have a `published` flag. No conflict.

### Why a `lib/content/sources/` subfolder and a `components/public-pages/` folder

How the repository is organised today: `components/` has one folder per feature area (`components/home/`, `components/layout/`), `lib/config/` holds typed config modules, and `lib/content/` holds the homepage content (`homepage.ts`, `homepage-images.ts`) with types under `types/`. This spec continues that shape:

- `components/<feature>/` per page area, matching `components/home/` and `components/layout/`.
- `components/public-pages/` holds only primitives used by more than one of the five pages (`PageHeader`, `AwaitingConfirmation`, `DemonstrationLabel`, `AspectFrame`, `use-hydrated.ts`). It exists because `components/home/` primitives are homepage-named and `components/layout/` is shell-only; importing a homepage-named component into non-homepage pages would be misleading.
- `lib/content/sources/` separates raw candidate records from the function that validates, filters and orders them. `lib/content/homepage.ts` inlines its content, which works for one small page. Here the volume is larger and each record must pass through a schema, so the split keeps files small and keeps the DAL logic identical to what a Supabase version needs (Requirement 2.10). For the three list-based content types (Service, LookbookItem and Testimonial) that logic is fetch rows → parse all → filter published → order → return. ArtistProfile is parsed as one record and returned without publication filtering or list ordering. It is additive: `lib/content/homepage.ts` is untouched.

### Request flow (Lookbook page, representative of the pattern)

```mermaid
sequenceDiagram
    participant Browser
    participant Page as app/(public)/lookbook/page.tsx (RSC)
    participant DAL as lib/content/lookbook.ts
    participant Schema as lib/validation/lookbook-item.ts
    participant Source as lib/content/sources/lookbook-items.ts
    participant Gallery as components/lookbook/lookbook-gallery.tsx (Client Component)

    Browser->>Page: GET /lookbook
    Page->>DAL: await getLookbookItems()
    DAL->>Source: read ALL records (published and unpublished)
    DAL->>Schema: LookbookItemSchema.parse(record) for EVERY record
    Schema-->>DAL: validated records (throws on any invalid record)
    DAL->>DAL: filter published === true, keep display order
    DAL-->>Page: readonly LookbookItem[]
    Page->>Gallery: items (serialisable plain objects) as props
    Note over Gallery: Rendered on the server with activeCategory = "all".<br/>HTML contains every published item, no operable controls.
    Gallery-->>Browser: complete server-rendered HTML
    Note over Browser: After hydration the same component enables the filter bar<br/>and thumbnail triggers; filtering is React state, not DOM mutation.
```

### Response headers (Contact page only)

The user-approved `Content-Security-Policy: form-action 'none'` header for `/contact` sits outside the page/DAL layering: it is declarative configuration in the `headers` key of `next.config.ts`, matched on the exact path `/contact`, and is not read or set by any component. It is defence in depth against a form being introduced on `/contact` by a future change. It is **not** the mechanism that makes the Contact_Form safe: the group-of-controls architecture has no `<form>` element, so nothing depends on the header. requirements.md contains no CSP requirement; the header is a user-approved safeguard outside the requirements, traced to Requirements 8.16 and 12.7 as defence in depth. Details, the exact source matching and the verification plan are in the Contact_Form Architecture section ("Approved CSP safeguard") and Manual Browser QA 7. It is not implemented by this design document.

### Admin boundary and navigation integration

No change to `app/(public)/layout.tsx`, no new route outside `(public)`, no file under a hypothetical `app/admin/`. The five pages replace `PlaceholderPage` call sites only; `MainNav`/`Footer`/`businessConfig.routes` already list all five routes and already mark the active one via `NavLink`'s `aria-current="page"` — nothing there needs to change (Requirement 11.1, 11.5).

---

## Components and Interfaces

### Reused as-is (no modification)

| Component / module | Path | Reused for |
| --- | --- | --- |
| `PageContainer` | `components/layout/page-container.tsx` | Width containment on every new page/section |
| `CtaLink` | `components/home/cta-link.tsx` | Every internal booking/contact CTA |
| `DemoNotice` | `components/home/demo-notice.tsx` | Demonstration labels on Services, Lookbook, Love Notes |
| `getRoute`, `placeholderMetadata` pattern | `lib/config/page-metadata.ts` | Route resolution, per-page `Metadata` (new metadata objects added, function reused) |
| `businessConfig` | `lib/config/business.ts` | All confirmed facts/copy/routes on all five pages |
| `ErrorState`, `app/(public)/error.tsx` | `components/layout/error-state.tsx` | Unchanged; already wraps all public routes |
| `AnnouncementBar`, `Header`, `Footer`, `MainNav`, `MobileNav`, `NavLink`, `SocialLinks`, `BookCta` | `components/layout/*` | Unchanged; Application_Shell |
| Design tokens, `editorial-label`, `button-primary/secondary`, `text-link`, focus ring, reduced-motion block, `--motion-duration` (200 ms), `--motion-ease` | `app/globals.css` | All new UI |

### New shared primitives (`components/public-pages/`)

| Component | Responsibility | Used by |
| --- | --- | --- |
| `PageHeader` | Eyebrow + `h1` + intro paragraph, the pattern Requirement 1.3 asks every page to share | All five pages |
| `AwaitingConfirmation` | Renders the fixed string "Awaiting business confirmation" with a consistent visual treatment (not colour-only — Requirement 10.8) | Services (duration), About (all optional fields), Contact (address/hours note) |
| `DemonstrationLabel` | Visible "Demonstration" badge for an individual catalogue/gallery/testimonial item (uses `editorial-label`) | Services, Lookbook, Love Notes |
| `AspectFrame` | A wrapper enforcing an aspect-ratio box around `next/image` so every image reserves layout space | Lookbook, Services, Love Notes, About |
| `use-hydrated.ts` | `useHydrated()` hook (see Hydration gate below) | Lookbook gallery, Contact_Form |

`PageHeader` signature:

```ts
type PageHeaderProps = Readonly<{
  eyebrow: string;
  heading: string;      // rendered as h1
  intro?: ReactNode;
}>;
export function PageHeader(props: PageHeaderProps): ReactNode;
```

### Hydration gate (`useHydrated`)

Both interactive islands need "static HTML on the server and during hydration, interactive afterwards" without a hydration mismatch. The hook is:

```ts
// components/public-pages/use-hydrated.ts  (no "use client" needed: only imported by client components)
const subscribe = () => () => {};
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
```

`useSyncExternalStore` returns `getServerSnapshot()` (`false`) during server rendering **and** during hydration, and then re-renders with `getSnapshot()` (`true`) after hydration. The first client render therefore equals the server HTML, so there is no mismatch, and no `useEffect` is needed to flip the flag. It reads no `window`, `matchMedia`, `Math.random` or `Date`. In a plain client render (RTL `render`, no hydration) it returns `true` immediately, which is what interaction tests rely on.

**Purpose of the gate.** For the Lookbook it keeps the server HTML complete and avoids exposing non-working controls without JavaScript. For the Contact_Form its only purpose is the same: with JavaScript unavailable (or before hydration) the page must not present Contact controls as operable (Requirement 8.25), so the controls are rendered only when `hydrated === true`. The gate is **not** a safety mechanism against form submission, because the Contact interaction contains no `<form>` element and no submission mechanism exists to guard (see Contact_Form Architecture).

### Services page (`app/(public)/services/page.tsx`)

```
components/services/
  services-page-content.tsx   (Server) — fetches via getServices(), groups by category, renders sections
  service-category-section.tsx (Server) — one Service_Category heading + grid of ServiceCard
  service-card.tsx             (Server) — one Service: image, title, description, price/duration, demo label, CTA
  price-display.tsx            (Server) — pure formatter component wrapping lib/formatting/price.ts
  duration-display.tsx         (Server) — pure formatter component wrapping lib/formatting/duration.ts
  empty-catalogue.tsx           (Server) — Requirement 3.12 empty state
```

No Client Component is needed on this page.

### Lookbook page (`app/(public)/lookbook/page.tsx`)

```
lib/content/lookbook-categories.ts   plain constants, no Zod: LOOKBOOK_CATEGORIES (the nine values, fixed order) and LOOKBOOK_CATEGORY_LABELS
components/lookbook/
  lookbook-gallery.tsx     ("use client") — the single island. Owns state, renders filter bar, live region, list, empty message, Lightbox
  lookbook-filter-bar.tsx  (no directive; imported by the gallery) — "All" + nine category buttons
  lookbook-thumbnail.tsx   (no directive; imported by the gallery) — one <li>: figure + next/image + optional trigger overlay
  lightbox.tsx             (no directive; imported by the gallery) — the modal viewer (see Lightbox section)
```

`LookbookCategory` in `lib/validation/lookbook-item.ts` is `z.enum(LOOKBOOK_CATEGORIES)`, so the schema and the UI share one list while client modules import the constants, not Zod.

**Component boundary and data flow (replaces the earlier "toggle `hidden` on server-rendered nodes" idea, which fights React's reconciliation):**

1. The Server Component page awaits `getLookbookItems()` and passes the result as a prop: `<LookbookGallery items={items} />`. `items` is a `readonly LookbookItem[]` of plain serialisable objects (strings, numbers, booleans; no functions, `Date`s or class instances). `LookbookItem` is imported with `import type` only.
2. `LookbookGallery` is the **only** Client Component for this page. It holds `activeCategory` (`"all" | LookbookCategoryValue`, initial `"all"`), `hasChangedFilter` (boolean, initial `false`) and `openerId` (`string | null`, initial `null`).
3. It derives `visibleItems = activeCategory === "all" ? items : items.filter(i => i.category === activeCategory)` during render. Items that do not match are simply **not rendered**. There is no `hidden`, `aria-hidden` or DOM mutation of list nodes anywhere.
4. Next.js server-renders Client Components on the first request, so the initial HTML is the "All" view: every published item, in DAL order, and (see Hydration behaviour below) no operable controls. With JavaScript disabled that is the final state, which satisfies Requirements 4.15 and 4.16.
5. Items are keyed by `item.id` (stable; unique per record), so filtering preserves item identity and relative order, and React reuses nodes.

**Hydration behaviour (pass 1 equals server HTML, pass 2 adds interactivity).** `const hydrated = useHydrated()`.

| Element | `hydrated === false` (server HTML, hydration render, JS off) | `hydrated === true` |
| --- | --- | --- |
| Filter bar (`role="group"`, label "Filter the lookbook by category") | Rendered with the same ten `<button type="button" disabled>` elements, wrapper `aria-hidden="true"`, `inert`, and `invisible`. It reserves its own space (no layout shift on hydration), exposes nothing to assistive technology, and cannot be focused or activated. | Wrapper loses `aria-hidden`/`inert`/`invisible`; buttons are enabled with `onClick` and `aria-pressed`. Same DOM nodes, only attributes change, so nothing remounts. |
| Live region (`<p role="status" aria-live="polite" class="sr-only">`) | Rendered empty (an empty live region is harmless, and it must exist before its text changes). | Text derived from state (see below). |
| Thumbnail trigger (`<button type="button">` overlay, absolutely positioned, sibling of the `<figure>`) | Not rendered. The `<figure>` with the `next/image` and caption is the whole item. | Rendered as a sibling after the `<figure>`; the image element is not wrapped or re-parented, so it does not remount. |
| Lightbox | Not rendered. | Rendered only while `openerId !== null` and the opener is in `visibleItems`. |

Trade-off, accepted: with JavaScript disabled there is an invisible gap the height of the filter bar above the gallery. Without the reserved space the filter bar appearing at hydration would push the gallery down for every normal visitor. The gap is flagged in the manual QA list.

**Live region text** (derived from state, never from an effect): empty string until `hasChangedFilter` is `true`; afterwards `Showing ${n} of ${total} looks.` where `n = visibleItems.length`, `total = items.length`, or, when `n === 0` for a selected category, the empty-category message `There are no published ${label} looks yet.`.

**Zero-item categories (Requirement 4.3, 4.8).** The filter bar iterates `LOOKBOOK_CATEGORIES`, not the categories found in `items`, so all nine categories plus "All" are always selectable. Selecting a category with no items renders, in place of the list, a visible paragraph with the same sentence as above plus a `<button type="button">Show all looks</button>` that sets `activeCategory` back to `"all"`. The live region announces the sentence. Focus stays on the filter button the visitor used; it is not moved.

**Selected state** is exposed with `aria-pressed` on each filter button and shown with a visible underline and font-weight change (not colour alone).

**Filter animation (Requirement 4.12).** After `hasChangedFilter` becomes `true`, each rendered `<li>` gets a fade-in class that uses `--motion-duration` (200 ms, under the 300 ms limit) and `--motion-ease`. The class is absent for the initial render, so there is no load-time animation and no mismatch. The global reduced-motion block removes the animation.

**Layout (masonry).** See "Masonry implementation" below. The thumbnail `<li>` carries `data-item-id` for tests.

**Thumbnail trigger accessible name:** `Open image ${n}: ${alt}` where `n` is the item's 1-based position in the **unfiltered** list. The ordinal makes every name unique even if two items share the same alt text, and it is stable across filtering.

#### Masonry implementation

Requirements 4.1 and 4.2 ask for an editorial masonry layout with one column below 768 px, two from 768 px and three from 1024 px, and Requirement 4.15/4.16 require the complete gallery without JavaScript. Options compared:

| Option | Masonry look | DOM order vs. visual order | JS needed / hydration risk | Verdict |
| --- | --- | --- | --- | --- |
| CSS multi-column (`columns-1 md:columns-2 lg:columns-3`, `break-inside: avoid`) | True masonry, uneven heights | DOM order is the visual column flow: items fill column 1 top to bottom, then column 2, then column 3. Tab order, Lightbox next/previous order and visual flow all agree. Reading across a visual row is not the logical order. | None; single DOM copy; breakpoints are pure CSS | **Chosen** |
| CSS Grid with row spans / `grid-auto-flow: dense` | Masonry-like | Dense packing moves later items into earlier gaps, so visual order differs from DOM and focus order | None | Rejected: reorders |
| JS column distribution (round-robin into N columns) | True masonry | DOM is column-major, but N depends on the viewport, which is unknowable at server render | Needs `matchMedia`, causing hydration mismatch, or three duplicate DOM copies | Rejected |
| Plain CSS Grid, rows with item aspect-ratio variety | Not true masonry | Row-major, DOM equals visual | None | Fallback only if multi-column proves unusable in QA |

Rules the implementation must follow: DOM order is exactly the Data_Access_Layer display order (and the filtered subsequence of it); no CSS `order`, no `flex-direction: *-reverse`, no `grid-auto-flow: dense`, no JS reordering; each `<li>` uses `break-inside: avoid` so a figure and its trigger never split across columns; thumbnails sit in `AspectFrame`s so heights are known before images load. The logical order is the curated order the business supplies; the data has no row semantics, and every trigger name carries its ordinal ("image n"), so no meaning depends on which visual row an item lands in. Visual and Tab order are compared in real browsers at all eight widths (manual QA).

### Love Notes page (`app/(public)/love-notes/page.tsx`)

```
components/love-notes/
  love-notes-page-content.tsx (Server) — fetches via getTestimonials(), splits featured/remaining
  testimonial-quote.tsx        (Server) — one Testimonial: blockquote, attribution, optional photo, demo label
  all-demo-notice.tsx          (Server) — Requirement 6.13 notice
  empty-testimonials.tsx       (Server) — Requirement 6.14 empty state
```

### About page (`app/(public)/about/page.tsx`)

```
components/about/
  about-page-content.tsx   (Server) — fetches via getArtistProfile(), renders the four sections in order
  artist-field.tsx         (Server) — renders one optional Artist_Profile field as text OR AwaitingConfirmation
  specialties-section.tsx  (Server) — derives the specialties list only from the categories of published Services (display names in the fixed category order); Business_Config has no specialties field and supplies no specialty values, only surrounding business facts (for example the location)
```

### Contact page (`app/(public)/contact/page.tsx`)

```
lib/validation/contact-form.ts   ContactFormSchema (Zod) — imported only by contact-form.tsx
components/contact/
  contact-page-content.tsx  (Server) — page shell, renders ContactChannels, the h2 "Message form (demonstration)" (id="contact-message-heading") with ContactForm, the single /privacy link (its only owner, rendered once) and the address/hours note
  contact-channels.tsx      (Server) — WhatsApp / email / Instagram links from Business_Config; exports the link component reused by the demonstration notice and the static fallback
  contact-form.tsx          ("use client") — the Contact_Form: a hydration-gated accessible group of controls (role="group", three labelled fields, type="button" "Check message" and "Clear"), NOT an HTML <form>; static explanation with WhatsApp and email links until hydrated; renders no /privacy link (see Contact_Form Architecture)
```

### Supabase-replacement contract

Every Data_Access_Layer function keeps this exact signature when Supabase is introduced in a later spec:

```ts
export async function getServices(): Promise<readonly Service[]>;
export async function getLookbookItems(): Promise<readonly LookbookItem[]>;
export async function getTestimonials(): Promise<readonly Testimonial[]>;
export async function getArtistProfile(): Promise<ArtistProfile>;
```

Today's implementation: `sources/*.ts` records → `Schema.parse()` on every record → filter `published` → order → return. (`getArtistProfile()`: parse the single record → return, with no `published` filter.) A future Supabase implementation: `supabase.from(table).select()` → `Schema.parse()` on each returned row (defence against drift between DB and schema) → RLS or an explicit `.eq("published", true)` → return, mapped to the same return type. That publication filter applies only to the three list-based content types (Service, LookbookItem and Testimonial). ArtistProfile remains a singleton record and receives no `published` filter, because its schema has no `published` field. Callers only see the function signature and the inferred type, so no caller changes.

---

## Data Models

All schemas live in `lib/validation/`, one file per content type, built with Zod (pending approval and install — see Dependencies). TypeScript types are `z.infer<typeof Schema>`, exported from the same file and re-exported from `types/content.ts` as type aliases only, mirroring the existing `types/homepage.ts` convention of "types only, no runtime code" at the `types/` layer.

### Shared primitives

```ts
// lib/validation/shared.ts
import { z } from "zod";

/** Non-empty after trimming. Used for every "fabricated placeholder" guard. */
export const NonBlankString = z.string().trim().min(1);

/** CAD integer cents (Requirement 3.9). Non-negative integer. */
export const PriceCents = z.number().int().nonnegative();

/** Integer minutes (Requirement 3.9). Positive integer. */
export const DurationMinutes = z.number().int().positive();

export const PublishedFlag = z.object({ published: z.boolean() });
```

**Image schemas.** `lib/validation/shared.ts` also defines two image schemas that mirror the homepage image types in `types/homepage.ts`, including the `kind` discriminant:

- `ContentImageSchema` is the complete homepage image union: a discriminated union on `kind` of the content branch (`{ kind: "content", src, width, height, alt }`) and the decorative branch (`{ kind: "decorative", src, width, height }`).
- `RecordImageSchema` is the content-only branch of that union (the same schema object, not a copy). It requires non-blank descriptive alt text (`alt: NonBlankString`).
- Content records use `RecordImageSchema` for every image field (`Service.image`, `LookbookItem.image`, `Testimonial.clientPhoto`, `ArtistProfile.photo`), so a decorative image cannot be supplied as a service, lookbook, testimonial or artist-profile image.
- The homepage image types in `types/homepage.ts` are unchanged.

### Service (Requirement 2, 3)

```ts
// lib/validation/service.ts
export const ServiceCategory = z.enum([
  "nail-extensions",
  "signature-sets",
  "custom-nail-art",
  "maintenance-and-refills",
  "removal-and-repairs",
]);

export const ServiceSchema = z.object({
  id: NonBlankString,
  title: NonBlankString,
  description: NonBlankString,
  image: RecordImageSchema,            // { kind: "content", src, width, height, alt } — content-only branch, non-blank alt
  category: ServiceCategory,
  priceCents: PriceCents.optional(),   // absent => Price_Enquiry_Message
  durationMinutes: DurationMinutes.optional(), // absent => "awaiting business confirmation"
  bookingHref: z.literal("/book"),     // always Business_Config's booking route; see Error Handling
  authenticity: z.enum(["demonstration", "confirmed"]),
  published: z.boolean(),
});
export type Service = z.infer<typeof ServiceSchema>;
```

`ServiceCategory`'s enum order is the fixed display order (Requirement 3.1); the Data_Access_Layer sorts by `Object.values(ServiceCategory.enum)` index, not by source array order, so the ordering is enforced by code rather than by convention of how records are listed in the source file.

### LookbookItem (Requirement 2, 4, 5)

```ts
// lib/validation/lookbook-item.ts
import { LOOKBOOK_CATEGORIES } from "@/lib/content/lookbook-categories";
export const LookbookCategory = z.enum(LOOKBOOK_CATEGORIES);
// LOOKBOOK_CATEGORIES = ["french","chrome","aura","minimal","bridal","bold","3d-art","custom","seasonal"] as const

export const LookbookItemSchema = z.object({
  id: NonBlankString,
  image: RecordImageSchema,      // Gallery_Thumbnail source (also used by the Lightbox's separate Enlarged_Image render)
  alt: NonBlankString,
  category: LookbookCategory,
  caption: z.string().trim().optional(),
  authenticity: z.enum(["demonstration", "confirmed"]),
  published: z.boolean(),
});
export type LookbookItem = z.infer<typeof LookbookItemSchema>;
```

The nine `LookbookCategory` values are fixed regardless of which categories have published items — the filter UI iterates `LOOKBOOK_CATEGORIES`, not the distinct categories found in fetched items, which guarantees Requirement 4.3.

### Testimonial (Requirement 2.11–2.12, 6)

This is the schema with cross-field validation, implemented with `superRefine` on top of a discriminated union:

```ts
// lib/validation/testimonial.ts
const DEMONSTRATION_ATTRIBUTION = "Demonstration Client" as const;

const PermissionCoverage = z.object({
  /** Reference id to the business's off-system Permission_Record. Not a FK into any table in this spec. */
  permissionRecordId: NonBlankString,
  coversText: z.boolean(),
  coversPhotograph: z.boolean(),
});

const TestimonialBase = z.object({
  id: NonBlankString,
  quote: NonBlankString,
  attribution: NonBlankString,
  clientPhoto: RecordImageSchema.optional(),
  featured: z.boolean(),
  published: z.boolean(),
});

export const TestimonialSchema = z.discriminatedUnion("authenticity", [
  TestimonialBase.extend({
    authenticity: z.literal("demonstration"),
    permission: PermissionCoverage.optional(), // demonstration testimonials carry no real permission record
  }),
  TestimonialBase.extend({
    authenticity: z.literal("genuine"),
    permission: PermissionCoverage, // required for every genuine record
  }),
]).superRefine((record, ctx) => {
  if (record.authenticity === "demonstration") {
    if (record.attribution !== DEMONSTRATION_ATTRIBUTION) {
      ctx.addIssue({
        code: "custom",
        path: ["attribution"],
        message: `Testimonial ${record.id}: demonstration attribution must equal "${DEMONSTRATION_ATTRIBUTION}".`,
      });
    }
    if (record.clientPhoto) {
      ctx.addIssue({
        code: "custom",
        path: ["clientPhoto"],
        message: `Testimonial ${record.id}: demonstration testimonials must not carry a client photograph.`,
      });
    }
    return;
  }

  // authenticity === "genuine"
  if (!record.permission.coversText) {
    ctx.addIssue({
      code: "custom",
      path: ["permission", "coversText"],
      message: `Testimonial ${record.id}: genuine testimonials require text Permission_Coverage.`,
    });
  }
  if (record.clientPhoto && !record.permission.coversPhotograph) {
    ctx.addIssue({
      code: "custom",
      path: ["permission", "coversPhotograph"],
      message: `Testimonial ${record.id}: a genuine testimonial with a client photograph requires photograph Permission_Coverage.`,
    });
  }
});
export type Testimonial = z.infer<typeof TestimonialSchema>;
```

Why `superRefine` on a discriminated union rather than two fully separate schemas: the discriminated union gives narrow, type-safe branches (`permission` is required only on the `genuine` branch), while `superRefine` expresses the two conditional rules that cut across both branches' fields. This directly implements Requirement 2.11/2.12's combinations:

| Case | `authenticity` | `clientPhoto` | `permission.coversText` | `permission.coversPhotograph` | Result |
| --- | --- | --- | --- | --- | --- |
| demo, correct attribution, no photo | demonstration | absent | — | — | accepted |
| demo, wrong attribution | demonstration | absent | — | — | **rejected** |
| demo, with a photo | demonstration | present | — | — | **rejected** |
| genuine, no photo, text coverage | genuine | absent | true | — | accepted |
| genuine, no photo, no text coverage | genuine | absent | false | — | **rejected** |
| genuine, photo, text+photo coverage | genuine | present | true | true | accepted |
| genuine, photo, text-only coverage | genuine | present | true | false | **rejected** |
| genuine, photo, photo-only coverage | genuine | present | false | true | **rejected** (text still required) |
| genuine, no permission object at all | genuine | — | — | — | **rejected** by Zod shape (permission is required on this branch) |

"No genuine testimonial exists in the Content_Source today" (Requirement 6.9/6.11) is **not** a runtime check in `getTestimonials()`. A runtime throw would make the Data_Access_Layer reject a legitimately permitted genuine record added later and would break the Supabase swap. It is enforced by the Requirement 13.8 test over the real Content_Source (`tests/love-notes-content-source.test.ts`), which fails loudly in CI if a `genuine` record appears.

### ArtistProfile (Requirement 2.13–2.14, 7)

```ts
// lib/validation/artist-profile.ts
/** Optional field that must be either absent or a non-blank string — never "" or whitespace. */
const PlaceholderField = NonBlankString.optional();

export const ArtistProfileSchema = z.object({
  name: PlaceholderField,
  biography: PlaceholderField,
  qualifications: z.array(NonBlankString).min(1).optional(),  // [] is rejected: omit the field instead
  awards: z.array(NonBlankString).min(1).optional(),          // [] is rejected: omit the field instead
  yearsOfExperience: z.number().int().positive().optional(),
  philosophy: PlaceholderField,
  studioExperience: PlaceholderField,
  photo: RecordImageSchema.optional(),
});
export type ArtistProfile = z.infer<typeof ArtistProfileSchema>;
```

There is exactly one `ArtistProfile` record, so `getArtistProfile(): Promise<ArtistProfile>` returns the parsed singleton. An all-fields-absent record is valid (Requirement 13.9); `PlaceholderField` rejects `""` and `"   "` but accepts `undefined`. **Empty arrays are not supplied information.** `qualifications` and `awards` use `.min(1)`, so an empty array `[]` is rejected by the schema in the same way as a blank string, and the Data_Access_Layer raises its validation error (Requirement 2.5). Content authors represent "not yet supplied" by omitting the field. The page therefore never receives an empty list: each of the seven fields is either a real value or absent, and an absent field renders the shared `AwaitingConfirmation` presentation, never an empty list or blank heading (Requirements 2.14, 7.3, 7.11).

### ContactFormSchema (Requirement 8.11)

```ts
// lib/validation/contact-form.ts
export const ContactFormSchema = z.object({
  name: z.string().trim()
    .min(1, "Enter your name.")
    .max(100, "Name must be 100 characters or fewer."),
  email: z.string().trim()
    .pipe(z.email("Enter a valid email address.")),
  message: z.string().trim()
    .min(10, "Message must be at least 10 characters.")
    .max(2000, "Message must be 2,000 characters or fewer."),
});
```

**One validation rule, stated once (used by the schema, Property 25, error messages, tests and UI copy):**

- **Trim first, then apply bounds.** `trim()` is JavaScript `String.prototype.trim` (removes leading and trailing Unicode whitespace; internal whitespace is untouched). The bounds then apply to the trimmed value: name 1–100, message 10–2,000. A whitespace-only name or message is therefore invalid, and `"  a  "` counts as length 1.
- **Email** is trimmed, then must be a syntactically valid email according to Zod's email validator (no extra rules; no length bound beyond what the validator imposes). Empty or whitespace-only email fails with the same message.
- **Length unit** is JavaScript string length (UTF-16 code units), which is what Zod's `min`/`max` measure. The limits stay exactly as in Requirement 8.11; an emoji counts as two units. The messages say "characters" and the hint text says leading and trailing spaces are ignored.
- **No `maxLength` HTML attribute** on the inputs. `maxLength` counts the untrimmed value and silently truncates typed or pasted text, which would hide the real error and conflict with the trim-then-count rule. Over-length input is allowed to be typed and reported by the inline error instead. Each field has visible helper text (for example "10 to 2,000 characters; spaces at the start and end are ignored").
- **Trimmed values are never written back** into the inputs; the visitor's text is left as typed.
- Zod 4 runs checks in the order they are added and treats `trim()` as an overwrite step, so `.trim().min()` measures the trimmed value. This ordering, and the `z.string().trim().pipe(z.email(...))` form, **must be confirmed by tests at install time** (a 100-character name padded with spaces passes; a whitespace-only name fails; a padded valid email passes), because Zod is not yet a direct dependency.

### Round-trip property support (Requirement 2.9)

Every content schema above (`ServiceSchema`, `LookbookItemSchema`, `TestimonialSchema`, `ArtistProfileSchema`) accepts only JSON-safe values: strings, finite numbers, booleans, plain objects and arrays. The image schemas in `lib/validation/shared.ts` (`ContentImageSchema` and its content-only branch `RecordImageSchema`) are likewise JSON-safe.

Some of these schemas normalise strings during parsing. `NonBlankString` is `z.string().trim().min(1)`, and the optional `LookbookItem.caption` is `z.string().trim().optional()`, so the first parse can return trimmed strings that differ from the original input. Property 1 does not compare the parsed result with the original input. It compares the first parsed result with the result of serialising that parsed result to JSON and parsing it again with the same schema. The second parse applies the same `trim()` to strings that are already trimmed, and trimming is idempotent, so the second parse produces a value deeply equal to the first.

`ContactFormSchema` is outside Property 1 because it is not a content schema: it validates browser-only Contact page input (Requirement 8.11) and is not part of the Content_Source or the Data_Access_Layer.

### Content_Source file shape (one example)

The Service, LookbookItem and Testimonial sources each export a list of records, in the shape shown below. The ArtistProfile source exports one singleton record (`ARTIST_PROFILE_RECORD: ArtistProfile`), not a list. All four are validated by their corresponding schemas in the Data_Access_Layer.

```ts
// lib/content/sources/services.ts
import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";
import { heroMainImage } from "@/lib/content/homepage-images";
import { ServiceSchema, type Service } from "@/lib/validation/service";

// getRoute() types `path` as string; the schema's own bookingHref field validates it and narrows it to the literal.
const bookingHrefResult = ServiceSchema.shape.bookingHref.safeParse(
  getRoute(businessConfig.facts.bookingRoute).path,
);
if (!bookingHrefResult.success) {
  throw new Error("Service Content_Source: the configured booking route does not satisfy the Service booking-route schema.");
}
const BOOKING_HREF = bookingHrefResult.data; // literal type, no assertion

/**
 * TEMPORARY CONTENT: no price or duration below is a confirmed business fact
 * unless explicitly noted. See docs/ASSUMPTIONS.md.
 */
export const SERVICE_RECORDS: readonly Service[] = [
  {
    id: "classic-extensions",
    title: "Classic Nail Extensions",
    description: "…",
    image: heroMainImage, // registered concept artwork: /images/hero/concept-hero-main.svg, alt text from the registry
    category: "nail-extensions",
    // priceCents and durationMinutes intentionally omitted: not yet confirmed
    bookingHref: BOOKING_HREF,
    authenticity: "demonstration",
    published: true,
  },
  // …
];
```

`bookingHref` takes its value from `getRoute(businessConfig.facts.bookingRoute).path`, which satisfies Requirement 2.8 for this field; `ServiceSchema.bookingHref` is `z.literal("/book")` so a hand-authored typo fails validation immediately. Because `getRoute()` types `path` as `string`, the source validates the value with `ServiceSchema.shape.bookingHref.safeParse()` and throws if it fails; a successful parse narrows the type to the literal without a type assertion. The route argument comes from Business_Config rather than a `"/book"` literal, so the existing homepage guard (no Business_Config value re-typed as a string literal under `lib/content/`) keeps passing.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

PBT applies to the Data_Access_Layer, the four content Zod schemas, the contact validation schema, the two pure formatters, the Lookbook filtering and Lightbox navigation logic, and several rendering functions: pure or in-memory logic with large input spaces. The five page shells, the Application_Shell reuse, fixed metadata and copy are covered by example-based and structural tests. Properties that mention focus, `inert`, `aria-*` or scroll lock are verified in jsdom at the level of DOM attributes and programmatic `focus()` calls only; real browser Tab order, `inert` blocking, layout and screen-reader output are verified in Manual Browser QA, not by these properties.

After property reflection: schema-acceptance properties for Service/LookbookItem/ArtistProfile are one parametrised property per schema; the Lookbook "All" selection is folded into the category-filter property; the image-loading checks are folded together; the 6.2/6.5 and 6.6/6.7 testimonial checks are folded together; 9.1/9.3 are folded into one property applied to all four content types' images; 10.7 is folded into 8.12. Property 34 was added for the explicit Enter-key and IME rule of Requirement 8.22.

### Property 1: Schema round-trip

*For any* record that is accepted by one of `ServiceSchema`, `LookbookItemSchema`, `TestimonialSchema` or `ArtistProfileSchema`, parsing it, serialising the parsed result to JSON, and parsing that JSON string again with the same schema SHALL produce a value deeply equal to the first parsed result.

**Validates: Requirements 2.9**

### Property 2: Schema acceptance matches the reference predicate (Service, LookbookItem, ArtistProfile)

*For any* generated candidate record for a given content type, varying each field's presence, type and value (including non-integer or negative `priceCents`/`durationMinutes`, unknown enum values, and — for `ArtistProfile` — empty or whitespace-only strings in any optional field and empty arrays for `qualifications` and `awards`), `Schema.safeParse(record).success` SHALL equal the result of an independent reference predicate that checks the same structural rules directly (required fields present and non-blank, numeric fields integer and within sign constraints, enum fields in their fixed value set).

**Validates: Requirements 2.1, 2.14, 3.9**

### Property 3: Testimonial schema acceptance matches the Permission_Coverage matrix

*For any* generated Testimonial candidate varying `authenticity` (`demonstration` | `genuine`), `attribution`, presence of `clientPhoto`, and presence/values of `permission.coversText` / `permission.coversPhotograph` (including `permission` entirely absent), `TestimonialSchema.safeParse(record).success` SHALL equal the outcome of the fixed decision table in the Data Models section.

**Validates: Requirements 2.11, 2.12, 6.8**

### Property 4: Data_Access_Layer validates every record, then returns only the published ones

*For any* generated array of candidate records for a content type, mixing valid and invalid shapes and `published: true`/`false`, the corresponding `get*()` function SHALL satisfy both of the following. (a) If **any** record in the array is schema-invalid, whether published or unpublished, the function SHALL throw an error whose message contains the content type's name, the first invalid record's id (or `<unknown>` if it has none) and its failing field path, and SHALL return nothing. (b) Otherwise it SHALL return exactly the records with `published === true`, each equal to `Schema.parse()` of the original record, in the documented order.

Property 4 covers `getServices()`, `getLookbookItems()` and `getTestimonials()`. `getArtistProfile()` returns a single record with no `published` field; its validation and error format are covered by example tests (task 7.4), not by this property.

**Validates: Requirements 2.4, 2.5, 2.6**

### Property 5: Service category grouping and ordering is independent of input order

*For any* generated array of valid, published `Service` records whose `category` values are drawn arbitrarily from the five `ServiceCategory` values (including a subset of categories, in arbitrary array order), rendering the Services page content SHALL produce category sections in exactly the fixed order Nail Extensions, Signature Sets, Custom Nail Art, Maintenance and Refills, Removal and Repairs, SHALL include exactly the categories present in the input (omitting any category with zero matching records), and each section SHALL list only the Services whose `category` matches it.

**Validates: Requirements 3.1, 3.11**

### Property 6: Service rendering includes all required fields and the correct demonstration label

*For any* generated valid `Service` record, rendering its `ServiceCard` SHALL include its title, description, an image element referencing its `image.src`, its category, a booking link whose `href` equals the Business_Config booking route, and SHALL include a visible demonstration label if and only if `authenticity === "demonstration"`.

**Validates: Requirements 3.2, 3.7, 3.10**

### Property 7: Price selection and formatting

*For any* non-negative integer `priceCents`, the price formatter's output SHALL equal the `Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" })` formatting of `priceCents / 100`; *for any* `Service` record where `priceCents` is absent, the selected display value SHALL equal the fixed `Price_Enquiry_Message` string, which SHALL contain the word "contact" and a link to `/contact`.

**Validates: Requirements 3.3, 3.4, 3.8**

### Property 8: Duration selection and formatting

*For any* positive integer `durationMinutes`, the duration formatter's output SHALL decompose it into whole hours `h` and remainder minutes `m` such that `durationMinutes === h * 60 + m` and the rendered string correctly reflects `h` and `m` (omitting the hours part when `h === 0`); *for any* `Service` record where `durationMinutes` is absent, the selected display value SHALL equal the fixed Awaiting_Confirmation_State wording.

**Validates: Requirements 3.5, 3.6**

### Property 9: Content image rendering is complete for every valid image

*For any* generated valid image value conforming to the shared `RecordImageSchema` (the content-only branch of `ContentImageSchema`, with a non-blank `alt`; varying `src`, `width`, `height`, `alt`) appearing in a `Service`, `LookbookItem`, `Testimonial.clientPhoto` or `ArtistProfile.photo` field, the component that renders it SHALL use `next/image`, SHALL set a non-empty `alt` attribute, SHALL pass a `sizes` prop to `next/image` for every source (SVG and raster), and SHALL set either explicit `width`/`height` or wrap the image in `AspectFrame`. The `sizes` check is made at two levels. **Prop level:** for every generated `src`, including `.svg`, the `sizes` prop passed to `next/image` is the required non-empty value (observed with a stub of `next/image` that records its props). **Rendered level:** for raster sources, which Next.js optimises, the rendered `<img>` carries that `sizes` value and a non-empty `srcset`. For `.svg` sources, which Next.js 16 serves unoptimised (`node_modules/next/dist/shared/lib/get-img-props.js`), the rendered `<img>` has no `sizes` or `srcset` attribute; the property asserts that omission instead of requiring the attributes, and still asserts `alt`, `width` and `height` on the rendered `<img>`.

**Validates: Requirements 3.13, 4.10, 9.1, 9.3**

### Property 10: Lookbook filter always offers all nine categories plus All

*For any* generated array of published `LookbookItem` records whose `category` values cover an arbitrary, possibly empty, subset of the nine categories, the hydrated `LookbookGallery` SHALL render an enabled filter control set equal to "All" plus the nine `LOOKBOOK_CATEGORIES` (each labelled from `LOOKBOOK_CATEGORY_LABELS`), regardless of which categories are present in the input.

**Validates: Requirements 4.3**

### Property 11: Lookbook filtering is an exact, order-preserving category predicate, and the announced count matches it

*For any* generated array of published `LookbookItem` records with arbitrary `category` values and *for any* selected filter value (one of the nine categories, or "All"), the items rendered in the list SHALL be exactly the `item`s with `selected === "all" || item.category === selected`, in their original relative order and keyed by their original ids; the live region text SHALL state the count `n` of rendered items and the total; and when `n === 0` for a selected category the live region SHALL contain the empty-category message naming that category and a "Show all looks" control SHALL be present.

**Validates: Requirements 4.4, 4.5, 4.7, 4.8**

### Property 12: Gallery_Thumbnail loading attributes are fixed by item identity

*For any* generated array of published `LookbookItem` records (length ≥ 1) and *for any* selected filter value, every rendered Gallery_Thumbnail SHALL have `loading="eager"` if and only if its id equals the id of the **first item of the unfiltered array**, and `loading="lazy"` otherwise; no thumbnail SHALL receive `preload`, `priority`, or `fetchPriority`; and no thumbnail SHALL be given both `eager` and `lazy`. Consequently the `loading` value of any given item is identical before and after any filter change.

**Validates: Requirements 4.9, 4.11, 9.4, 9.11, 9.12**

### Property 13: Lookbook server-rendered HTML is the complete, inert-free gallery

*For any* generated array of published `LookbookItem` records, `renderToString` of `LookbookGallery` with that array (the server and pre-hydration render, `hydrated === false`) SHALL contain exactly one list item per record, identified by `data-item-id`, in input order; SHALL contain no thumbnail trigger button; SHALL contain no enabled filter control and no filter control exposed to assistive technology (the filter wrapper is `aria-hidden` and `inert`, its buttons `disabled`); and SHALL contain no Lightbox. Items with `published === false` never reach the component because the Data_Access_Layer excludes them (Property 4).

**Validates: Requirements 4.15, 4.16**

### Property 14: Lightbox shows the activated item and announces its position

*For any* generated filtered item list and *for any* index into it, activating that item's trigger SHALL open the Lightbox showing that same item's image, caption and category, and the Lightbox SHALL announce the position in the exact form `"${index + 1} of ${list.length}"`.

**Validates: Requirements 5.1, 5.9**

### Property 15: Lightbox navigation wraps correctly in both directions

*For any* generated filtered item list of length *n* ≥ 2 and *for any* starting index *i* in `[0, n)`, repeatedly activating "next" (control or Right arrow) SHALL visit indices `(i+1) % n, (i+2) % n, …` in order, and repeatedly activating "previous" (control or Left arrow) SHALL visit `(i-1+n) % n, (i-2+n) % n, …` in order, including the boundary cases `i === 0` and `i === n-1`.

**Validates: Requirements 5.8**

### Property 16: Lightbox mounts only the current item's Enlarged_Image

*For any* generated filtered item list of length *n* and *for any* current index *i*, while the Lightbox is open the set of mounted Enlarged_Images SHALL be exactly `{ i }` (neighbour preloading is deliberately not implemented, although Requirement 5.11 would allow it); while the Lightbox is closed, no Enlarged_Image SHALL be mounted.

**Validates: Requirements 5.11, 5.12**

### Property 17: Lightbox close returns focus to the opening thumbnail

*For any* generated filtered item list, *for any* opening item, and *for any* close path in {Escape, close button, backdrop click, programmatic unmount while the opener is still mounted}, after closing, `document.activeElement` SHALL be the exact trigger button of the item that opened the Lightbox (even if navigation changed the displayed item in between). If that trigger is no longer connected to the document, focus SHALL NOT be moved to any other thumbnail.

**Validates: Requirements 5.4, 5.5, 5.6**

### Property 18: Love Notes stable partition — featured first

*For any* generated array of published `Testimonial` records with an arbitrary mix of `featured: true`/`false` in arbitrary order, the rendered order SHALL place every `featured === true` record before every `featured === false` record, preserving each group's relative input order (a stable partition).

**Validates: Requirements 6.1**

### Property 19: Testimonial rendering is complete and authenticity-correct

*For any* generated valid `Testimonial` record, rendering its `TestimonialQuote` SHALL include its quote text inside a `blockquote` element and its attribution inside an attribution element; SHALL include a photo element with alt text containing the attribution name if and only if `clientPhoto` is present (reachable only when `authenticity === "genuine"`); SHALL include a visible "Demonstration" label if and only if `authenticity === "demonstration"`; and SHALL include "authentic customer review" wording only if `authenticity === "genuine"`.

**Validates: Requirements 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.10**

### Property 20: Love Notes never renders a rating

*For any* generated array of published `Testimonial` records of any size and composition, the rendered Love Notes page output SHALL contain no star-rating glyph, no numeric rating, and no aggregate review-count string.

**Validates: Requirements 6.12**

### Property 21: All-demonstration notice tracks the authenticity mix

*For any* generated non-empty array of published `Testimonial` records, the "demonstration content" notice SHALL render if and only if every record has `authenticity === "demonstration"`.

**Validates: Requirements 6.13**

### Property 22: Awaiting_Confirmation_State renders for exactly the absent Artist_Profile fields

*For any* generated `ArtistProfile` record where each of the seven optional fields (`name`, `biography`, `qualifications`, `awards`, `yearsOfExperience`, `philosophy`, `studioExperience`) independently is present (a non-blank string, a positive integer, or a non-empty array of non-blank strings) or absent (the field is omitted; empty strings, whitespace-only strings and empty arrays are rejected by the schema and can never reach the page), the About page SHALL render the fixed Awaiting_Confirmation_State for a field if and only if that field is absent, SHALL never render an empty list or an empty heading for `qualifications` or `awards`, and SHALL render the field's actual value if and only if it is present, using identical wording and presentation across all seven fields.

**Validates: Requirements 7.3, 7.11**

### Property 23: Specialties are derived from Service_Categories, not hardcoded

*For any* generated array of published `Service` records covering an arbitrary subset of the five `ServiceCategory` values, the About page's Specialties section SHALL list exactly the distinct category display names present in that array, in the fixed category order, and no others. Business_Config contributes no specialty values (it has no specialties field), so varying Business_Config does not change the list.

**Validates: Requirements 7.5**

### Property 24: Artist photograph presence/absence

*For any* generated `ArtistProfile` record, the About page SHALL render the artist photograph with `next/image` and non-empty alt text if and only if `photo` is present, and SHALL render no artist-portrait image element if `photo` is absent.

**Validates: Requirements 7.7**

### Property 25: Contact_Form validation matches the trim-then-bound rule exactly

*For any* generated `name` string (including whitespace padding and whitespace-only strings, with trimmed length 0–150), *for any* generated `email` (drawn from a generator of valid addresses, optionally padded with whitespace, mixed with a fixed list of known-invalid strings such as `""`, `"a"`, `"a@"`, `"@b.com"`, `"a b@c.com"` and whitespace-only strings), and *for any* generated `message` string (trimmed length 0–2,100, with whitespace padding), `ContactFormSchema.safeParse({ name, email, message }).success` SHALL equal the conjunction of `1 <= name.trim().length <= 100`, "email is in the valid generator set after trimming", and `10 <= message.trim().length <= 2000`. The reference predicate uses `String.prototype.trim().length` and does not reimplement the email grammar.

**Validates: Requirements 8.11**

### Property 26: First-invalid-field focus and ARIA association match the invalid-field combination

*For any* generated combination of which of the three fields (name, email, message) fail validation (one of the seven non-empty subsets), invoking the shared validation action of the hydrated Contact_Form (by clicking the `type="button"` "Check message" button, or by pressing a non-composing Enter in the Name or Email input) SHALL set `aria-invalid="true"` and an `aria-describedby` that references a rendered inline error exactly on the fields in that subset, SHALL leave the other fields without `aria-invalid="true"`, and SHALL call `focus()` on whichever invalid field appears first in the fixed order Name, Email, Message (observed as `document.activeElement` in jsdom).

**Validates: Requirements 8.12, 10.7**

### Property 27: Contact_Form never performs network, storage, console, navigation or telemetry side effects

*For any* generated combination of valid and invalid `name`/`email`/`message` values and *for any* trigger in {"Check message" click, Enter in Name, Enter in Email, Enter in Message, Clear}, the interaction SHALL make zero calls to `fetch`, `XMLHttpRequest`, `navigator.sendBeacon`, `console.log`/`warn`/`error`/`info`, `localStorage.setItem`, `sessionStorage.setItem`, or any write to `document.cookie`; SHALL leave `window.location.href` unchanged; SHALL cause no `submit` event to reach a `document`-level listener installed before the interaction; and SHALL leave the rendered Contact markup with no `<form>` element, no `type="submit"` control and no hidden control, as observed by spies and DOM queries installed before the interaction.

Scope of this property: it asserts what the design can observe in jsdom (zero calls through the spied JavaScript APIs, no `submit` event, unchanged `location`, no storage or console writes, no form or hidden control in the DOM). It does **not** assert that a real browser made no network request or navigation, because jsdom does not model real networking, form navigation or CSP. That is covered by the construction argument in "Network and persistence boundary" and checked by Manual Browser QA 7.

**Validates: Requirements 8.16, 8.17, 8.18, 12.3, 12.7**

### Property 28: Concept-artwork alt prefix and caption

*For any* generated image record flagged as concept or demonstration artwork, with arbitrarily varying descriptive alt-text content after the prefix, the rendered alt attribute SHALL begin with the literal string `"Concept artwork:"` and the component SHALL render an adjacent visible caption stating the image is concept artwork.

**Validates: Requirements 9.5, 9.6**

### Property 29: Accessible names are present for data-driven interactive elements

*For any* generated valid content record that produces an interactive element whose accessible name is derived from that record (a Service booking link, a Lookbook thumbnail trigger, a Testimonial-area link), the rendered accessible name SHALL be non-empty and SHALL include the record's human-readable identifying text (the Service title, or the Lookbook alt text, as applicable).

**Validates: Requirements 10.4**

### Property 30: Content-image alt text follows the `ContentImage`/`DecorativeImage` kind discriminant

*For any* generated image value typed as `kind: "content"` with arbitrary non-empty `alt`, or `kind: "decorative"`, the rendered `alt` attribute SHALL equal the given `alt` string in the content case and SHALL equal the empty string `""` in the decorative case.

**Validates: Requirements 10.5**

### Property 31: Lightbox cleanup is complete on every close path

*For any* generated filtered item list, *for any* opening item, and *for any* close path in {Escape, close button, backdrop click, unmount of the whole gallery (route navigation), a filter selection made through the gallery's own handler}, after the close completes: `document.body.style.overflow` SHALL equal its value before the Lightbox opened; no element in the document SHALL still carry an `inert` attribute that the Lightbox added (and any element that was already `inert` before opening SHALL still be `inert`); the dialog and its portal root SHALL be absent from the document; and no document-level `keydown` listener added by the Lightbox SHALL remain (observed through spies on `addEventListener`/`removeEventListener`).

**Validates: Requirements 5.4, 5.5, 5.7**

### Property 32: Lookbook DOM order and trigger names are logical and unique

*For any* generated array of published `LookbookItem` records, including arrays with duplicate `alt` values, *for any* selected filter value, the rendered list items SHALL appear in the same relative order as the Data_Access_Layer array (the DOM order is the logical order), and the accessible names of the thumbnail triggers SHALL be pairwise distinct and each SHALL contain the item's alt text.

**Validates: Requirements 4.4, 4.6, 10.2, 10.4**

### Property 33: Valid check shows only the demonstration notice

*For any* generated `name`, `email` and `message` that `ContactFormSchema` accepts (including padded values), invoking the shared validation action (button click or non-composing Enter in Name or Email) SHALL render a `role="status"` notice that states the Contact_Form is a demonstration and that no message has been sent, received or stored, SHALL contain working WhatsApp (`https://wa.me/16473347600`) and email (`mailto:prabhvirdi3011@gmail.com`) links, SHALL contain none of the words "submitted", "success", "confirmation", SHALL contain "sent", "received" and "stored" only inside that fixed negated sentence, and SHALL render no inline error and no `aria-invalid="true"` field.

**Validates: Requirements 8.13, 8.14, 12.8**

### Property 34: Enter in Name or Email invokes validation if and only if it is a non-composing Enter, with or without modifiers

*For any* generated keydown event on the Name input or the Email input, varying `key` (Enter and other keys), `nativeEvent.isComposing` (true or false), `keyCode` (13, 229 and other values), the modifier flags `shiftKey`, `ctrlKey`, `altKey` and `metaKey` (each true or false, independently) and the current field values (valid and invalid), the shared validation action SHALL be invoked **if and only if** `key === "Enter"`, `isComposing === false` and `keyCode !== 229`, regardless of the modifier flags (observed as the appearance of validation output: inline errors for invalid input, or the demonstration notice for valid input); and `event.defaultPrevented` SHALL be `true` exactly in the invoking case. *For any* Enter keydown on the Message textarea, with any `isComposing`, `keyCode` or modifier flags, validation SHALL NOT be invoked and `defaultPrevented` SHALL be `false` (the browser inserts the newline).

**Validates: Requirements 8.22**

The "no `<form>` in server HTML or after hydration, no submit control" behaviour has no varying input, so it is deliberately **not** a property. It is covered by example-based SSR and hydration tests (`tests/contact-form-ssr.test.tsx` in Testing Strategy). The earlier native-submit-guard test is removed (see Testing Strategy), because no submit guard exists in this architecture.

All property tests remain blocked by dependency decision **G2** (`fast-check` pending user approval). If the user declines G2, work stops and the user is asked how to proceed. Property tests are **not** silently replaced by fixed-example tests, and no alternative test strategy is adopted unless the user explicitly approves it.

---

## Error Handling

| Failure | Handling | Requirements |
| --- | --- | --- |
| **Any** `Content_Source` record, published or unpublished, fails `Content_Schema.parse()` | The Data_Access_Layer validates every record before filtering and throws `new Error(\`${contentTypeName} validation failed for record "${record.id ?? "<unknown>"}": ${firstIssue.path.join(".")} — ${firstIssue.message}\`)` before returning anything. A malformed unpublished record therefore fails the build/tests now, instead of silently becoming public when published later. For ArtistProfile, which has no `id`, the record id in the message is always `<unknown>`. Because the Content_Source is in-code and committed, this is a build/dev-time failure (caught by the unit tests in Requirement 13.1/13.8/13.9), not a runtime failure a visitor sees. | 2.4, 2.5, 2.6 |
| `getRoute(path)` called with a path not in `businessConfig.routes` | Already throws (existing `lib/config/page-metadata.ts` behaviour, reused verbatim) — fails the build for any page that mistypes a route. | 11.3 |
| A referenced image path does not exist under `public/images/` | Caught at test time by an `existsSync` check mirroring `tests/homepage-assets.test.ts` (Requirement 9.2), not handled at runtime. | 9.2 |
| An image fails to load in the visitor's browser | Handled by the browser/`next/image` natively: every image keeps its explicit `width`/`height` or `AspectFrame` wrapper, so the layout box is reserved, and the `alt` text remains in the DOM. No custom `onError` handler is added. | 9.8 |
| Contact_Form field invalid when the validation action runs (button click or non-composing Enter in Name or Email) | `runValidation` calls `ContactFormSchema.safeParse()`; per-field errors are stored in state, `aria-invalid` and `aria-describedby` are set on the failing fields, and focus moves to the first invalid field. Native constraint validation never runs (no `<form>`, no `required`, no `reportValidity()` call), so no browser bubble pre-empts Zod. No exception escapes to an error boundary. | 8.12 |
| Contact_Form with JavaScript disabled or before hydration | The server HTML and the hydration render contain no `<form>`, no input, no textarea and no button of any type. They contain a static explanation, working WhatsApp and email links and the privacy link, so no control is presented as operable and no values can be entered. | 8.25 |
| Enter pressed during IME composition in Name or Email | Ignored by the handler (`isComposing` or `keyCode === 229`): validation is not invoked and the event is not default-prevented, so the composition is not disturbed. | 8.22 |
| Enter pressed in the Message textarea | No handler; the browser inserts a newline. Validation is not invoked. | 8.22 |
| CSP header absent or altered on `/contact` (misconfiguration, a changed `source`, a future `trailingSlash: true`, a CDN that strips it) | Not a runtime error the visitor sees and not a loss of safety: the Contact_Form has no `<form>`, so nothing depends on the header. Only the defence-in-depth layer is gone. Detected by the config-shape test (header entry present with exactly `form-action 'none'`, scoped to `/contact`) and by the Manual QA 7 `curl -I` check on a built or deployed response | 8.16, 12.7 (defence in depth) |
| A legitimate form submission is blocked by the CSP (a later spec adds a real contact submission on `/contact`) | Expected consequence of `form-action 'none'`: the browser refuses it and logs a CSP violation. Handled by changing or removing the header deliberately in that later spec, with user approval, not by weakening it here | 8.16, 12.7 |
| Lookbook with JavaScript disabled or before hydration | The complete gallery is rendered; filter controls are invisible, disabled, `inert` and hidden from assistive technology; no thumbnail triggers exist. | 4.15, 4.16 |
| Lookbook category selected has no published items | Not an error: the visible message, live-region announcement and "Show all looks" control are rendered. | 4.8 |
| An unrecoverable render error on any of the five pages | Handled by the existing `app/(public)/error.tsx` Client Component boundary (unchanged); this spec adds no new error boundary. | 11.6 |
| A `Testimonial` with `authenticity: "genuine"` lacks the required Permission_Coverage | Rejected by `TestimonialSchema`'s `superRefine` at validation time (first row mechanism). The "no genuine testimonial exists today" rule is a test over the real Content_Source (Requirement 13.8), not a runtime throw. | 2.12, 6.9, 6.11, 12.5 |
| Lightbox opener thumbnail no longer connected when the Lightbox closes (route change, or the item left the visible list) | Focus is not moved to any other element; scroll lock and `inert` are still released by the effect cleanup. The Lightbox only renders while the opener is in `visibleItems`; if it is not, the Lightbox unmounts and its cleanup runs. | 5.6, 5.7 |

---

## Image Loading Decision Table (Requirement 9.10–9.14)

Per the installed Next.js 16.4.6 `next/image` docs (`node_modules/next/dist/docs/01-app/03-api-reference/02-components/image.md`, "`preload`"): `preload` inserts a `<link>` in the document head and is the replacement for the deprecated `priority` prop; "in most cases you should use `loading="eager"` or `fetchPriority="high"` instead of `preload`". The installed runtime (`node_modules/next/dist/shared/lib/get-img-props.js`, around lines 306–313) throws at render time if `preload`+`loading="lazy"`, `preload`+`priority`, or `priority`+`loading="lazy"` are combined on the same `<Image>`, so illegal combinations fail loudly in dev/build. SVG sources are auto-`unoptimized` (any `src` ending `.svg`, unless `dangerouslyAllowSVG` is set, which this project does not set). The implementation phase re-reads these installed docs before writing image props.

| Page | Hero_Image? | Strategy | Non-hero initial-viewport images | Rationale |
| --- | --- | --- | --- | --- |
| `/services` | No single LCP image: the page opens with `PageHeader` text, then category sections each with its own `ServiceCard` image; which card is first depends on Content_Source order, not a fixed hero | No `preload`. The first `ServiceCard` image (a fixed structural position, index 0 of the rendered cards) uses `loading="eager"`; every other card image uses `loading="lazy"`. | First `ServiceCard` image: `loading="eager"` | A repeating catalogue grid has no single LCP candidate, so `eager` (not `preload`) is used for exactly the first card; Requirement 9.11 is respected. |
| `/lookbook` | No Hero_Image (Requirement 4.11) | No `preload` and no `fetchPriority` on any thumbnail. **Rule: exactly one thumbnail, the item at index 0 of the unfiltered published list (`item.id === items[0].id`), uses `loading="eager"`; every other thumbnail uses `loading="lazy"`.** The Lightbox's Enlarged_Image is a separate render (see Lightbox section). | Only index 0 is eager | The viewport (1, 2 or 3 columns, and which items sit in the "first row") is unknowable at server render, so any "first row" rule would be a guess. A single fixed item is deterministic, the same on server and client, and never changes between filter states. Browsers still fetch lazy images that are in or near the viewport, so visible thumbnails are not starved; they load via the browser's lazy heuristic. |
| `/love-notes` | No Hero_Image (text-first; `clientPhoto` is only possible on `genuine` testimonials and none exist today) | No `preload`. Any `clientPhoto` on the first featured testimonial uses `loading="eager"`; all others `loading="lazy"`. | A featured testimonial's `clientPhoto`, if present | Forward-looking; no image is the LCP candidate today. |
| `/about` | Yes, conditionally: the artist photograph (`ArtistProfile.photo`), when present, in the "Artist introduction" section | `preload` on the artist photograph **only when `photo` is present**; when absent `AwaitingConfirmation` text renders and there is nothing to preload. `preload` is never combined with `loading="lazy"`. | None | Matches the docs' guidance for a single clear above-the-fold LCP image, mirroring the Homepage Hero's use of `preload` on `heroMainImage`. |
| `/contact` | No images | N/A | N/A | Channels are text links; the form has no imagery. |

**Filtering and loading (Lookbook).** The `loading` value is derived from the item's **identity** (`id === items[0].id`), not from its position in the visible list. The first visible item after a filter change therefore stays `lazy` unless it is index 0 of the unfiltered list. This keeps the prop constant per item across filter states (no prop churn, no re-fetch caused by changing `loading`), keeps the rule trivially testable (Property 12), and avoids upgrading images to `eager` after the visitor has already interacted. The cost is that a freshly shown first item may start loading slightly later than an eager one; that is a bounded, accepted trade-off.

No image on any of the five pages uses the deprecated `priority` prop (source-scan example test, Requirement 13.11). `preload` appears in exactly one place in the new code: the About artist photograph. `sizes` is always passed as a prop on every non-icon image, SVG or raster (Property 9). For raster images, which Next.js optimises, rendered DOM checks may assert the `sizes` value and the responsive `srcSet`. For SVG images, which Next.js 16 serves unoptimised, Next.js drops `sizes` and `srcSet` from the rendered `<img>`, so rendered DOM checks must not require them; their absence is expected framework behaviour. SVG images still use `next/image`, receive the `sizes` prop, carry their alt text and keep their intrinsic `width` and `height`. Gallery_Thumbnail and Enlarged_Image are distinct render paths (`LookbookThumbnail` vs. the Lightbox's own `<Image>`), so a thumbnail is never reused as the enlarged image (Requirement 5.12).

---

## Lightbox

**Decision: a custom modal (`role="dialog"` on a plain `<div>`), not the native `<dialog>` element**, built as a Client Component with no new dependency. Native `<dialog>.showModal()` brings its own focus handling and `::backdrop`, but jsdom's `<dialog>` support is partial and does not model focus trapping, so the hand-written focus management this spec needs would still be required and would be harder to test. The Foundation's `MobileNav` (`components/layout/mobile-nav.tsx`) already uses a hand-written `Escape` handler with focus return to its toggle, so this matches existing conventions.

**`role="dialog"` and `aria-modal="true"` only declare semantics.** They do not move focus, trap Tab, make the page inert, lock scroll or restore focus. Each of those behaviours is implemented explicitly below, one by one.

### Structure and portal

The Lightbox renders through `createPortal(…, document.body)` only while open (so never during SSR and never before a visitor activates a trigger; it is unmounted, not hidden, when closed, which also guarantees Enlarged_Images are not loaded before opening, Requirement 5.12). The portal root is a single element:

```
<div data-lightbox-root>                         ← backdrop; click handler closes only when event.target === event.currentTarget
  <div role="dialog" aria-modal="true" aria-label="Enlarged lookbook image">
    <button type="button">Close</button>
    <next/image … the current item's Enlarged_Image, loading="eager" …>
    <p>caption · category</p>
    <p aria-live="polite">3 of 12</p>          ← "n of total" (Requirement 5.9)
    <button type="button">Previous</button> <button type="button">Next</button>   ← rendered only when the list has 2+ items
  </div>
</div>
```

Close, Previous and Next are `min-h-11 min-w-11` (44 × 44 CSS px). Open and item-change animation uses the motion tokens and is removed by the global reduced-motion rule (Requirement 5.13). The Enlarged_Image of the current item only is mounted (Property 16).

### Behaviour, specified exactly

1. **Initial focus.** On open, focus moves to the **Close button**. Justification: the dialog content is a single image with a short caption, the close button is a safe, non-destructive control that is first in DOM order, and screen readers announce the dialog name and then the button. (Focusing the container with `tabindex="-1"` is preferable for dialogs with long text; it is not needed here.)
2. **Tab and Shift+Tab trapping.** The dialog's `keydown` handler collects the focusable controls inside the dialog in DOM order (Close, then Previous and Next when present). On `Tab` with focus on the last, it calls `preventDefault()` and focuses the first; on `Shift+Tab` with focus on the first, it focuses the last. With only one focusable control (a one-item list), Tab and Shift+Tab keep focus on Close. If focus is somehow outside the dialog, Tab moves it to the first control.
3. **Background isolation with `inert`.** `@types/react` 19.3.0 declares `inert?: boolean`, and React 19 renders it as the `inert` attribute, so `inert` is the chosen mechanism and no `aria-hidden` plus focus-guard fallback is needed. The portal puts the dialog outside the app content. On open, the Lightbox walks `document.body.children` and, for each element that is not its own portal root, not already `inert`, not a `script`/`style`/`link`/`noscript` element and not a framework-injected non-content node (for example Next's route announcer; the exact tag names are confirmed during implementation), sets `inert` through `setAttribute("inert", "")` and records the elements it changed. On close, it removes `inert` **only from the recorded elements**. This preserves any element that was already inert for another reason and never touches React-managed props (React does not own the `inert` attribute on those nodes, so reconciliation cannot undo or conflict with it). This makes everything behind the dialog unfocusable, unclickable and hidden from assistive technology while open.
4. **Escape, close button, backdrop.** Escape (handled in the dialog's `keydown`, with `stopPropagation()` so the `MobileNav` document-level Escape handler does not also fire), the Close button, and a click whose `event.target === event.currentTarget` on the backdrop all call `onClose`. A click inside the dialog never closes it. The backdrop is a pointer convenience; the keyboard equivalents are Escape and the Close button.
5. **Arrow keys and controls.** Right/Left arrow and the Next/Previous buttons change the displayed item among `visibleItems`, wrapping at the ends (Property 15). The Lightbox owns `currentIndex` state initialised from the opener's index in `visibleItems`.
6. **Scroll lock.** On open, the Lightbox records `document.body.style.overflow` and sets it to `"hidden"`; on close it restores the recorded value.
7. **Focus restoration.** The gallery keeps `openerId` and a `Map<string, HTMLButtonElement>` of trigger refs. When the Lightbox closes, focus returns to `triggerRefs.get(openerId)` if that element is still connected (`isConnected`). Requirement 5.6 says focus returns to the item that opened it, so focus returns to the opening thumbnail even if the visitor navigated to other items. If the element is not connected, nothing is focused (Property 17). Filters cannot change while the Lightbox is open, because the app content is inert; if `openerId` ever fails to be in `visibleItems` (defensive case), the Lightbox is not rendered, which unmounts it and runs the same cleanup.
8. **Cleanup on every path.** All behaviour that changes the page lives in one `useEffect` whose cleanup runs on every way the Lightbox can disappear: Escape, Close, backdrop (each sets `openerId` to `null`, unmounting it), gallery unmount (route navigation), and a filter selection (the gallery's filter handler also sets `openerId` to `null`). The cleanup, in this order: removes the `keydown` listeners; removes `inert` from the recorded elements; restores `body.style.overflow`; then, last, restores focus to the opener. Focus restoration must follow `inert` removal because an inert element cannot take focus. In React StrictMode development the effect is run, cleaned up and run again; the cleanup being complete and idempotent makes this safe.

### What jsdom can and cannot verify

jsdom (31.0.1) with `@testing-library/react` can verify: the dialog's attributes (`role`, `aria-modal`, accessible name); which element is `document.activeElement` after programmatic `focus()` calls; that the `keydown` handler wraps focus for `Tab`/`Shift+Tab` (the tests dispatch the key event and assert the handler's programmatic focus move); that the `inert` **attribute** is present on body children while open and absent after; that `body.style.overflow` is set and restored; that listeners are removed. jsdom **cannot** verify that `inert` actually blocks focus and clicks, real browser Tab order, the real focus ring, scroll blocking on touch devices, layout, animation timing, or what a screen reader announces. Those are in the Manual Browser QA list.

---

## Contact_Form Architecture (Requirements 8, 10.7, 12.3, 12.7)

### Decision and terminology

On **2026-11-30** the user explicitly chose **Option 2** for the earlier Contact question (historically "A1"): drop the semantic HTML `<form>`. The approved revised requirements.md (Requirement 8 criteria 10, 16, 21 to 25; 12.7; 13.5, 13.6) describes the Contact_Form as an accessible group of controls with `type="button"` "Check message" and "Clear" buttons and one explicit validation action. **`Contact_Form` is only the spec's term for that group.** The Contact interaction contains **no HTML `<form>` element, no submit button, no `submit` event and no native submission or navigation mechanism**, before or after hydration. Because no such mechanism exists, the earlier residual-risk question (what happens if a native submission is not cancelled) does not arise and is resolved by this architectural change, not by accepting a risk.

### Structure

`components/contact/contact-form.tsx` (`"use client"`) renders, inside the Contact page section headed by a visible `h2` (`id="contact-message-heading"`, text "Message form (demonstration)"):

- **Before hydration (server HTML, hydration render, JavaScript off):** one static paragraph: "This demonstration needs JavaScript, and nothing typed into it is ever sent or stored. To reach Nail Up, message us on WhatsApp or write by email." with the shared WhatsApp and email Contact_Channel links. No `input`, `textarea` or `button` is rendered, so no control is presented as operable (Requirement 8.25). The `/privacy` link that Requirement 8.25 also requires is rendered by `contact-page-content.tsx`, not by this component (see below).
- **After hydration (`useHydrated() === true`):** the paragraph is replaced by:

```
<div role="group" aria-labelledby="contact-message-heading">
  Name:    <label htmlFor> + "Required" text marker + <input type="text"  autoComplete="name"  aria-required="true" …> + hint + error
  Email:   <label htmlFor> + "Required" text marker + <input type="email" autoComplete="email" aria-required="true" …> + hint + error
  Message: <label htmlFor> + "Required" text marker + <textarea           autoComplete="off"   aria-required="true" …> + hint + error
  <button type="button">Check message</button>
  <button type="button">Clear</button>
  <div role="status"> demonstration notice, only when outcome === "demo-notice" </div>
</div>
```

**`/privacy` link ownership.** `contact-page-content.tsx` is the single owner of the `/privacy` link: it renders it exactly once, inside the Contact_Form section (the section headed by `contact-message-heading`) immediately after `ContactForm`, as server-rendered markup outside `ContactForm`, so it is present with and without JavaScript, before and after hydration (Requirements 8.20, 8.25). `contact-form.tsx` renders no `/privacy` link in either pass. The WhatsApp and email links deliberately appear both in the surrounding `ContactChannels` block and inside the no-JavaScript fallback paragraph (and the demonstration notice), because the design places the working alternatives next to the form message. There is **no `<form>`, no `type="submit"` control, no `onSubmit`, no `action`, no `method`, no hidden `input`, no honeypot** and no element with `display:none`, `hidden` or `aria-hidden` that contains a control (Requirement 8.19). Only controls that the visitor can see and use exist.

**Required indication (decision).** Each label carries a visible "Required" text marker (not colour-only, Requirement 10.8) and each control carries `aria-required="true"`, which exposes the requirement programmatically. The HTML `required` attribute is **not** used: without a `<form>` it would add nothing, and it makes the element match the `:invalid` pseudo-class in the browser, which could trigger UA validity styling that Zod, not the browser, is meant to control. `type="email"` is kept for the on-screen keyboard and semantics; browsers perform constraint validation (and show validation bubbles) only when a form is submitted or `checkValidity()`/`reportValidity()` is called, and this component does neither, so **native constraint validation never runs and Zod is the only validator**. (The `type="email"` value-sanitisation step, which strips newlines and surrounding whitespace from the value, is harmless here, because the schema trims anyway.)

**Accessible names.** The group is named by `aria-labelledby` pointing at the visible heading. Each field's label is associated with `htmlFor`/`id`. The buttons' accessible names are their visible text, "Check message" and "Clear". Tab order is document order: Name, Email, Message, Check message, Clear.

### State and the one validation action

All entered data lives in `useState` of this component only: `values` (`{ name, email, message }`), `errors` (per-field message or absent) and `outcome` (`"idle" | "demo-notice"`). Field refs (`useRef`) exist only to move focus. There is exactly **one** validation function, `runValidation`, and every trigger calls it:

```tsx
// components/contact/contact-form.tsx — sketch of the contract, not final code
function runValidation() {
  const result = ContactFormSchema.safeParse(values);   // lib/validation/contact-form.ts
  if (!result.success) {
    setErrors(fieldErrorsFrom(result.error));            // per-field message, keyed name | email | message
    setOutcome("idle");
    focusFirstInvalid(result.error);                     // order: Name, Email, Message
    return;
  }
  setErrors({});
  setOutcome("demo-notice");
}
```

- **Invalid.** Each failing field gets its inline error `<p>` (stable id), `aria-invalid="true"` and `aria-describedby` listing its hint id and error id; fields that pass have no `aria-invalid="true"`; `focus()` goes to the first invalid field in the order Name, Email, Message (Requirement 8.12, 10.7).
- **Valid.** Errors clear and the `role="status"` notice appears: "This is a demonstration. No message has been sent, received or stored. To reach Nail Up, use [WhatsApp] or [email]." The links are the shared Contact_Channel components with the attributes of Requirements 8.2 to 8.6 (WhatsApp opens in a new tab with `rel="noopener noreferrer"` and the new-tab label; email is a plain `mailto:` link). The notice never states or implies success, delivery, a reference number or that anything was submitted (Requirement 8.14). The word "sent", "received" and "stored" appear only inside that fixed negated sentence.
- **Edit.** Any change to a field resets `outcome` to `"idle"` so a stale notice never sits beside changed text. Trimmed values are never written back into the inputs.
- **Clear.** `type="button"`; resets values, errors and outcome; focus stays on "Clear" (Requirement 8.23).
- **Unmount.** React state is discarded; nothing outlives the component.

The validation rules are those of `ContactFormSchema` (see Data Models): trim first, then name 1 to 100, email trimmed then syntactically valid, message 10 to 2,000; no `maxLength` attribute on any control.

### Keyboard and IME behaviour (Requirement 8.22)

| Trigger | Behaviour |
| --- | --- |
| Click or keyboard activation of "Check message" | `onClick={runValidation}`. Native `<button type="button">` activation by Enter and Space; there is no custom key handling on either button |
| Any Enter keydown in the single-line **Name** or **Email** input, with or without modifier keys, unless the IME guard applies | `onKeyDown` calls `runValidation`, the **same** function as the button |
| Enter in the **Message** `<textarea>` | No `onKeyDown` handler is attached. The browser inserts a newline. Validation is not invoked and `preventDefault()` is not called |
| Enter pressed to confirm an active IME composition in any field | Ignored: validation is not invoked and the event is not default-prevented, so the composition is not disturbed |
| Any key other than Enter in Name or Email | Ignored; normal typing is unaffected |

The handler shared by Name and Email:

```tsx
function handleSingleLineKeyDown(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "Enter") return;
  if (event.nativeEvent.isComposing || event.keyCode === 229) return;   // IME composition: do nothing
  event.preventDefault();   // defensive only; see below
  runValidation();
}
```

**Distinguishing ordinary Enter from IME composition.** The handler ignores the event when `event.nativeEvent.isComposing` is `true` **or** `event.keyCode === 229`.

- *Verified (MDN, fetched 2026-11-30):* [`KeyboardEvent.isComposing`](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/isComposing) is a boolean that says whether the event fired within a composition session, after `compositionstart` and before `compositionend`. The MDN [`keydown` event page](https://developer.mozilla.org/en-US/docs/Web/API/Element/keydown_event) (section "keydown events with IME") gives the same compatibility check, `event.isComposing || event.keyCode === 229`, notes that 229 is a special `keyCode` for an event processed by an IME, and notes that `compositionstart` can fire after `keydown` for the first character and `compositionend` can fire before `keydown` for the last character, in which cases `isComposing` is `false` even though the event is part of composition while `keyCode` is still 229, so checking `keyCode` as well is advisable although it is deprecated. It also says Firefox fires `keydown`/`keyup` during composition since version 65.
- *Verified in the repository:* installed `@types/react` 19.3.0 declares `nativeEvent: E` on the synthetic event (`index.d.ts` line 2116) and `keyCode: number` on `KeyboardEvent` (line 2231), so the handler type-checks without a cast. `keyCode` is marked deprecated by browsers and typings; its use here is the documented compatibility check, with a justifying comment in code.
- *Assumed, not verified here:* that Safari specifically produces `keydown` with `isComposing === false` and `keyCode === 229` after `compositionend` (this is widely reported but the MDN pages above do not name Safari, so it is a compatibility assumption, not a cited fact); that React 19.3.0 forwards `keyCode` on the synthetic event for `keydown` (to be confirmed by the interaction test); and how any particular IME behaves. Real IME behaviour is checked only in Manual QA 7 and reported as not performed if no IME is available.

**`preventDefault()` on handled Enter.** For a handled Enter in Name or Email the component calls `event.preventDefault()`. This is **defensive only and is not the mechanism that provides safety**: with no `<form>` element there is no implicit submission, so Enter in a text input has no navigation default action to prevent. It is called only on the non-composing path, never during IME composition, so composition is not interfered with. It is never called for the Message textarea or for any other key.

**Modifier keys (decision).** Modifier keys do not change the behaviour. **Any Enter keydown in Name or Email invokes the shared validation action unless the IME guard applies**, whether or not `shiftKey`, `ctrlKey`, `altKey` or `metaKey` is held; the handler does not inspect those properties. This follows Requirement 8.22, which says that pressing Enter in Name or Email, when the key press is not part of an active IME composition, invokes the validation action, and makes no exception for modifiers. In a single-line input those combinations have no standard meaning, so treating them like Enter adds no surprising rule. Enter in the Message textarea, with or without modifiers, still inserts the browser's default newline and never invokes validation, and Enter used to confirm an active IME composition never invokes validation.

**Prohibited.** The component never calls `requestSubmit()` or `submit()`, never dispatches a synthetic `submit` event, and offers no form-submission shortcut.

### Hydration, no-JavaScript and layout shift (Requirement 8.25)

`useHydrated()` gates the controls. With JavaScript unavailable, the visitor sees the static explanation, the working WhatsApp and email links and the `/privacy` link, and **no Contact_Form control**, so nothing inert is presented as usable. During hydration the first client render equals the server HTML (no mismatch). In the post-hydration render the paragraph is replaced by the group; the two have different heights, so a **one-time layout shift** occurs below the Contact channels. A reserved `min-height` is optional: the group's height varies with viewport width and error state, so a fixed value would be a guess; the design accepts the single shift, keeps the section below the channels so the primary links do not move, and checks the observed jump in Manual Browser QA 9 (accept if small; add a `min-height` token if it is visually jarring). The gate is not a safety mechanism; it exists only for the no-JavaScript behaviour.

### Network and persistence boundary (Requirements 8.15 to 8.18, 8.21, 12.3, 12.7, 12.8)

**By construction**, the Contact interaction has no `<form>` element, no submit control, no `submit` event and no navigation mechanism. The component contains no `fetch`, `XMLHttpRequest`, `navigator.sendBeacon`, API route call, Server Action, `useActionState`/`useFormStatus`, external form service, third-party integration, email sending or background submission. It writes nothing to `console`, analytics, telemetry or an error-reporting payload, and nothing to `localStorage`, `sessionStorage`, cookies, IndexedDB, files or any other storage. Entered values exist only in the component's transient `useState` and are discarded on Clear or unmount. No hidden honeypot or other anti-bot field exists. The page does not describe the interaction as collecting, submitting or protecting real enquiries, and claims no rate limiting, spam protection or server validation (Requirement 12.8).

**What each kind of check proves.**

| Claim | How it is checked | What that does and does not prove |
| --- | --- | --- |
| No `<form>`, no `type="submit"`, no hidden control in server and hydrated markup | jsdom tests (`tests/contact-form-ssr.test.tsx`) | Proves the DOM that React produces under jsdom. |
| No forbidden API or element appears in the source | Source scan (`tests/contact-form-source-scan.test.ts`) | Proves the component file contains none of the listed tokens. It does not examine third-party code, the browser, extensions or other files. |
| Click and Enter handling make no `fetch`, `XMLHttpRequest` or `sendBeacon` call, no storage or console write, no `submit` event, no URL change | jsdom spies (`tests/contact-form-interaction.test.tsx`, Property 27) | Proves absence of calls through the spied JavaScript APIs in jsdom. **jsdom does not model real network stacks, form navigation, CSP or browser networking**, so it does not prove real-browser network behaviour. |
| No request in a real browser; URL unchanged; no reload | Manual Browser QA 7 (Network panel) | The only check of actual browser network behaviour. |
| Header delivered and enforced | Config-shape test plus Manual QA 7 | See "Approved CSP safeguard". |

The design makes no claim stronger than this table. It does not defend against script already running in the page, browser extensions or a compromised dependency.

### Alternatives considered (historical, not implementation instructions)

Earlier drafts compared (A) a server-rendered `<form>` with `onSubmit`, (B) `action="javascript:void(0)"`, and (C) a semantic `<form>` created only after hydration with `method="dialog"`, an independent native submit guard and a CSP header, and recorded (D) "`role="group"` plus `type="button"` buttons" as a rejected fallback because it did not match the then-current requirements wording. Options A to C each needed layers of defence against native form submission and navigation, with a residual risk that required user acceptance. The user's **Option 2 decision (2026-11-30)** and the revised requirements adopted option D, which removes native form submission by construction. Options A to C and the defence-in-depth table that evaluated them are therefore withdrawn and are not part of this design.

### Approved CSP safeguard: `Content-Security-Policy: form-action 'none'` on `/contact` (user-approved; documented, not implemented here)

**Decision (retained).** The user approved delivering exactly one CSP directive, `form-action 'none'`, as an HTTP response header on `/contact`. That approval is a separate decision from the Option 2 architecture choice and is **retained** after it. This design documents the approach. It does not change `next.config.ts` or any other file; implementation belongs to the tasks/implementation phase, after which Requirement 13.13's build check applies to it.

**Role: defence in depth only.** requirements.md contains **no CSP requirement**. The header is a user-approved safeguard outside the requirements, traced to Requirements 8.16 and 12.7 as defence in depth. It protects against a `<form>` being accidentally introduced on `/contact` in a future change: a supporting browser would refuse its submission. It is **not** the mechanism that makes the group-and-button architecture safe (that architecture has no form to submit), and it must not be used to justify reintroducing a semantic form.

**Assessment of concrete technical reasons against retaining it (none found).**

- *Links, `mailto:` and `wa.me` anchors are unaffected.* MDN describes `form-action` as restricting "the URLs which can be used as the target of form submissions" and lists it as a navigation directive that does not fall back to `default-src` ([MDN `form-action`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/form-action), fetched 2026-11-30). An anchor `href` navigation is not a form submission, so the WhatsApp (`https://wa.me/16473347600`), email (`mailto:`) and Instagram links are not restricted by it. (Verified from MDN's description; not tested in a browser. Manual QA 7 checks the links still work with the header present.)
- *Next.js client router and Server Components.* The `next/link` client router fetches route payloads with `fetch`, not with forms; `form-action` does not govern `fetch`. The page uses no Server Action (which would be form-based). Both statements are from the directive's definition and the design's own constraints; they are not browser-tested here.
- *Static rendering.* `headers()` is static configuration; it reads no request data (see "Interaction with static rendering" below).
- *Remaining caveat.* If a later spec adds a real contact submission form on `/contact`, the header would block it by design and must then be changed deliberately, with approval.

- **Effect.** `form-action 'none'` tells a supporting browser that no form submission from the document may be made to any destination (MDN: "No form submissions may be made"). It applies to form submissions to any URL, including the current page. It does not restrict `fetch`, `XMLHttpRequest`, `sendBeacon` or link navigation.
- **Header, not meta.** The approved mechanism is a real HTTP response header. Delivery through `<meta http-equiv="Content-Security-Policy">` is **not** the approved mechanism and must not be used: MDN's `form-action` page does show a meta example, so meta delivery is technically possible, but it is not what the user approved: a meta policy exists only once the tag is parsed, whereas a header accompanies the response from the start. (An earlier draft cited MDN guidance that some directives are not honoured in meta; that point was not re-verified in this revision and is not relied on.)
- **Mechanism chosen for this project: the `headers` key in `next.config.ts`.** Consulted: `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/headers.md` (the `headers` key; `source`, `headers`, path matching, override order) and `node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md` (CSP in Next.js; nonce-based policies go in `proxy.ts` and require dynamic rendering). Read-only inspection of the repository: `next.config.ts` holds an empty `NextConfig` object, there is no `proxy.ts` or `middleware.ts`, and no CSP is set anywhere, so this would be the first and would not conflict with another policy.
- **Why `headers()` and not `proxy.ts`.** The policy has no nonce and no per-request value, so it needs no per-request code. The Next.js CSP guide ties `proxy.ts` to nonce generation and says nonces require dynamic rendering; a `proxy.ts` that runs for `/contact` adds per-request execution and a file the project does not have, for a static string. A `headers()` entry is declarative, matches only the listed path, and does not change how pages are rendered.
- **Exact entry to document (illustrative, not applied):**

```ts
// next.config.ts (to be added in the implementation phase; not changed by this design)
async headers() {
  return [
    {
      source: "/contact",
      headers: [{ key: "Content-Security-Policy", value: "form-action 'none'" }],
    },
  ];
},
```

- **Exact source matching.** `source: "/contact"` is a path-to-regexp pattern with no parameters or modifiers, so it matches the single path `/contact`. The docs state patterns are anchored to the start (the `/blog/:slug` example does not match `/archive/blog/first-post`) and that `/blog/:slug` does not match nested paths, so `/contact/anything` is not matched. Do not use `/:path*` or `/contact/:path*`, which would widen the scope. No `has`/`missing`, `basePath: false` or `locale` options are needed: the project sets no `basePath` or `i18n`.
- **Trailing-slash and variant handling.** Per `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/trailingSlash.md`, by default Next.js redirects a URL with a trailing slash to the one without (`/about/` to `/about`), and `next.config.ts` does not set `trailingSlash`. Navigations to `/contact/` therefore end at `/contact`, which carries the header, so no second entry for `/contact/` is added. Whether the redirect response itself carries the header was not verified and does not matter, because it contains no form. If a later spec sets `trailingSlash: true`, the final URL becomes `/contact/` and the entry must be re-checked (Manual QA 7). Client-side `next/link` navigation to `/contact` fetches a route payload for the same path; the header on that response is harmless because the document the policy governs is the one loaded by the full page request.
- **One directive only.** No `default-src`, `script-src`, `style-src` or other directive is added. A policy with other directives risks blocking Next.js inline bootstrap scripts, inline styles and font/image loading, and would need nonces and dynamic rendering. `form-action` does not fall back to `default-src` (MDN: "Not setting this allows anything" for the fallback), so a policy consisting of `form-action 'none'` alone constrains form submissions only, and constrains nothing else.
- **Browser support.** MDN lists `form-action` as a CSP Level 2 directive (Content Security Policy Level 3 specifies it) and marks it Baseline, available across browsers since April 2017 ([MDN `form-action`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/form-action)). It is enforced only by browsers that implement CSP `form-action` and only when the response carries the header.
- **Interaction with static rendering, CDN and Requirement 13.13.** The header is static configuration and is applied by Next.js from the `headers` config; it reads no request data, so it does not make `/contact` dynamic and does not require `cookies()`, `headers()` or `force-dynamic`. The `headers` docs state that headers are checked before the filesystem, which covers pages. Requirement 13.13 (all five routes statically rendered) is therefore preserved, and the implementation phase confirms it with `npm run build`. On Vercel the platform applies `headers` from the Next.js config to the responses it serves, including static ones. I did not consult Vercel documentation for this design, so delivery on the deployed platform (and through any CDN cache) is not assumed. It is verified with `curl -I` against a preview deployment only if the user explicitly authorises that deployment; otherwise it is recorded as `Vercel delivery not checked` (Manual QA 7(h)(i)).
- **Impact on the rest of the site.** Only `/contact` carries the header. No other form exists on the site (booking and CTA controls are links), and this spec adds none. A later spec that adds a real contact submission must remove or change this header deliberately.
- **What it is not.** The CSP is an **additional** defence. It is not the safety mechanism of the Contact_Form, which has no `<form>` and no submission path. It does not replace, and must not be used to justify removing, the group-of-controls architecture, the source scan or browser-side Zod validation. It covers form submissions only. It does not stop `fetch`, `XMLHttpRequest`, `sendBeacon`, link or script-initiated navigation, or anything in a browser that ignores it or when the header is missing; those are covered by the source scan, the tests and Manual QA, not by CSP.

### Sizing, forbidden constructs and source scan

- **Input sizing.** Each input, the textarea and both buttons have a minimum 44 × 44 CSS px target (Requirements 8.7, 10.6). No `maxLength` attribute (see ContactFormSchema). Only valid `autocomplete` tokens are used (`name`, `email`, `off`); the message field uses `off` because no standard token fits free text.
- **Honeypot: prohibited.** Requirement 8.19 forbids any honeypot, hidden field or other anti-bot mechanism. The interaction transmits nothing, so there is nothing to protect, and a hidden control would only add accessibility surface.
- **Forbidden in `components/contact/contact-form.tsx`** (enforced by `tests/contact-form-source-scan.test.ts`): `<form`, `type="submit"`, `onSubmit`, `requestSubmit`, `.submit(`, `FormData`, `action=`, `method=`, `formAction`, `formMethod`, `encType`, `<dialog`, `type="hidden"`, `hidden=`, `aria-hidden`, `javascript:`, `useActionState`, `useFormStatus`, `"use server"`, `fetch(`, `XMLHttpRequest`, `sendBeacon`, `console.`, `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`. The scan also asserts that `preventDefault()` appears only inside the Enter-key handler, that `onKeyDown` is attached only to the Name and Email inputs, and that neither button element carries `onKeyDown`, `onKeyUp` or `onKeyPress`.

### CSP decision record

The user's approval of the `/contact` CSP header predates and is independent of the Option 2 decision; it is **retained** (see "Approved CSP safeguard"). Because the architecture has no `<form>`, the header never fires in normal operation. It exists so that a form accidentally added to `/contact` later would be refused by a supporting browser. It is not part of the safety argument in "Network and persistence boundary" and is not required for Requirements 8.16 or 12.7 to hold.

---

## Requirement 13.14: `any` and `eslint-disable` justification enforcement

Inspected facts: `eslint` 9.39.5 (flat config), `eslint-config-next` 16.4.6, `typescript-eslint` 8.72.2 / `@typescript-eslint/eslint-plugin` 8.72.2 are installed; `eslint.config.mjs` extends only `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript` plus one `globalIgnores()` call, with **no rule of its own**. Neither `eslint-plugin-eslint-comments` nor `@eslint-community/eslint-plugin-eslint-comments` is present in `node_modules` or `package.json`; whether the latter is the right, maintained package and which version is current is **to be verified at install time** (this design does not claim a registry check). ESLint core's own `reportUnusedDisableDirectives` only flags *unused* disable directives and cannot require a *description*. `typescript-eslint`'s recommended set reports `@typescript-eslint/no-explicit-any` but nothing requires a justification comment on a suppression.

**Two realistic mechanisms, both verifiable:**

1. **Add `@eslint-community/eslint-plugin-eslint-comments`** (one new dev dependency, exact version to be verified at install time) and enable its `require-description` rule so every `eslint-disable*` comment must carry a description after `--`. Using `// eslint-disable-next-line @typescript-eslint/no-explicit-any -- <reason>` for any justified `any` then makes the same rule cover "any with a justifying comment", because `any` cannot be used without triggering `no-explicit-any` and thus without a suppression.
2. **A scripted check** (a small Node script under `scripts/`, run via a `package.json` script wired into `npm run lint` or a dedicated `npm run check:any`) that scans `.ts`/`.tsx` for `eslint-disable` directives lacking a `--` description and exits non-zero with the offending file and line. It needs no new dependency but duplicates logic a maintained plugin already provides (block comments, same-line vs. next-line forms, directives without rule lists).

**Recommendation: option 1**, because it is the more precisely correct and maintained implementation of exactly this rule. **This is a new dependency and needs explicit user approval before implementation**; this design does not install it. If the user prefers no new dependency, option 2 is the fallback and must be chosen explicitly. Either way Requirement 13.14 is satisfied by a mechanism that fails `npm run lint` on an unjustified suppression, not by a code-review convention.

No change to `eslint.config.mjs` is made by this design document; the choice and its implementation are deferred to the tasks phase pending the approval decision.

---

## Accessibility Approach (Requirement 10)

- **Keyboard and focus order:** every interactive element is a native focusable element (`<button>`, `<a href>`, `<input>`, `<textarea>`). No `tabindex` above `0`, so DOM order equals focus order. The Lookbook list is multi-column, so DOM order equals the visual column flow (see Masonry implementation). After hydration the Lookbook filter buttons come first, then the thumbnail triggers in DOM order. The Lightbox traps Tab explicitly and isolates the background with `inert`; the Contact_Form's keyboard behaviour is explicit and specified in its section (Enter in Name/Email, when not composing, runs the same validation action as "Check message"; Enter in the textarea is a newline; both buttons are native `type="button"` elements with no custom key handling, so the browser's native Enter and Space activation applies; real keyboard activation is checked in Manual QA 7(c), not in jsdom). The hydrated group has an accessible name via `aria-labelledby`, a visible "Required" marker plus `aria-required="true"` on each field, and errors that are inline text linked through `aria-describedby` and `aria-invalid`, never browser bubbles. Because there is no native form semantics, the group, labels and described-by links carry the structure; a screen-reader pass is in Manual QA 7.
- **Lookbook filter semantics:** a `role="group"` named "Filter the lookbook by category" containing buttons with `aria-pressed`, plus a visible underline and weight change for the selected button; operable with Tab, Enter and Space. Before hydration the whole group is `aria-hidden`, `inert` and disabled, so no non-working control is exposed.
- **Live regions:** one polite `role="status"` region for the Lookbook count/empty message; the Lightbox position counter is `aria-live="polite"`; the Contact notice is `role="status"`.
- **Reduced motion:** the existing global `@media (prefers-reduced-motion: reduce)` block in `app/globals.css` zeroes animation and transition durations. New components use only `--motion-duration`/`--motion-ease` tokens (and Tailwind `transition-*`/`animate-*` utilities that read them), never a literal duration, so they inherit the override; no new reduced-motion code is needed.
- **Semantic structure:** each page renders exactly one `h1` (in `PageHeader`) and `h2`/`h3` in order, no skipped level; no page renders its own `<main>` (the shell owns it).
- **Contrast:** all colours come from the Foundation tokens; no new colour value is introduced (Requirement 1.2).
- **Target size:** every new interactive element is at least 44 × 44 CSS px (`min-h-11 min-w-11`, matching the existing `MobileNav` toggle's `min-h-11`, or the button padding tokens).
- **Colour independence:** selected filter = underline + weight + `aria-pressed`; error = text + `aria-invalid`; "Demonstration" label = text.
- **200% zoom:** no fixed-pixel widths; layout uses existing container and relative spacing tokens. Verified only in real browsers (manual QA).

---

## Testing Strategy

### Tooling (verified from `package.json` and `vitest.config.ts`)

- **Installed:** Vitest 4.1.12 with the `jsdom` environment (jsdom 31.0.1), `@testing-library/react` 16.3.3, `@testing-library/dom` 10.4.2, `react`/`react-dom` 19.3.0. Tests live in the single top-level `tests/` directory (`include: tests/**/*.test.{ts,tsx}`, setup in `tests/setup.ts`), as the Foundation established. `renderToString` from `react-dom/server` and `hydrateRoot` from `react-dom/client` are part of the installed `react-dom` and are used for SSR and hydration tests.
- **Not installed, and not proposed:** `@testing-library/user-event` and `@testing-library/jest-dom` are **dropped from this design**. No test here needs them: keyboard interaction is simulated with `fireEvent.keyDown`/`fireEvent.click` from the installed `@testing-library/react`, and attribute assertions use plain `expect(element.getAttribute(...))`. The existing Homepage tests already work this way. If an implementation-phase test is later found to need them, that is a new approval request naming the test and the reason.
- **Needs approval before use (none installed, none assumed approved):** `zod` as a direct runtime dependency (the schemas and Contact_Form validation need it); `fast-check` (property-based testing); `@eslint-community/eslint-plugin-eslint-comments` or the scripted-check alternative (Requirement 13.14). See Dependencies.
- **Playwright** is named in `.kiro/steering/testing.md` as the project's E2E tool, but it is not installed, and Requirement 13 does not demand E2E tests. It stays out of scope for this spec (see Manual Browser QA).

### Property-based tests (`fast-check`, pending approval)

Each of the 34 properties is implemented as exactly one `fc.assert(fc.property(...))` call, configured with `{ numRuns: 100 }` or higher, tagged with a comment `Feature: nail-up-public-pages, Property N: <text>`. If the user declines `fast-check`, work stops and the user is asked how to proceed; the properties are not silently converted into fixed example-set tests, and no alternative test strategy is used without the user's explicit approval.

**Test file naming (checked against the repository).** The existing `tests/` files are flat, kebab-case and end in `.test.ts` or `.test.tsx` (`business-config.test.ts`, `hero-section.test.tsx`, `homepage-tokens.test.ts`, `mobile-nav.test.tsx`), matching `include: tests/**/*.test.{ts,tsx}`; there is no `.property.` or subfolder convention, so none is introduced. This spec's filenames follow the existing pattern `<subject>-<aspect>.test.ts(x)`. The canonical Contact test files, used identically everywhere in this document, are:

| Canonical file | Kind | Contents |
| --- | --- | --- |
| `tests/contact-form-properties.test.tsx` | Property tests (fast-check, blocked by G2) | Properties 26, 27, 33, 34 |
| `tests/contact-form-schema.test.ts` | Property + examples (shared by design) | Property 25 and the boundary examples |
| `tests/contact-form-ssr.test.tsx` | Example | Server markup and hydrated markup have no `<form>`, no submit control, no hidden control; controls absent before hydration, present after |
| `tests/contact-form-interaction.test.tsx` | Example | Replaces the removed `contact-form-submit.test.tsx`: button click, Enter in Name/Email, Enter in Message, IME composition, Clear, first-invalid focus, notice, no side effects, no `submit` event |
| `tests/contact-csp-header-config.test.ts` | Example (config shape; design item for the implementation phase) | Imports the exported Next.js config and asserts the `/contact` header entry. Does not prove browser enforcement |
| `tests/contact-form-fields.test.tsx` | Example | Group name, labels, required markers, input types, `autocomplete`, button types, clear and unmount behaviour |
| `tests/contact-form-source-scan.test.ts` | Example (static) | Forbidden-token scan of `components/contact/contact-form.tsx` (list in "Sizing, forbidden constructs and source scan") |
| `tests/contact-page-fallback.test.tsx` | Example | Server-rendered no-JavaScript Contact page |
| `tests/contact-page-channels.test.tsx` | Example | Contact_Channel links and absent invented facts |

`tests/contact-form-native-guard.test.tsx` and `tests/contact-form-submit.test.tsx` from the earlier design are **removed**: no native submit guard or `submit` event exists in this architecture, and their remaining assertions are carried by `tests/contact-form-interaction.test.tsx`.

| File (new, under `tests/`) | Properties covered |
| --- | --- |
| `tests/service-schema.test.ts` | 1 (Service), 2 (Service) |
| `tests/lookbook-item-schema.test.ts` | 1 (LookbookItem), 2 (LookbookItem) |
| `tests/testimonial-schema.test.ts` | 1 (Testimonial), 3 |
| `tests/artist-profile-schema.test.ts` | 1 (ArtistProfile), 2 (ArtistProfile) |
| `tests/content-data-access.test.ts` | 4 |
| `tests/services-page.test.tsx` | 5, 6, 7, 8, 9 (Service) |
| `tests/lookbook-gallery.test.tsx` | 10, 11, 12, 13, 29 (Lookbook), 32 |
| `tests/lightbox.test.tsx` | 14, 15, 16, 17, 31 |
| `tests/love-notes-page.test.tsx` | 18, 19, 20, 21 |
| `tests/about-page.test.tsx` | 22, 23, 24 |
| `tests/contact-form-schema.test.ts` | 25 (shared deliberately with the boundary examples listed below: the schema is one small pure function, so its property and its examples live in one file, as with the other `*-schema.test.ts` files) |
| `tests/contact-form-properties.test.tsx` | 26, 27, 33, 34 (property tests only; the example-based Contact tests are in their own files below) |
| `tests/image-rendering.test.tsx` | 9 (shared), 28, 30 |
| `tests/accessible-names.test.tsx` | 29 (Services, Testimonial areas) |

### Unit, SSR and component (example-based) tests

| File (new, under `tests/`) | Representative assertions | Requirements |
| --- | --- | --- |
| `tests/public-pages-shell.test.tsx` | Each page renders in the shell, exactly one `h1`, no skipped heading level, no `PlaceholderPage`, unique `Metadata` per route | 1.1, 1.3, 1.6, 1.7, 1.11, 11.2 |
| `tests/public-pages-tokens.test.ts` | Source scan over the new `components/*`, `lib/content/*`, `app/(public)/*` files: no literal colour/spacing/duration values outside the allow-list; `"use client"` only in `lookbook-gallery.tsx` and `contact-form.tsx` (plus the existing layout files); components under `components/lookbook/` do not import `lib/validation/*` at runtime (type imports only); no hardcoded internal href outside `getRoute()`; no re-typed Business_Config literal; no `priority` prop; `preload` only in the About artist photo; no `dangerouslySetInnerHTML`; no CSS `order`, `flex-direction: *-reverse` or `grid-auto-flow: dense` in `components/lookbook/` | 1.2, 1.4, 1.9, 1.10, 2.3, 2.7, 2.8, 7.10, 9.4, 9.11, 9.13, 11.3, 12.1, 12.2, 12.4 |
| `tests/services-empty-state.test.tsx` | Zero published Services renders the awaiting-confirmation message with a `/contact` link | 3.12 |
| `tests/lookbook-gallery-ssr.test.tsx` | `renderToString(<LookbookGallery items={…}/>)` for the real Content_Source items: contains every published item id in order; contains no `<button` trigger; filter wrapper is `aria-hidden="true"` with `inert` and every filter button `disabled`; no `role="dialog"`. Hydrate that markup with `hydrateRoot` into a jsdom container (spying on `console.error` for hydration warnings, expecting none) and assert the filter becomes enabled and triggers appear without remounting the images | 4.15, 4.16, 4.3 |
| `tests/lookbook-gallery-interaction.test.tsx` | Select a category: only matching items render and the live region says "Showing n of total looks."; select "All": every item returns; each of the nine categories is selectable; a zero-item category shows the named empty message, announces it, keeps the category selectable and "Show all looks" returns to All; `aria-pressed` reflects the selection; filter buttons are operable with Enter and Space; DOM order equals source order after each filter | 4.3–4.8, 4.12 (class applied only after a change), 10.2, 10.8 |
| `tests/lightbox-a11y.test.tsx` | Open: `role="dialog"`, `aria-modal="true"`, accessible name; initial focus on Close; Tab on last control focuses the first, Shift+Tab on first focuses the last, single-item list keeps focus on Close; Escape, Close and backdrop close, while an inside click does not; arrow keys and Next/Previous wrap; "n of total"; 44 px control classes; **background isolation**: while open, the RTL container and other body children have the `inert` attribute and the Lightbox's own root does not, an element that was already `inert` stays `inert` after close, and `inert` is removed after close; scroll lock set and the previous `overflow` value restored; **cleanup on every path**: Escape, Close, backdrop, gallery unmount and filter selection each leave no `inert`, original `overflow`, no dialog node, and no leaked listeners; **focus restoration** to the exact opening thumbnail, including after navigating to a different item, and no focus move when the opener is disconnected | 5.2–5.10, 5.13 (class only), 10.2 |
| `tests/contact-form-ssr.test.tsx` | **(1) Server markup:** `renderToString` of the Contact page content (and of `<ContactForm/>`) contains no `<form`, no `type="submit"`, no `<input`, no `<textarea`, no `<button` and no `role="group"` within the contact section; it contains the WhatsApp (`https://wa.me/16473347600`, `target="_blank"`, `rel="noopener noreferrer"`) and `mailto:prabhvirdi3011@gmail.com` links and the static statement that the demonstration needs JavaScript and sends nothing; the page-content render contains exactly one `/privacy` link, and the `<ContactForm/>` render on its own contains none (single owner: `contact-page-content.tsx`); and none of the words "submitted", "success", "confirmation". **(2) Hydrated markup:** `hydrateRoot` onto that markup (with a `console.error` spy: no hydration warning); the hydration render equals the server HTML (no controls), and after the post-hydration commit is flushed (`act`) the container has exactly one `role="group"` with an accessible name, three controls (`input[type="text"]`, `input[type="email"]`, `textarea`) with `autocomplete` values `name`, `email`, `off`, exactly two `button[type="button"]` named "Check message" and "Clear", **no `<form>` element, no `type="submit"` control, no `input[type="hidden"]`, no element with `hidden`, `aria-hidden="true"` or `display:none` that contains a control** | 8.10, 8.19, 8.20, 8.21, 8.25, 12.7 |
| `tests/contact-form-interaction.test.tsx` | Renders hydrated (plain RTL `render`, where the gate is `true`), using `ContactPageContent` or a fixture that includes the visible `<h2 id="contact-message-heading">Message form (demonstration)</h2>`, so the group's accessible name resolves exactly as on the page. Before each case a `submit` listener is registered on `document` and `fetch`, `XMLHttpRequest`, `navigator.sendBeacon`, `console.*`, `Storage.prototype.setItem`, the `document.cookie` setter and `indexedDB.open` are spied. **Button:** clicking "Check message" (`fireEvent.click`) runs validation once. **Button keyboard readiness (jsdom checks only):** both controls are native `<button>` elements with `type="button"` and the accessible names "Check message" and "Clear"; neither has a `role` override or a `tabindex` other than the default (DOM attribute checks); a `keyDown`/`keyUp` of Enter or Space on either button produces no validation output and is not default-prevented by the component, which is the observable evidence that no custom key handler interferes with the browser's native Enter and Space activation (React handlers are not visible as DOM attributes, so the absence of `onKeyDown`, `onKeyUp` and `onKeyPress` on the two buttons is also asserted by `tests/contact-form-source-scan.test.ts`). **These checks do not prove that real keyboard activation works**: jsdom does not synthesise a `click` from Enter or Space on a button, and a synthetic `fireEvent.click` is not keyboard activation. Real Enter and Space activation is verified only by Manual QA 7(c). **Enter in Name or Email:** `fireEvent.keyDown(input, { key: "Enter" })`, and the same with each of `shiftKey`, `ctrlKey`, `altKey` and `metaKey` set, runs the same validation (same outputs as the button) and the event is default-prevented. **Enter in Message:** inserts no validation output and `defaultPrevented` is `false`. **IME:** `fireEvent.keyDown(input, { key: "Enter", isComposing: true })` and `fireEvent.keyDown(input, { key: "Enter", keyCode: 229 })` do not invoke validation and are not default-prevented (whether jsdom forwards `isComposing`/`keyCode` from the init dictionary is confirmed when the test is written). **Invalid input:** inline errors, `aria-invalid="true"` and `aria-describedby` on exactly the failing fields; `document.activeElement` is the first invalid field. **Valid input:** the `role="status"` notice states it is a demonstration and that nothing was sent, received or stored, with working WhatsApp and email links, and none of "submitted", "success", "confirmation". **Clear:** values, errors and notice are discarded. **Side effects:** zero calls on every spy; no `submit` event reached `document`; `window.location.href` unchanged | 8.12–8.18, 8.22–8.24, 12.7, 13.5, 13.6 |
| `tests/contact-form-fields.test.tsx` | **Setup:** renders `ContactPageContent` (or `ContactForm` inside a fixture that includes the visible `<h2 id="contact-message-heading">Message form (demonstration)</h2>`), so `aria-labelledby` resolves to the real heading; the accessible-name assertion is never weakened for an isolated render. Three fields each with an associated visible `<label>`; a visible "Required" marker and `aria-required="true"` on each; input types `text`, `email` and a `textarea`; the group's accessible name is "Message form (demonstration)"; both buttons have `type="button"`; **target size:** the Name input, Email input, Message textarea, "Check message" button and "Clear" button each carry the 44 × 44 CSS px minimum-size classes (`min-h-11` and, for the buttons, `min-w-11`, or the equivalent tokens chosen at implementation); no `maxLength` attribute; no `required` attribute and no `<form>`; editing resets the notice; Clear and unmount discard values (a remount shows empty fields); no claim of real collection, rate limiting or server validation anywhere on the page. Class presence is jsdom evidence only; rendered size is confirmed in Manual QA 7(c) | 8.7, 8.10, 8.15, 8.21, 8.23, 8.24, 12.8 |
| `tests/contact-csp-header-config.test.ts` | **Config-shape check (design item; written in the implementation phase together with the `next.config.ts` change).** Import the default-exported config from `next.config.ts`, `await` its `headers()`, and assert: (a) exactly one entry has `source === "/contact"`; (b) that entry's `headers` array equals `[{ key: "Content-Security-Policy", value: "form-action 'none'" }]` (no other directive, no other header); (c) no other entry in the returned array sets a `Content-Security-Policy` header or has a `source` that would match another route (no `/:path*`, `/(.*)`, or `/contact/:path*`); (d) the entry has no `has`, `missing`, `basePath` or `locale` option; (e) `trailingSlash` is not set to `true` (if it ever is, this assertion fails so the `source` is re-checked). If importing `next.config.ts` under Vitest is impractical, the header list is exported from a small Zod-free constant module that both `next.config.ts` and the test import; that is an implementation choice recorded then. **This test proves the configuration has the intended shape. It does not prove that Next.js delivers the header, that Vercel or a CDN preserves it, or that any browser enforces it; those are checked by Manual QA 7, and jsdom does not model CSP.** The header is a user-approved safeguard outside the requirements, traced to 8.16 and 12.7 as defence in depth. | 8.16, 12.7 (defence in depth), 13.13 |
| `tests/contact-form-source-scan.test.ts` | Source scan of `components/contact/contact-form.tsx`: contains none of `<form`, `type="submit"`, `onSubmit`, `requestSubmit`, `.submit(`, `FormData`, `action=`, `method=`, `formAction`, `formMethod`, `encType`, `<dialog`, `type="hidden"`, `hidden=`, `aria-hidden`, `javascript:`, `useActionState`, `useFormStatus`, `"use server"`, `fetch(`, `XMLHttpRequest`, `sendBeacon`, `console.`, `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`; `preventDefault()` appears only inside the Enter-key handler for Name and Email, after the IME guard; `onKeyDown` is attached only to the Name and Email inputs; neither button element carries `onKeyDown`, `onKeyUp` or `onKeyPress`. This proves only what the file contains | 8.16–8.19, 8.21, 8.22, 8.24, 12.7 |
| `tests/contact-page-fallback.test.tsx` | **No-JavaScript fallback:** the server-rendered Contact page contains the WhatsApp link (`https://wa.me/16473347600`), the `mailto:prabhvirdi3011@gmail.com` link, the Instagram link and `/privacy` link with the correct attributes, a visible statement that the demonstration needs JavaScript and sends nothing, and no Contact_Form control | 8.1–8.6, 8.20, 8.25 |
| `tests/contact-form-schema.test.ts` | Examples at the boundaries: name of 100 characters padded with spaces passes, 101 fails, whitespace-only fails; message of exactly 10 and 2,000 trimmed characters passes, 9 and 2,001 fail; padded valid email passes; empty email fails. These also confirm the Zod `trim()`-before-`min()` ordering at install time | 8.11 |
| `tests/love-notes-content-source.test.ts` | Real Content_Source contains zero `genuine` testimonials; every record's `quote` and `attribution` pass the D9 testimonial authenticity checks and the D10 unconfirmed-business-fact checks (see "Content_Source content checks (D9, D10)" below) | 6.9, 6.10, 6.11, 6.12, 6.16, 12.5, 13.8 |
| `tests/services-lookbook-content-source.test.ts` | The Service `title`, `description`, `image.alt` and LookbookItem `alt`, `image.alt`, `caption` fields of the real Content_Source pass the D10 unconfirmed-business-fact checks (see "Content_Source content checks (D9, D10)" below); no other field is inspected | 3.4, 3.6 |
| `tests/love-notes-empty-state.test.tsx` | Zero published Testimonials renders the invitation + `/book` link | 6.14 |
| `tests/artist-profile-content-source.test.ts` | Real source record has all seven optional fields absent today | 7.4 |
| `tests/about-page-structure.test.tsx` | Four sections in the fixed order; location shown, no street address/hours; booking + `/contact` links | 7.1, 7.6, 7.8 |
| `tests/contact-page-channels.test.tsx` | Exact WhatsApp/email/Instagram hrefs; `target`/`rel`/new-tab label on WhatsApp and Instagram; plain `mailto:` on email; no address/map/hours; awaiting-confirmation note; `/privacy` link | 8.1–8.9, 8.20 |
| `tests/public-pages-assets.test.ts` | Every image path referenced by the new Content_Source files exists under `public/images/`; `docs/IMAGE_MANIFEST.md` lists every new image | 9.2, 9.7 |
| `tests/public-pages-image-loading.test.tsx` | `/about` uses `preload` only when `photo` is present; no other page sets `preload`; on the Lookbook exactly the index-0 thumbnail is `eager` and all others `lazy`, including after filtering | 9.10, 4.9, 4.11 |
| `tests/public-pages-landmarks.test.tsx` | No page adds a second `<main>`; nav marks the active route for all five paths | 10.3, 11.1 |
| `tests/public-pages-error-boundary.test.tsx` | A throwing child under each new page is caught by the existing `app/(public)/error.tsx` | 11.6 |
| `tests/homepage-content.test.ts`, `tests/hero-section.test.tsx`, etc. (existing, unmodified) | Continue passing | 11.7 |

### Content_Source content checks (D9, D10)

User decisions D9 and D10 define deterministic checks over the **real** Content_Source records. Both run plain regular expressions over named source fields only. They use no NLP, external service, dependency or probabilistic check, and they never scan page headings, navigation labels or other UI text. Pattern matching cannot detect every implied endorsement or fabricated fact phrased in other words, so **manual content review remains necessary**; these checks catch the common, recognisable forms.

Every pattern below was checked against the approved source records (no match) and against the listed examples. In JavaScript `\b` is an ASCII word boundary, which suits this English copy. Non-ASCII characters are written as `\u` escapes.

#### D9 — Testimonial authenticity protection (Requirements 6.10, 6.11, 6.12, 6.16, 12.5, 13.8)

**Scope:** the `quote` and `attribution` fields of every record in `lib/content/sources/testimonials.ts`. No other field and no other file. **Location:** `tests/love-notes-content-source.test.ts` (task 7.4).

**Required form (exact string checks):**
- `attribution === "Demonstration Client"` for every demonstration record.
- `quote.startsWith("Demonstration placeholder: ")` for every demonstration record (the prefix includes the single trailing space).

**Scope limit for future genuine testimonials.** These D9 rules are scoped to the current demonstration-only source: the task 7.4 test also requires zero `genuine` records, so today every testimonial is a demonstration record and every check below applies to every record. If a future feature introduces genuine testimonials, the first-person and endorsement restrictions must be reviewed for those genuine records so that permitted genuine client quotations are not incorrectly rejected. That future review must not weaken the checks on demonstration content.

**Rejected patterns.** Every pattern is applied to `quote`. `HONORIFIC` and `SIGNATURE` are also applied to `attribution` (which the exact-equality rule already fixes to `Demonstration Client`). A field fails if any pattern matches.

```ts
// Personal first-person singular language
const FIRST_PERSON_I = /\bI\b(?!\.e\.)/;                                 // case-sensitive capital "I" (also I'm, I've, I'd); lowercase "i.e." is not matched
const FIRST_PERSON_OTHER = /\b(?:me|my|mine|myself)\b/i;                 // whole words only
// Honorifics and client-style signatures
const HONORIFIC = /\b(?:Mr|Mrs|Ms|Mx|Miss|Dr)\.?\s+[A-Z][a-z]/;           // case-sensitive: a capitalised honorific followed by a capitalised name
const SIGNATURE = /(?:^|\s)(?:[\u2014\u2013]|--)\s*[A-Z][\p{L}'\u2019-]+(?:\s+[A-Z][\p{L}'\u2019.-]*)?\s*$/u; // em dash, en dash or "--", then one or two capitalised words, at the very end
// Contact details
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const HANDLE = /(?:^|[\s(])@[A-Za-z0-9_.]+/;
const URL = /\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|ca|net|org|io|co)\b/i;
// Ratings
const STAR_SYMBOL = /[\u2605\u2606\u2B50\u2729-\u272F]/u;
const NUMERIC_RATING = /(?<![\d/.])\b(?:10|\d(?:\.\d)?)\s*(?:\/\s*(?:5|10)|out\s+of\s+(?:5|10))\b(?![/\d])/i; // "5/5", "10/10", "4.5 out of 5"; not part of a longer date or number
const STAR_RATING_ADJECTIVE = /\b(?:[1-5](?:\.\d)?|one|two|three|four|five)[- ]star\b/i;           // "5-star", "five star" (singular, used as a rating)
const STAR_RATING_END = /\b(?:[1-5](?:\.\d)?|one|two|three|four|five)\s+stars\s*(?:[!.]\s*)?$/i;   // "Five stars!" ending the quote
const RATING_WORD = /\b(?:rated|rating|ratings)\b/i;
// Endorsement claims
const RECOMMENDATION = /\b(?:highly|totally|definitely|would|must)\s+recommend\b|\brecommend(?:s|ed)?\s+(?:her|him|them|this\s+(?:studio|salon|place)|nail\s+up)\b/i;
const SUPERLATIVE_PRAISE = /\bbest\s+(?:nail\s+(?:tech|technician|artist|salon|studio)|salon|studio|artist|service|experience)\b|\bbest\s+nails?\s+(?:ever|in\s+town|around)\b/i;
const LOVE_PRAISE = /\b(?:love[ds]?|loving|obsessed\s+with)\s+(?:it|them|my|her|the\s+(?:result|results|set|nails)|this\s+(?:set|look|studio|salon|place)|these\s+(?:nails|sets|looks))\b/i;
```

| Must be rejected (example → pattern → why) |
| --- |
| "I loved my nails" → FIRST_PERSON_I, FIRST_PERSON_OTHER, LOVE_PRAISE → a customer speaking about their own result |
| "I'm so happy" → FIRST_PERSON_I; "My set was gorgeous", "It made me smile" → FIRST_PERSON_OTHER → personal first-person experience |
| "Thanks so much — Sarah", "Lovely work -- Priya K." → SIGNATURE → a signed client-style sign-off |
| "Mrs Patel was thrilled" → HONORIFIC → names an identifiable person |
| "Book via jane@example.com" → EMAIL, URL; "Follow @nailfan" → HANDLE; "See https://example.com", "Visit www.example.ca" → URL → personal contact or identity details |
| "★★★★★" → STAR_SYMBOL; "5/5", "10/10", "Rated 4.5 out of 5" → NUMERIC_RATING; "5-star service", "a five star studio" → STAR_RATING_ADJECTIVE; "Five stars!" → STAR_RATING_END; "Great rating" → RATING_WORD → a rating or score (Requirement 6.12) |
| "Highly recommend", "Would recommend this studio" → RECOMMENDATION; "Best nail artist in town", "Best nails ever" → SUPERLATIVE_PRAISE; "Love it!", "Loved the results", "Love this set", "Obsessed with these nails" → LOVE_PRAISE → an endorsement of the studio or its results |

| Must be accepted (example → why no pattern matches) |
| --- |
| The four approved quotes, for example "Demonstration placeholder: genuine Love Notes from Nail Up clients will appear here once they are shared and approved." → `Love Notes` is a page name, not praise; no first person |
| "Demonstration placeholder: designs you will love", "… designs you will love this season" → `love` is not followed by a praised object (`this` must be followed by set, look, studio, salon or place) |
| "Demonstration placeholder: shapes, i.e. almond or coffin" → lowercase `i.e.` is not the pronoun `I` |
| "Demonstration placeholder: nails for meetings" → `me` only as a whole word |
| "Demonstration placeholder: don't miss the lookbook", "… Dr. pepper-red tones" → an honorific needs a capitalised name (capital then lowercase letter) after it |
| "Demonstration placeholder: shapes such as almond - French" → a single hyphen is not a signature marker |
| "Demonstration placeholder: a starry chrome concept", "… a design with two stars painted on" → `starry` is not `star`; plural `stars` counts only when it ends the quote |
| "Demonstration placeholder: the best nail shape for you" → `best` is not followed by a business noun or "ever / in town" |
| "Demonstration placeholder: we recommend booking ahead" → business advice; `recommend` has no endorsement target |
| "Demonstration placeholder: a scheduling note for 3/5/2025", "… ratios such as 4:5" → part of a longer date, or not `/5` or `out of`; a ratio is not a rating |
| "Demonstration Client" (the attribution) → no dash signature, no honorific |

**False positives intentionally avoided:** ordinary `love` and the `Love Notes` page name; lowercase `i.e.`; `me`, `my` inside longer words; `miss` as a verb and `Dr.` before a lowercase word; single hyphens; `starry`, `start` and decorative `stars`; `best` in neutral advice; `recommend` in business advice; dates such as `3/5/2025` and ratios such as `4:5`.

**Known limitations (left to manual review):** a signature written with a single hyphen ("- Priya K."); a capital Roman numeral `I`, which would be matched; customer-result claims (for example "lasted three weeks") beyond what the first-person and praise patterns catch; arbitrary personal names inside a sentence; and any endorsement phrased in words not listed above.

#### D10 — Unconfirmed business facts (Introduction; Requirements 3.4, 3.6)

**Scope (display-facing fields only):**
- Service: `title`, `description`, `image.alt`.
- LookbookItem: `alt`, `image.alt`, `caption` (when present).
- Testimonial: `quote`, `attribution`.
- ArtistProfile: no fields today, because the approved record is `{}`; `tests/artist-profile-content-source.test.ts` already asserts every field is absent.

**Never inspected:** `id`, `category`, `image.src`, `image.width`, `image.height`, `image.kind`, `bookingHref`, `authenticity`, `published`, `featured`, `priceCents`, `durationMinutes` or any other technical or schema field. A technical value is not a public business claim. Digits are **not** banned; a number is rejected only in a price, duration, opening-hours or address context.

**Location (task 7.4):** the Testimonial `quote` and `attribution` fields in `tests/love-notes-content-source.test.ts`; the Service `title`, `description`, `image.alt` and LookbookItem `alt`, `image.alt`, `caption` fields in `tests/services-lookbook-content-source.test.ts`.

**Rejected patterns.** Every pattern is applied to every field in the scope above. A field fails if any pattern matches.

```ts
// Prices and currency amounts
const CURRENCY_SYMBOL_AMOUNT = /[$\u00a2\u20ac\u00a3]\s?\d|\d\s?[$\u00a2\u20ac\u00a3]/;                 // a currency symbol next to a number
const CURRENCY_WORD_AMOUNT = /\b\d+(?:[.,]\d+)?\s?(?:cad|usd|dollars?|cents?)\b|\b(?:cad|usd)\s?\$?\d/i;  // a number next to a currency word or code
const PRICE_WITH_AMOUNT = /\b(?:price[ds]?|costs?|fees?)\s*(?:is|are|of|:|from|starting\s+at)?\s*\$?\d/i; // a price word followed by a number
// Service durations
const DURATION_NUMERIC = /\b\d+(?:\.\d+)?\s?(?:(?:-|\u2013|to)\s?\d+(?:\.\d+)?\s?)?(?:min|mins|minutes?|h|hr|hrs|hours?)\b/i; // a number (or range) followed by a time unit
const DURATION_WORDS = /\b(?:half\s+an?|an?|one|two|three|four)\s+(?:hours?|minutes)\b/i;              // "an hour", "two hours", "half an hour"; plural "minutes" only
// Opening or business hours
const CLOCK_TIME_AMPM = /\b\d{1,2}(?::[0-5]\d)?\s?(?:a\.?m\.?|p\.?m\.?)(?=[\s.,;)]|$)/i;                 // "10am", "9 p.m."
const CLOCK_TIME_RANGE = /\b(?:[01]?\d|2[0-3]):[0-5]\d\s?(?:-|\u2013|to|until|till)\s?(?:[01]?\d|2[0-3]):[0-5]\d\b/i; // "10:00 to 18:00"
const DAY = "(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues|tue|wed|thurs|thur|thu|fri|sat|sun)";
const DAY_RANGE = new RegExp(`\\b${DAY}\\s?(?:-|\\u2013|to|through)\\s?${DAY}\\b`, "i");                 // "Mon-Fri", "Monday to Saturday"
const OPENING_PHRASE = /\b(?:open|opens|opening|closed|closes|closing)\s+(?:hours?|times?|daily|from|at|until|till|\d|on\s+(?:mon|tue|wed|thu|fri|sat|sun))|\b(?:business|opening|store|studio|salon)\s+hours\b|\b24\s?\/\s?7\b/i;
// Street addresses
const STREET_ADDRESS = /\b\d+[A-Za-z]?\s+(?:[A-Z][\w'-]*\s+){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Crescent|Cres|Court|Ct|Lane|Ln|Way|Parkway|Pkwy)\b\.?/; // case-sensitive: number, capitalised street name, capitalised street type
const UNIT_OR_BOX = /\b(?:suite|unit|apt|apartment)\s*#?\s*\d+|\bp\.?\s?o\.?\s+box\s+\d+/i;
const POSTAL_CODE = /\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d\b/i;              // Canadian postal code
```

| Must be rejected (example → pattern → why) |
| --- |
| "From $45" → CURRENCY_SYMBOL_AMOUNT; "45 CAD" → CURRENCY_WORD_AMOUNT; "Price: 60", "Costs from 40" → PRICE_WITH_AMOUNT → an unconfirmed price |
| "90 min", "1 h 30 min", "60-90 minutes", "1.5 hours" → DURATION_NUMERIC; "takes an hour", "about two hours", "half an hour" → DURATION_WORDS → an unconfirmed service duration |
| "Open 10am to 6pm" → CLOCK_TIME_AMPM, OPENING_PHRASE; "until 9 p.m." → CLOCK_TIME_AMPM; "10:00 to 18:00" → CLOCK_TIME_RANGE; "Mon-Fri", "Monday to Saturday" → DAY_RANGE; "Open daily", "Open 10", "Business hours vary", "Open 24/7" → OPENING_PHRASE → unconfirmed opening hours |
| "123 Main Street", "45 Queen St E", "8 Ray Lawson Blvd" → STREET_ADDRESS; "Suite 200", "Unit 5", "PO Box 12" → UNIT_OR_BOX; "L6T 4B8" → POSTAL_CODE → an unconfirmed street address |

| Must be accepted (example → why no pattern matches) |
| --- |
| All 41 approved display fields, for example "Concept artwork: four long almond nails" and "Concept artwork: five almond nails fanned in an arc" → number words and descriptions, no price, duration, hours or address |
| "Contact Nail Up for pricing" → a price word without an amount |
| "minimal line and dot", "a minimum of fuss", "the hour-glass silhouette" → `min` and `hour` only as whole units after a number |
| "a minute detail" → singular `minute` (the adjective) is not counted; only plural `minutes` after a number word |
| "an open-ended design" → `open` not followed by an hours word |
| "Sunday brunch nails", "Saturday sparkle" → a single day name is not a day range |
| "a 16:10 frame", "aspect ratio 4:5" → a ratio is neither an am/pm time nor a time range |
| "1000 by 1250", "1200x1600 artwork", "since 2024", "2 colour swatches", "3 pearls in a row", "one nail repair" → numbers outside a price, duration, hours or address context (image dimensions are never inspected in any case) |
| "2 nails the same way", "the Main Street look", "Street-style chrome" → a street address needs a number, a capitalised name and a capitalised street type together |

**False positives intentionally avoided:** bare digits, number words, years and dimensions; `min` in `minimal`/`minimum`; `hour` in `hour-glass`; adjective `minute`; `open` in `open-ended`; single weekday names; ratios such as `4:5` and `16:10`; lowercase `way`, `st`, `dr` in ordinary sentences; street words without a number; price words without an amount.

**Known limitations (left to manual review):** a single 24-hour time with no range and no "open"/"closed" word (for example "from 10:00"); a duration written without a number or listed number word; an address written without a street number, or entirely in lowercase.

### Static/tooling verification (Requirement 13.12, 13.13)

`npm run typecheck`, `npm run lint`, and `npm test` (which runs `vitest --run`) must all pass with zero errors before any implementation task is marked complete. `npm run build` must complete with all five routes statically rendered: nothing here reads `cookies()`/`headers()`, uses `force-dynamic` or an uncached `fetch`, and the client islands are server-rendered into static HTML. Adding the `/contact` CSP entry to the `headers` config must not change this: it is static configuration that reads no request data, so the build output for `/contact` is expected to remain static, and the implementation phase confirms it from the `npm run build` route listing.

### Manual Browser QA (implementation phase)

jsdom tests **do not** verify real browser focus behaviour (Tab order, the focus ring, whether `inert` blocks focus and clicks), visual reflow, masonry visual order, scroll behaviour, animation timing or screen-reader output. Playwright is out of scope because Requirement 13 does not call for it. The implementation phase MUST therefore perform and record the checks below in a real browser (record date, browser/version, viewport and result for each in the task completion notes or a QA log under `docs/`):

1. **Responsive layouts and overflow** at 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px on all five pages: no horizontal scrolling; Lookbook columns are 1 below 768, 2 from 768 and 3 from 1024.
2. **200% text zoom and reflow** on all five pages: content remains usable, nothing is clipped or overlapping.
3. **Keyboard navigation and visible focus** on all five pages: logical Tab order, a visible focus indicator on every interactive element, filter buttons operable with Enter and Space.
4. **Lookbook visual order versus Tab order** at each column count: Tab and Lightbox next/previous follow the visual column flow; each trigger has a unique name (spot-check with a screen reader or the accessibility tree).
5. **Lightbox in a real browser:** initial focus on Close; Tab and Shift+Tab cannot leave the dialog; the page behind cannot be focused or clicked (`inert` effective); Escape, Close and backdrop close; focus returns to the opening thumbnail; scroll lock holds and is released (including on iOS Safari if available); no stuck scroll lock or inert page after closing, after navigating away while open, and after browser Back.
6. **Reduced-motion behaviour:** with the OS setting on, the Lookbook fade and Lightbox transitions do not animate.
7. **Contact_Form (group of controls) in a real browser.** (a) **JavaScript off:** the Contact section shows only the static explanation, the working WhatsApp and email links and the privacy link, and these links remain available and work. Inspect **only the Contact section** (the element containing the "Message form (demonstration)" heading and its paragraph) in the Elements panel, not the whole document: within that section there is no `input`, `textarea`, `button`, `role="group"` or `<form>` belonging to the Contact interaction. Controls elsewhere on the page, such as the site header, navigation, mobile-menu toggle or footer, are part of the Application_Shell and are out of scope for this check, so their presence is not a failure. The URL stays unchanged. (b) **Before hydration with JavaScript on** (hard reload on a throttled "Slow 3G" plus 6× CPU slowdown profile): the section contains no Contact_Form control until hydration completes; the links remain usable; after hydration the group and controls appear and are interactive. (c) **Buttons and Enter key, after hydration:** clicking "Check message" and pressing Enter in Name or Email, with valid and with invalid input, never changes the URL, adds no `?` or fragment, never reloads the page, and the Network panel (with "Preserve log" on, "All" selected) shows **zero** new requests; the inline errors or the demonstration notice appear; focus lands on the first invalid field. Pressing Shift+Enter (and, where the platform allows, Ctrl+Enter or Cmd+Enter) in Name or Email also runs validation. Pressing Enter in Message inserts a newline and does not validate. **Physical keyboard activation of both buttons:** Tab to "Check message", press Enter, then press Space; Tab to "Clear", press Enter, then press Space; record for each key whether the button activated (validation ran, or the fields cleared), with the browser and version. This is the only verification of real Enter and Space activation; the jsdom tests only show that nothing in the component interferes with it. "Clear" resets everything. **Target size:** in DevTools (box model or computed size) confirm that the Name input, Email input, Message textarea, "Check message" button and "Clear" button each render at least 44 × 44 CSS px at 375 and 1280 px (Requirement 8.7); record the measured sizes. (d) **Real IME composition:** with a real IME (for example Japanese or Chinese Pinyin), type in Name, confirm a composition with Enter, and verify validation is **not** invoked by that confirming Enter and no error appears; then press Enter again outside composition and verify validation runs. Record the browser, OS and IME for each attempt in Safari, Chrome and Firefox where available; if no IME is available, record "real IME check not performed" explicitly. This is the only verification of the `keyCode === 229` assumption. (e) **Keyboard and screen-reader pass of the group:** Tab order is Name, Email, Message, Check message, Clear; the group name is announced when entering it; each label, the "Required" marker, the invalid state and the inline error are announced; the demonstration notice is announced through its status region; the browser's own validation bubble never appears. (f) **Autofill:** record whether the browser offers saved name and email through `autocomplete`. (g) **No hidden controls:** in the Elements panel, confirm the hydrated section contains no `<form>`, `input[type=hidden]`, honeypot-like field or hidden control, and no `submit` event is logged (for example with `monitorEvents(document, "submit")` in the console) during any interaction above. (h) **CSP header delivery and enforcement** (defence in depth only; does not test the safety of the group-and-button architecture). (i) *Header delivered:* against a local production build (`npm run build` then `npm run start`), run `curl -I <origin>/contact` (or DevTools Network, select the document request, Response Headers) and confirm `Content-Security-Policy: form-action 'none'` is present with exactly that value and no other directive. Also check `curl -I <origin>/contact/` and record the redirect target and final response. This is local evidence of the header configuration only. **A Vercel preview deployment may be performed only if the user explicitly authorises that preview deployment**; approving this design, the task plan or any task does not authorise a deployment, a preview environment or any external publication. If the user authorises it, repeat the same `curl -I` checks against the preview origin and record them as Vercel delivery evidence. Otherwise record the result exactly as: `Vercel delivery not checked`. (ii) *Other routes unaffected:* run `curl -I` on `/`, `/services`, `/lookbook`, `/love-notes`, `/about`, `/book`, `/privacy` and a static asset, and confirm none carries a `Content-Security-Policy` header from this change. (iii) *Browser enforcement:* on the real `/contact` page served by the production build with the header, open DevTools and, in the console, insert a throwaway GET form (this simulates a form accidentally added to the page; the real page has none), for example `document.body.insertAdjacentHTML("beforeend", '<form id="csp-probe" method="get" action="/contact?csp-probe=1"><button type="submit">probe</button></form>')`, then click its button (or call `document.getElementById("csp-probe").requestSubmit()`). Expect the console to report a refused form submission citing the `form-action 'none'` directive (typically worded "Refused to send form data to … because it violates the following Content Security Policy directive: "form-action 'none'""), the URL to stay unchanged, no document request in the Network panel, and the page to remain loaded. Remove the probe afterwards. The same probe on `/services` (no header) is expected to navigate, which confirms the header is what blocks it. This procedure uses only the DevTools console and needs no change to the shipped code. (iv) *No violation in normal use:* with the console open and "Preserve log" on, use the Contact_Form with valid input, invalid input, Enter in Name and Email, "Check message" and "Clear", and confirm no CSP violation message and no other console error appears; also activate the WhatsApp, email and Instagram links on `/contact` with the header present and confirm they still work (a link navigation is not a form submission). Record browser names and versions for each step.
8. **No-JavaScript Lookbook:** the complete published gallery is visible; no operable filter or enlarge control appears; the reserved filter-bar gap is acceptable; images load.
9. **Layout shift on hydration:** the Lookbook filter bar does not cause a visible jump. On Contact, the static paragraph is replaced by the group of controls after hydration, which shifts content below it once; observe it at 375 and 1280 px on the throttled profile, accept it if small, and add a `min-height` token to the section if it is visually jarring (decision recorded in the QA log).

---

## Requirements Traceability

| Requirement | Where it is addressed |
| --- | --- |
| 1 Shared page foundations | Components (PageHeader, PageContainer reuse), Accessibility Approach, `tests/public-pages-shell.test.tsx`, `tests/public-pages-tokens.test.ts`, Manual QA 1–3, 6 |
| 2 Typed data models and DAL | Architecture (DAL validation rule), Data Models, Properties 1–4, Error Handling row 1, `tests/content-data-access.test.ts` |
| 3 Services page | Services components, Properties 5–9, Image Loading (`/services`), `tests/services-*.test.tsx` |
| 4 Lookbook layout and filters | Lookbook component boundary, hydration table, Masonry implementation, Properties 10–13, 29, 32, `tests/lookbook-gallery*.test.tsx`, Manual QA 1, 4, 8 |
| 5 Lightbox | Lightbox section, Properties 14–17, 31, `tests/lightbox*.test.tsx`, Manual QA 5, 6 |
| 6 Love Notes | Testimonial schema, Love Notes components, Properties 18–21, `tests/love-notes-*.test.ts*` |
| 7 About | ArtistProfile schema, About components, Properties 22–24, `tests/about-page*.test.tsx`, `tests/artist-profile-content-source.test.ts` |
| 8 Contact | Contact_Form Architecture (accessible group of controls, `type="button"` buttons, one validation action, no `<form>`: 8.7, 8.10, 8.12, 8.13, 8.21–8.24), Keyboard and IME behaviour (8.22), Hydration, no-JavaScript and layout shift (8.25), ContactFormSchema (8.11), Properties 25–27, 33, 34, Network and persistence boundary (8.15–8.18, 12.7), Approved CSP safeguard (defence in depth outside the requirements, traced to 8.16 and 12.7), `tests/contact-csp-header-config.test.ts` (config shape only), `tests/contact-form-properties.test.tsx` (Properties 26, 27, 33, 34), `tests/contact-form-schema.test.ts` (Property 25, 8.11), `tests/contact-form-ssr.test.tsx` (8.10, 8.19, 8.20, 8.21, 8.25), `tests/contact-form-interaction.test.tsx` (8.12–8.18, 8.22–8.24), `tests/contact-form-fields.test.tsx` (8.7 target-size classes for the three fields and both buttons, 8.10, 8.15, 8.21, 8.23, 8.24), `/privacy` link owned by `contact-page-content.tsx` (8.20; verified by `tests/contact-form-ssr.test.tsx`, `tests/contact-page-fallback.test.tsx` and `tests/contact-page-channels.test.tsx`), `tests/contact-form-source-scan.test.ts` (8.16–8.19, 8.21), `tests/contact-page-fallback.test.tsx` (8.1–8.6, 8.20, 8.25), `tests/contact-page-channels.test.tsx` (8.1–8.9, 8.20), Manual QA 7. `tests/contact-form-native-guard.test.tsx` and `tests/contact-form-submit.test.tsx` are removed |
| 9 Images | Image Loading Decision Table, Properties 9, 28, 30, `tests/public-pages-assets.test.ts`, `tests/public-pages-image-loading.test.tsx` |
| 10 Accessibility | Accessibility Approach, Properties 26, 29, 30, 32, Manual QA 2, 3, 5, 6, 7(e) |
| 11 Navigation and integration | Architecture (admin boundary, shell reuse), `tests/public-pages-landmarks.test.tsx`, `tests/public-pages-error-boundary.test.tsx`, existing Homepage tests |
| 12 Security and privacy | Contact_Form Architecture ("Network and persistence boundary": by construction no `<form>`, submit control, `submit` event or navigation mechanism, and no network, storage, logging or telemetry in the component; 12.3, 12.7, 12.8), the retained `/contact` CSP header as defence in depth only (outside the requirements; `tests/contact-csp-header-config.test.ts` checks config shape, not enforcement), Property 27 (`tests/contact-form-properties.test.tsx`), `tests/contact-form-interaction.test.tsx`, `tests/contact-form-source-scan.test.ts`, `tests/public-pages-tokens.test.ts` (no `dangerouslySetInnerHTML`, no credentials), `tests/contact-form-ssr.test.tsx`, Manual QA 7 |
| 13 Quality verification | Testing Strategy (all tables; 13.5 and 13.6 via `tests/contact-form-interaction.test.tsx`, `tests/contact-form-ssr.test.tsx`, `tests/contact-form-fields.test.tsx` and `tests/contact-form-source-scan.test.ts`), Requirement 13.14 section, static/tooling verification; 13.13 (static rendering) is preserved by the `/contact` CSP entry because the `headers` config is static and reads no request data, confirmed by the `npm run build` route listing in the implementation phase; `tests/contact-csp-header-config.test.ts` |

---

## Unresolved Decisions and Risks

1. **G1: `zod` is not a direct dependency.** All schemas and the Contact_Form validation assume it. **Still pending; needs user approval before the tasks phase.** The observed transitive `4.6.7` is not an approval or a verified latest version.
2. **G2: `fast-check` is not installed.** Every Correctness Property assumes it. If declined, work stops and the user decides how to proceed; no substitute test strategy is adopted silently. **Still pending; needs user approval.**
3. **G3: Requirement 13.14 mechanism** (the eslint-comments plugin vs. a scripted check) is an open choice. **Still pending; needs user approval.**
4. **Contact_Form has no honeypot, hidden field or other anti-bot mechanism** (prohibited by Requirement 8.19). A later spec that gives the form a real submission path must revisit this deliberately.
5. **Demonstration content text** (service titles/descriptions, lookbook captions, the demonstration testimonials) is not written in this design. It is the largest remaining content risk and must be reviewed against Requirements 6.11 and 6.16 and the "do not invent" list.
6. **Email validation strictness** is whatever Zod's email validator accepts at install time; Property 25 deliberately uses a generator of valid addresses plus a fixed invalid list instead of re-implementing the grammar.
7. **Lookbook no-JS gap.** Reserving the filter bar's space (invisible, inert) avoids a layout shift for JavaScript users but leaves an empty gap above the gallery for no-JS visitors. Accepted; reviewed in Manual QA 8 and 9.
8. **Multi-column masonry reads column by column.** DOM, focus and Lightbox order agree with each other; a row-by-row reading expectation does not hold. Accepted and justified above; fallback is a plain row-major grid if Manual QA 4 finds it unusable.
9. **Contact architecture: RESOLVED (2026-11-30).** The user explicitly chose Option 2 (drop the semantic `<form>`). The earlier residual-risk acceptance question (old A1) is resolved through this architectural change; no residual native-submission risk is carried forward. Remaining technical points, not decisions: (a) the IME check `isComposing || keyCode === 229` rests on MDN's documented compatibility pattern; Safari's exact behaviour is an assumption, confirmed only by Manual QA 7(d), which is reported as not performed if no IME is available; (b) whether jsdom forwards `isComposing` and `keyCode` from `fireEvent.keyDown` init dictionaries must be confirmed when the interaction test is written (if it does not, the test dispatches a real `KeyboardEvent`); (c) the one-time layout shift when the group replaces the static paragraph after hydration is accepted unless Manual QA 9 finds it jarring; (d) modifier keys do not change the Enter behaviour: any Enter keydown in Name or Email, with or without Shift, Ctrl, Alt or Meta, invokes validation unless the IME guard applies, as Requirement 8.22 states (recorded decision; see "Keyboard and IME behaviour"); (e) real Enter and Space activation of the two buttons is verified only in Manual QA 7(c), because jsdom does not synthesise keyboard activation.
10. **Requirement 5.6 versus navigated item (flagged).** Requirement 5.6 returns focus to the item that opened the Lightbox, so focus goes to the opener even after the visitor navigated to other items. This is implemented as written.
11. **Requirement 2.4 versus validate-all (checked, no conflict).** Requirement 2.4 says each returned record is validated and 2.5 says any failing record raises an error; validating every record before filtering is stricter and consistent with both.
12. **No Playwright/E2E** in this spec. Browser behaviour is covered by the Manual Browser QA section only, so those checks depend on the implementer performing and recording them.
13. **CSP `form-action 'none'` on `/contact`: RESOLVED, APPROVED BY THE USER.** Decided and retained after the Option 2 change: deliver `Content-Security-Policy: form-action 'none'` as an HTTP response header scoped to `/contact` through the `headers` key in `next.config.ts` (see "Approved CSP safeguard"), as defence in depth against an accidentally introduced form. requirements.md contains no CSP requirement; the header is a user-approved safeguard outside the requirements, traced to 8.16 and 12.7. No concrete technical reason against it was found (links, `mailto:` and `wa.me` anchors, the Next.js client router and static rendering are unaffected). This design documents it and does not implement it; the tasks phase adds the `next.config.ts` change, the config-shape test and Manual QA 7(h). Remaining open points, not decisions: (a) delivery on Vercel (including CDN caching) is not verified from Vercel documentation; it is checked with `curl -I` on a preview deployment only if the user explicitly authorises that deployment, and is otherwise recorded as `Vercel delivery not checked`; (b) whether `/contact/` receives the header on its redirect response was not verified, and is not needed for correctness; (c) a later `trailingSlash: true` setting would require re-checking the `source`.
14. **"No network request" (Requirements 8.16, 12.7).** Met by construction: the component contains no form, submit mechanism or network, storage or logging code (see "Network and persistence boundary"). jsdom tests and the source scan prove what they inspect; real-browser behaviour is verified only by Manual QA 7. The design does not defend against script already running in the page or a compromised dependency. Requirements are not edited by this design.

---

## Assumptions Requiring Approval

| # | Assumption | Why it needs approval |
| --- | --- | --- |
| G1 | Install `zod` as a direct runtime dependency, exact version to be verified at install time | New direct dependency; currently only present transitively. **Pending** |
| G2 | Install `fast-check` as a dev dependency for property-based tests, exact version to be verified at install time | New dev dependency; required for every Correctness Property as specified. **Pending** |
| G3 | Install `@eslint-community/eslint-plugin-eslint-comments` (exact version to be verified at install time) and enable its `require-description` rule, as the Requirement 13.14 mechanism, **or**, if declined, implement the scripted check instead | New dev dependency and a config change to `eslint.config.mjs`; the alternative avoids the dependency but needs a custom script |
| A4 | No Contact_Form honeypot, hidden field or other anti-bot mechanism, as Requirement 8.19 requires | Not a judgment call; recorded so a later spec with a real submission path revisits it deliberately |
| A5 | New shared component folder `components/public-pages/` for cross-page primitives and the `useHydrated` hook, parallel to `components/home/` and `components/layout/` | New folder under `components/`; consistent with the per-feature folder convention but not named in a steering file |
| A6 | `lib/content/sources/` subfolder for raw Content_Source records, and `lib/content/lookbook-categories.ts` for the Zod-free category constants | Additive structure beyond the Homepage precedent; rationale in Architecture |
| A7 | The Contact_Form is an accessible group of controls (`role="group"`, `aria-required`, `type="button"` "Check message" and "Clear", one `runValidation` action, Enter handling in Name and Email that ignores modifier keys and applies an IME guard) with no `<form>`, rendered only after hydration; the Lookbook filter and triggers are hydration-gated, as described in their sections. **Decided by the user on 2026-11-30 (Option 2).** | Recorded for traceability; no further approval needed. Open technical points are in Unresolved Decision 9 |
| A8 | **CSP `Content-Security-Policy: form-action 'none'` on `/contact` only, delivered as a response header via `headers()` in `next.config.ts`; no other directive; not a `<meta>` tag. APPROVED BY THE USER (separate decision, retained).** Defence in depth only, outside the requirements. Documented here, not implemented by this design | Requires a `next.config.ts` change in the implementation phase; no new dependency (Unresolved Decision 13) |

---

## Dependencies

| Package | Current state | Version | Status |
| --- | --- | --- | --- |
| `zod` | Present only transitively (observed `4.6.7` in `node_modules`), not a direct dependency | To be verified at install time | **PENDING USER APPROVAL** (G1); not installed |
| `fast-check` | Not installed | To be verified at install time | **PENDING USER APPROVAL** (G2); not installed |
| `@eslint-community/eslint-plugin-eslint-comments` | Not installed | To be verified at install time | **PENDING USER APPROVAL** (G3), or use the scripted-check alternative; not installed |
| `@testing-library/user-event`, `@testing-library/jest-dom` | Not installed | — | Removed from the proposal; no test in this design needs them |
| `@playwright/test` / `playwright` | Not installed | — | Out of scope for this spec |

No package is installed, no `package.json` or lockfile change is made, and no existing dependency version is altered by this design document.
