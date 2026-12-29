# Implementation Plan: Nail Up Homepage & Global Experience

## Overview

This plan converts the approved homepage design (`design.md`) into small, independently verifiable
coding tasks. It builds strictly on the completed **nail-up-foundation** spec and reuses its shell,
Business_Config, `getRoute()`, `PageContainer`, design tokens, button utilities, focus ring,
reduced-motion rule and Vitest setup.

The order is: baseline check → Data_Seam types → `text-link` utility → concept artwork, image
registry and manifest → content module → shared primitives → the eleven sections, added to `/` one
at a time in the required order → page-level tests → responsive and accessibility verification →
documentation → final verification.

`app/(public)/page.tsx` is rewritten in task 7 to render the Hero, and each later section task adds
the next section in Requirement 1.2 order. The home page therefore stays runnable and reviewable
after every task.

**Tests.** Property-based testing does not apply (design: Testing Strategy). The five test files in
the design are **required, not optional**: they are the automated evidence for Requirements 2.6,
4.5–4.8, 8.1, 9.1, 9.4, 10.3 and others.

**Workflow.** Spec → Review → Approve → Build → Verify. Each task is implemented only after the
user asks for it. Each ends with its acceptance check, and then work **stops for review and commit
approval**. Commits stage named files only, never `git add .` or `git add -A`.

Scope guardrails for every task:

- Modify only the files the task names. Foundation files may change only where the design lists
  them: `app/(public)/page.tsx`, `app/globals.css` (the `text-link` utility only),
  `docs/IMAGE_MANIFEST.md` (the marked table only) and `README.md` (a short note).
- No new dependencies. No Client Components. No animation or Motion for React.
- No Supabase, database, booking logic, admin, Playwright or Open Graph work.
- Never fabricate reviews, artist details, client artwork, Instagram posts, prices, durations,
  hours or an address.
- Keep the **Draft process** notice until the owner confirms the booking workflow. Keep **Nail
  Extensions** and **Custom Nail Art** as `"demonstration"` items until the full service menu,
  prices and durations are confirmed.
- All temporary development wording lives in the single exported `TEMPORARY_DEVELOPMENT_COPY`
  block in `lib/content/homepage.ts`.
- Use only the allowed literal values in the design ("Allowed literal values"). No negative
  utilities, no `sm:`, no hex values, no numeric spacing, no inline `style`.
- Requirements 2.5 and 3.2 remain **unmet** (accepted temporary compromise, decision A). No task
  may claim them as met.
- Every task lists the exact commands to run and what to observe.

## Tasks

- [x] 1. Baseline check: confirm the Foundation is green
  - Confirm `git status` shows only the untracked homepage spec and that HEAD equals `origin/master`.
  - Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` from a clean `.next`.
  - Acceptance check: all four commands exit 0; `npm test` reports 5 files and 27 tests passing.
    Record the results as the baseline. No files are changed by this task.
  - _Requirements: 10.1, 10.2, 10.4, 10.5_

- [x] 2. Define the homepage Data_Seam types in `types/homepage.ts`
  - Create `types/homepage.ts` (types only, no runtime code, like `types/business.ts`) with the
    design's interfaces: `ContentImage`, `DecorativeImage`, `HomepageImage`, `DemoNotice`,
    `InternalLink`, `ExternalLink`, the ten section content interfaces (Signature Nail Artistry
    and Client Canvas share `ImageShowcaseContent`, so `HomepageContent` still has eleven fields),
    `ServiceCategoryPreview`, `ProcessStep` and `HomepageContent`. All fields are `readonly`.
  - The types must have **no** field for price, duration, artist name, biography, qualifications,
    awards, experience, portrait, testimonial text, author or rating.
  - `HowItWorksContent.steps` is typed as at least three steps.
  - Acceptance check:
    - `npm run typecheck` and `npm run lint` exit 0.
    - In a throwaway file (deleted afterwards, never committed), confirm that assigning a `price` to
      a `ServiceCategoryPreview` literal and giving `steps` only two items are both type errors.
  - _Requirements: 1.3, 3.3, 3.5, 3.6, 3.7, 9.2, 9.3, 9.4_

- [x] 3. Add the shared `text-link` utility to `app/globals.css`
  - Add the `@utility text-link` block exactly as specified in the design (decision D3), using only
    existing tokens (`--spacing-xs`, `--border-width-hairline`, `--motion-duration`,
    `--motion-ease`). Do not change the `@theme` block, and do not refactor the footer or social
    links.
  - Acceptance check:
    - `npm run lint`, `npm test` (27 passing, including `focus-and-motion.test.ts`) and
      `npm run build` exit 0.
    - `git diff app/globals.css` shows only the new utility block.
  - _Requirements: 4.5, 5.2, 5.3_

- [x] 4. Create the concept artwork, image registry and manifest table
  - [x] 4.1 Author the twelve concept SVGs
    - Create the files listed in the design's asset table under `public/images/hero/` (2),
      `public/images/lookbook/` (7) and `public/images/clients/` (3).
    - Each is original, abstract and visibly non-photographic, follows the SVG content rules
      (root `viewBox`/`width`/`height` equal to its intrinsic size; allowed elements only; no
      script, style, foreignObject, image, use, a, text, event attributes, external or `data:`
      references; brand hex colours only; ≤ 10 KB each, ≤ 80 KB total).
    - Acceptance check: list the files with their sizes and confirm the per-file and total limits.
      Open each SVG in a browser and confirm it renders and does not resemble a photograph or real
      client work.
    - _Requirements: 2.5 (compromise, remains unmet), 3.2 (compromise, remains unmet), 3.8, 3.9, 4.8_
  - [x] 4.2 Create the image registry `lib/content/homepage-images.ts`
    - Export the twelve images as named `ContentImage` objects with `src`, `width`, `height` and
      `alt`. Every alt text begins "Concept artwork:" and describes what the artwork actually
      shows, never a photograph or client work.
    - This file is the only place that holds image paths, sizes and alt text.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0. Each `src` resolves to an
      existing file under `public/`, and each `width`/`height` equals that file's `viewBox`.
    - _Requirements: 2.6, 2.7, 6.5, 8.1, 9.2_
  - [x] 4.3 Add the marked "Homepage concept artwork" table to `docs/IMAGE_MANIFEST.md`
    - Add a new section with the table between `<!-- homepage-concept-artwork:start -->` and
      `<!-- homepage-concept-artwork:end -->`, columns `File | Folder | Intrinsic size | Alt text`,
      one row per registry image, with alt text copied exactly. Do not change existing manifest
      rows. Alt text must not contain `|`.
    - Acceptance check: the table has exactly twelve data rows; `git diff docs/IMAGE_MANIFEST.md`
      shows only the added section.
    - _Requirements: 2.6, 8.1_
  - [x] 4.4 Write `tests/homepage-assets.test.ts`
    - For each registry image, assert:
      - the file exists under `public/`;
      - the root `<svg>` `width`, `height` and `viewBox` match the registry;
      - only allowed elements appear, and no forbidden content appears;
      - every `fill`, `stroke` and `stop-color` value is a brand hex value read from `globals.css`,
        `none` or `url(#id)`;
      - the file is ≤ 10 KB, and all twelve total ≤ 80 KB.
    - Acceptance check: `npm test` passes. Temporarily add a `<script>` element and a non-brand
      colour to one SVG, confirm the test fails with a clear message, then revert.
    - _Requirements: 4.8, 6.5_
  - [x] 4.5 Checkpoint: review the concept artwork and alt text
    - Present the twelve artworks (rendered in a browser) and the twelve alt texts for user review.
      Stop until the user approves or requests changes.
    - _Requirements: 2.5 (compromise, remains unmet), 3.2 (compromise, remains unmet), 8.1_

- [x] 5. Build the homepage content module
  - [x] 5.1 Implement `getHomepageContent()` in `lib/content/homepage.ts`
    - Export `async function getHomepageContent(): Promise<HomepageContent>`, with JSDoc
      documenting it as the Data_Seam that a future Supabase source will replace without changing
      section props.
    - Compose confirmed values **by reference** from `businessConfig` and `getRoute()`:
      `copy.homepageHeadline`, `copy.supportingStatement`, `copy.tagline`, `copy.primaryCta`,
      `copy.secondaryCta`, `copy.communityCta`, `copy.yourArtHeading`, `copy.yourArtSupporting`,
      `facts.name`, `facts.type`, `facts.location`, `facts.bookingRoute`, `facts.instagramUrl`,
      and the paths and labels from `getRoute("/lookbook")`, `"/services"`, `"/your-art"`,
      `"/about"` and `"/love-notes"`.
    - Use the approved wording from the design's "Homepage copy" table exactly, including step 4
      "Get ready to wear your art." and the heading "A Little Nail Inspiration". Build every
      mention of the business name from `facts.name`.
    - Put **all** temporary development wording in one exported `TEMPORARY_DEVELOPMENT_COPY`
      block, with JSDoc stating that it is not approved launch copy and must be replaced before
      launch. This covers:
      - the four "Concept artwork" captions;
      - the "Demonstration" notice and "Details awaiting business confirmation.";
      - the "Draft process" notice;
      - "Artist profile awaiting business confirmation."
    - Mark both service categories `status: "demonstration"`, with no summary.
    - Use the registry images; no image paths in this file.
    - No fetch, environment variable, database or Supabase code.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 1.4, 2.1–2.4, 3.1, 3.3–3.10, 7.4, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_
  - [x] 5.2 Write `tests/homepage-content.test.ts`
    - Assert:
      - every internal href is a Business_Config route path;
      - Hero and CTA strings are identical (`===`) to the Business_Config values, including
        `BOOK YOUR SET`;
      - the Meet The Artist statement contains "awaiting business confirmation";
      - a notice is present while any service category is `"demonstration"`, and both current
        categories are `"demonstration"`;
      - How It Works has at least three steps, one containing the review-before-confirmation
        wording, and its Draft process notice is present;
      - no content string matches the price, duration, rating or instant-confirmation patterns
        (`$`, `CAD`, `\d+ ?min`, `★`, `instant`);
      - every content image's alt text is non-empty and begins "Concept artwork:";
      - the marked manifest table equals the registry (reading only between the markers, exactly
        four cells per row, failing clearly if the markers or cells are wrong);
      - no confirmed Business_Config value appears as a string literal in `components/home/` or
        `lib/content/`;
      - every temporary development string is referenced from `TEMPORARY_DEVELOPMENT_COPY`.
    - Acceptance check: `npm test` passes. Temporarily change one manifest alt text and add a
      `"BOOK YOUR SET"` literal to the content module; confirm each failure names the problem,
      then revert both.
    - _Requirements: 2.6, 3.3, 3.5, 3.6, 3.7, 7.4, 8.1, 9.1, 9.4, 9.5_

- [x] 6. Build the shared homepage primitives in `components/home/`
  - [x] 6.1 `HomeSection` (`home-section.tsx`)
    - Server Component. Renders `<section aria-labelledby={headingId}>`, the band background, the
      optional top rule (`border-t border-espresso/15`), `py-xl md:py-2xl`, and `PageContainer` at
      the given width.
    - Always renders the eyebrow and the required heading with `id={headingId}`. `level` is
      `1 | 2` (default 2); sizes follow the design's heading table.
    - Implements `stacked` and the four split presets (`half`, `wide-lead`, `offset`,
      `narrow-lead`) with the exact column spans, `gap-y-lg md:gap-x-md lg:gap-x-lg` and
      alignment, plus `align="center"`.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 1.3, 1.5, 4.1, 4.3, 4.4, 6.1, 8.2, 8.5_
  - [x] 6.2 `EditorialImage` (`editorial-image.tsx`) and the jsdom risk check
    - Server Component wrapping `next/image`: passes `src`, `width`, `height`; `alt={image.alt}`
      for content images and `alt=""` for decorative images; classes `block w-full h-auto`;
      `loading="preload"` sets `preload`, `"lazy"` relies on the default. Never uses `priority`,
      `fill` or `fetchPriority`.
    - Risk check (design: "Early risk check"): in a throwaway test (deleted afterwards), render one
      lazy and one preloaded `EditorialImage` in jsdom under Vitest and confirm that both render an
      `<img>` with the expected `src` and `alt`, and that only the lazy one has `loading="lazy"`.
      If rendering fails, stop and report. The documented `vi.mock("next/image")` fallback is
      adopted only with user approval.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0; the risk-check result is
      reported.
    - _Requirements: 2.5 (compromise, remains unmet), 2.7, 2.8, 6.4, 6.5, 6.6, 8.1, 8.6_
  - [x] 6.3 `DemoNotice` (`demo-notice.tsx`)
    - Server Component rendering the title (`editorial-label text-xs text-plum`) and sentence
      (`text-xs`) as `<p>`, or as `<figcaption>` when `as="figcaption"`.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 9.5_
  - [x] 6.4 `CtaLink` (`cta-link.tsx`)
    - Server Component wrapping `next/link` for internal routes only, with variants `primary`
      (`button-primary text-sm`), `secondary` (`button-secondary text-sm`) and `text`
      (`text-link`).
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 5.2, 7.2, 7.3, 8.3, 8.4_
  - [x] 6.5 Write `tests/homepage-tokens.test.ts`
    - Scan `components/home/` and `app/(public)/page.tsx` against the design's allowed-literal
      list. Reject:
      - hex, `rgb(` and `hsl(` values;
      - numeric spacing utilities and negative utilities;
      - arbitrary values that are not `var(--…)`;
      - opacity modifiers other than `border-espresso/15`;
      - `sm:` prefixes and `style=` attributes.
    - Explicitly permit the structural utilities in the allowed list, so they produce no false
      positives.
    - Acceptance check: `npm test` passes on the primitives. Temporarily add `p-4`, `-left-md` and
      `#ffffff` to a primitive, confirm three failures with file names, then revert.
    - _Requirements: 4.5, 4.6, 4.7, 4.8, 6.1_

- [x] 7. Build the Hero and rewrite the home page
  - [x] 7.1 `HeroSection` (`hero-section.tsx`)
    - Uses `HomeSection` with `level={1}`, the `half` split, band ivory, width `wide` and heading
      id `home-hero-heading`.
    - Lead column: eyebrow, headline, supporting statement, then the CTA row
      (`mt-lg flex flex-wrap gap-sm`) with the primary and secondary `CtaLink`s.
    - Second column: a `<figure>` with the image wrapper (`relative md:pl-xl xl:pl-2xl`), the main
      image (preloaded) and the accent image (`absolute left-0 bottom-lg w-2/5 hidden md:block`,
      lazy), then the "Concept artwork" `DemoNotice` figcaption (`mt-sm md:pl-xl xl:pl-2xl`).
    - No negative offsets.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5 (compromise, remains unmet), 2.6, 2.7, 2.8, 4.1, 4.2, 6.3, 8.2_
  - [x] 7.2 Rewrite `app/(public)/page.tsx` to render the Hero
    - Make `HomePage` an async Server Component that awaits `getHomepageContent()` and renders
      `<HeroSection content={content.hero} />`. Keep `export const metadata = homeMetadata;`
      unchanged. Render no `<main>`, header, navigation or footer.
    - Acceptance check:
      - `npm run build` exits 0;
      - `npm run start` serves `/` with the Hero inside the Foundation shell, and the page source
        contains one `<link rel="preload">` for `concept-hero-main.svg`;
      - the title is "Nail Up | Nails, but make them art.";
      - every other public route still returns 200.
    - _Requirements: 1.1, 1.6, 7.1, 7.5, 8.5_
  - [x] 7.3 Write `tests/hero-section.test.tsx`
    - Render `HeroSection` with the real Hero content and assert:
      - the h1 equals `businessConfig.copy.homepageHeadline`;
      - the link named `businessConfig.copy.primaryCta` has `href="/book"`;
      - the link named `businessConfig.copy.secondaryCta` has `href="/lookbook"`;
      - the main image has its registry alt text and no `loading="lazy"`;
      - the `<figure>` has a `<figcaption>` containing "Concept artwork".
    - Acceptance check: `npm test` passes. Temporarily point the primary CTA at `/lookbook`,
      confirm the test fails, then revert.
    - _Requirements: 2.1, 2.3, 2.4, 2.6, 2.8, 7.2, 7.3, 10.3_

- [x] 8. Build sections 2–6 and add each to the home page in order
  - Each sub-task creates one Server Component in `components/home/`, adds it to `page.tsx` directly
    after the previous section, and follows the design's section specification, heading table and
    copy table exactly.
  - Shared acceptance check for every sub-task:
    - `npm run typecheck`, `npm run lint` and `npm test` exit 0 (the token test covers the new
      file);
    - `/` shows the new section in the correct position at 375 px and 1280 px in a browser.
  - [x] 8.1 `BrandIntroSection`: cream band, `content` width, `wide-lead` split, display h2
    `copy.tagline`, facts list with the `lg:` rule. No paragraph.
    - _Requirements: 1.2, 3.1, 4.1, 9.1_
  - [x] 8.2 `SignatureArtistrySection`: ivory band, `wide` width, three concept artworks in the
    12-column large-format grid (A `md:col-span-7`; B and C stacked in `md:col-span-5`, C with
    `md:mt-xl`), "Concept artwork" figcaption, and a text `CtaLink` to `/lookbook`.
    - _Requirements: 1.2, 3.2 (compromise, remains unmet), 4.1, 4.2, 6.4, 6.6, 8.1_
  - [x] 8.3 `FeaturedServicesSection`: cream band, `content` width, Demonstration notice,
    `<ul>` of the two demonstration categories (numeral, h3 name, pending line), 2-column grid at
    `md:`, and a text `CtaLink` to `/services`. No price or duration anywhere.
    - _Requirements: 1.2, 3.3, 9.4, 9.5_
  - [x] 8.4 `YourArtSection`: blush band, `content` width, `offset` split, h2
    `copy.yourArtHeading`, `copy.yourArtSupporting`, and a primary `CtaLink` (`copy.communityCta`)
    to `/your-art`.
    - _Requirements: 1.2, 3.4, 4.1, 9.1_
  - [x] 8.5 `HowItWorksSection`: ivory band, `content` width, Draft process notice, `<ol>` of the
    four approved steps (aria-hidden numeral, h3 title, sentence) in a 1 / 2 / 4-column grid.
    - _Requirements: 1.2, 3.5, 9.5_

- [x] 9. Build sections 7–11 and add each to the home page in order
  - Same pattern and shared acceptance check as task 8.
  - [x] 9.1 `MeetTheArtistSection`: cream band, `content` width, `narrow-lead` split, the temporary
    statement "Artist profile awaiting business confirmation." from `TEMPORARY_DEVELOPMENT_COPY`,
    the studio facts, and a text `CtaLink` to `/about`. No artist details of any kind.
    - _Requirements: 1.2, 3.6, 9.4_
  - [x] 9.2 `LoveNotesSection`: ivory band, `narrow` width, centred, h2 from
    `getRoute("/love-notes").label`, the invitation panel (`border-hairline rounded-sm p-lg md:p-xl`)
    and a text `CtaLink` to `/love-notes`. No testimonials, names, quotes or ratings.
    - _Requirements: 1.2, 1.4, 3.7, 9.4_
  - [x] 9.3 `ClientCanvasSection`: ivory band with the top rule, `wide` width, three concept
    artworks (`grid-cols-2`, first spans both columns; `md:grid-cols-3`, second with `md:mt-lg`),
    the "Concept artwork" figcaption with its "Not client work" sentence
    (`TEMPORARY_DEVELOPMENT_COPY.clientCanvasCaption`), and a secondary `CtaLink` (`copy.communityCta`) to
    `/your-art`.
    - _Requirements: 1.2, 3.8, 6.6, 8.1, 9.5_
  - [x] 9.4 `InstagramShowcaseSection`: cream band, `wide` width, h2 "A Little Nail Inspiration",
    four concept tiles (`grid-cols-2 md:grid-cols-4`) that are not links, the "Concept artwork"
    figcaption with its "Not Instagram posts" sentence
    (`TEMPORARY_DEVELOPMENT_COPY.instagramShowcaseCaption`), and the plain external `<a>` exactly as in the design: `href={facts.instagramUrl}`,
    `target="_blank"`, `rel="noopener noreferrer"`, `aria-label` = visible text + " (opens in a new
    tab)", class `button-secondary text-sm`.
    - _Requirements: 1.2, 3.9, 8.4, 9.5_
  - [x] 9.5 `BookingCtaSection`: champagne band, `narrow` width, centred, display h2 "Ready for Your
    Next Set?", and a primary `CtaLink` (`copy.primaryCta`) to `facts.bookingRoute`.
    - _Requirements: 1.2, 3.10, 7.2_

- [x] 10. Write `tests/home-page.test.tsx`
  - Await the `HomePage` Server Component, render its output and assert:
    - eleven `<section>` regions in the exact Requirement 1.2 order (by heading text);
    - each section's `aria-labelledby` points to a heading inside that section;
    - exactly one h1;
    - no `main`, `banner`, `navigation` or `contentinfo` role inside the output;
    - every section has visible text;
    - exactly one image is non-lazy, and every other image has `loading="lazy"`;
    - every `<figure>` containing an image has a `<figcaption>` containing "Concept artwork";
    - the Instagram anchor has `href` equal to `facts.instagramUrl`, `target="_blank"`, `rel`
      containing `noopener` and `noreferrer`, and an accessible name that starts with its visible
      text and contains "opens in a new tab".
  - Acceptance check: `npm test` passes. Temporarily swap two sections in `page.tsx`, confirm the
    order assertion fails, then revert.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 3.9, 6.6, 7.2, 8.2, 8.5, 9.5_

- [x] 11. Checkpoint: all automated checks pass
  - Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`.
  - Acceptance check: all four exit 0; `npm test` reports the 27 Foundation tests plus the five
    homepage test files passing. Ask the user if questions arise before browser verification.
  - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_

- [x] 12. Responsive verification at all eight Viewport_Set widths
  - Using a headless Edge probe over CDP against `npm run start` (not committed, as in Foundation
    Tasks 16–17), load `/` at 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px and check:
    - `scrollWidth <= clientWidth` (no horizontal scroll);
    - no interactive element overlaps another or extends beyond the viewport;
    - the Hero accent's bounding box lies inside the hero image wrapper and intersects no text or
      CTA;
    - the longest CTA ("SHARE YOUR NAIL INSPIRATION") fits without clipping at 375 px; if not,
      apply the design's `text-xs` below `md:` fallback to that CTA and re-run;
    - each section uses its specified column layout at each range;
    - cumulative layout shift from images is zero.
  - Also confirm visually that the page reads as editorial (asymmetric layouts, large-format
    image) and that every concept artwork is clearly labelled.
  - Acceptance check: report results per width; zero failures (or each failure fixed within the
    design and re-verified). The 768 px header nav wrap is Foundation behaviour and is reported
    only.
  - _Requirements: 4.1, 4.2, 6.1, 6.2, 6.3, 6.4, 6.5, 6.7_

- [x] 13. Accessibility, motion and loading verification
  - In the browser probe and by manual keyboard check, confirm:
    - Tab reaches every homepage link in visual order, each with the visible Foundation focus
      ring; Enter on each link navigates to the same destination as a click;
    - the heading outline is one h1, then h2s in section order, with h3s only inside Featured
      Services and How It Works;
    - one `main` landmark (the Foundation's), and every section is a named region;
    - every image has the registry alt text, and no image is mistaken for real work (captions
      present);
    - with emulated `prefers-reduced-motion: reduce`, link and button `transition-duration`
      computes to `0s`;
    - the hero main image is fetched from the preload link, and every other image is lazy;
    - text contrast and the focus ring match the design's measured ratios on every band.
  - Acceptance check: report each item as pass or fail with evidence; fix failures within the
    design and re-verify. Do not claim screen-reader testing unless one was used.
  - _Requirements: 2.8, 5.2, 5.3, 5.4, 5.5, 6.6, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6_

- [x] 14. Update documentation
  - Add a short README note on `components/home/`, `lib/content/`, `types/homepage.ts`, the
    concept artwork, and `TEMPORARY_DEVELOPMENT_COPY` (not launch copy).
  - Confirm that `docs/ASSUMPTIONS.md` still matches the implementation: the concept-artwork
    compromise (Requirements 2.5 and 3.2 unmet) and the temporary development copy list.
  - Acceptance check: `git diff README.md` shows only the added note; every file and identifier
    named in the README exists.
  - _Requirements: 9.2_

- [x] 15. Final verification and scope review
  - From a clean `.next`, run `npm run typecheck`, `npm run lint`, `npm test` and
    `npm run build`.
  - Confirm with `git status` and `git diff --stat`:
    - changed Foundation files are limited to `app/(public)/page.tsx`, `app/globals.css`
      (`text-link` only), `docs/IMAGE_MANIFEST.md` (marked table only) and `README.md`;
    - new files are limited to those listed in the design's "Proposed files";
    - no dependency, configuration, steering, requirements or Foundation spec file changed;
    - `git diff --check` passes.
  - Confirm that Requirements 2.5 and 3.2 are reported as unmet (accepted compromise), and that no
    fabricated review, artist detail, client artwork, Instagram post, price or duration exists.
  - Acceptance check: all four commands exit 0. Report the results and the traceability below,
    then stop for commit approval.
  - _Requirements: 1.1–1.6, 7.1, 7.5, 9.6, 10.1, 10.2, 10.3, 10.4, 10.5_

## Requirements Coverage

| Requirement | Tasks |
|---|---|
| 1.1–1.6 Composition and order | 6.1, 7.2, 8.x, 9.x, 10, 15 |
| 2.1–2.4 Hero copy and CTAs | 5.1, 7.1, 7.3 |
| 2.5 Hero photograph | 4.1, 6.2, 7.1: **unmet, accepted temporary compromise (decision A)** |
| 2.6–2.8 Hero alt text, dimensions, preload | 4.2, 4.3, 6.2, 7.1, 7.3, 13 |
| 3.1, 3.3–3.10 Sections | 5.1, 5.2, 8.1–8.5, 9.1–9.5 |
| 3.2 Artistry showcase | 4.1, 8.2: **unmet, accepted temporary compromise (decision A)** |
| 4.1–4.9 Visual design and tokens | 3, 4.4, 6.1, 6.5, 8.x, 12 (4.9: not triggered) |
| 5.1–5.5 Motion and interaction | 3, 6.4, 13 (5.1: not triggered, no animation) |
| 6.1–6.7 Responsive and images | 6.1, 6.2, 6.5, 12, 13 |
| 7.1–7.5 Routing and CTAs | 5.1, 6.4, 7.2, 7.3, 9.5, 15 |
| 8.1–8.6 Accessibility | 4.2, 4.3, 6.1, 6.2, 9.4, 10, 13 (8.6: rule only, no decorative image) |
| 9.1–9.6 Content integrity and Data_Seam | 2, 5.1, 5.2, 6.3, 8.3, 9.1–9.4, 15 |
| 10.1–10.5 Verification | 1, 7.3, 11, 15 |

## Notes

- The homepage spec files (`requirements.md`, `.config.kiro`, `design.md`, `tasks.md`) are still
  untracked. Committing them before task 1 is the user's decision.
- Throwaway files used in acceptance checks (tasks 2 and 6.2) are deleted before the task ends and
  are never committed. Deliberate failures introduced to prove a test works are always reverted.
- Browser probes live outside the repository, as in the Foundation, and are not committed.
- If any task reveals a conflict with the design or requirements, stop and report it rather than
  changing the design silently.
