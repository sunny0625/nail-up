# Implementation Plan: Nail Up Public Pages (Services, Lookbook, Love Notes, About, Contact)

## Overview

This plan converts the approved `design.md` of **Feature Spec 03, nail-up-public-pages**, into small, ordered, independently reviewable coding tasks. It builds on **nail-up-foundation** and **nail-up-homepage** and reuses their shell, `businessConfig`, `getRoute()`, `PageContainer`, `CtaLink`, `DemoNotice`, design tokens, image registry (`lib/content/homepage-images.ts`), Vitest setup and conventions. Design section names and Property numbers are cited in each task; test file names are exactly those in the design.

**Order.** Baseline inspection and recording, then three dependency approval gates, then non-gated building blocks, then Zod schemas, content sources and the Data_Access_Layer, then the Requirement 13.14 mechanism, then one page group at a time (Services, Lookbook with Lightbox, Love Notes, About, Contact with the CSP header), then cross-cutting tests and regression checks, static-build verification, real-browser QA, docs and a final verification. Each page replaces its `PlaceholderPage` call site, so the site stays runnable after each task.

**Contact architecture is already decided.** On 2026-11-30 the user explicitly chose **Option 2** for the earlier Contact question (historically "A1"): drop the semantic HTML `<form>`. The Contact_Form is an accessible group of controls (`role="group"`, three labelled fields, two native `type="button"` buttons "Check message" and "Clear", one shared validation action), rendered only after hydration, with no `<form>`, no submit control and no submit event (design: "Contact_Form Architecture"; Requirement 8 criteria 21 to 25). This is a resolved architectural decision, not a gate and not a question for the user. The separately approved `/contact` CSP response header (`form-action 'none'`) is retained as defence in depth outside the requirements. Neither blocks any task.

**Why the gates come first.** `zod` (G1) is needed by every content schema, the Data_Access_Layer and the Contact_Form validation, so G1 sits immediately after the baseline task. Work that genuinely has no Zod import and no import from `lib/validation/*` or `types/content.ts` (the Zod-free `lookbook-categories.ts`, the price and duration formatters, the shared primitives and `useHydrated`, `PriceDisplay`/`DurationDisplay`, `contact-channels.tsx` and the `/contact` CSP header entry) is not gated by G1 and shares the early waves. Any task that consumes an inferred type (even with `import type`) from `lib/validation/*` or `types/content.ts` needs that schema module to exist, so it is **blocked by the schema task (task 6.x) and therefore by G1**. Property-based tests need `fast-check` (G2) and are **blocked until G2 is approved**. They are never replaced silently by example tests. Example-based tests that the design lists separately proceed with Vitest once the code they test exists.

**Conventions followed from the existing specs.** Checkbox tasks, decimal sub-tasks, acceptance checks stating exact commands, `_Requirements:_` lines, checkpoint tasks, and a Requirements Coverage table. The existing specs keep their test tasks **required** (not marked `*`), so all test and property-test sub-tasks here are required. Sub-tasks are executed one at a time, each followed by a stop for the user's go-ahead (first guardrail below). Work also stops for review and commit approval after each checkpoint. Commits happen only after the user approves them at a checkpoint and stage named files only, never `git add .` or `git add -A`.

### Gate legend and blocking semantics

| Gate | Item | Decision owner | Blocks |
|---|---|---|---|
| G1 (task 2) | `zod` as a direct runtime dependency | User | Every task that imports Zod or imports a type inferred from `lib/validation/*` / `types/content.ts`: tasks 6, 7, 10.2 to 10.9, 12.1 to 12.17, 14, 15, 17.1, 17.2, 17.4 to 17.10, 17.12 to 17.16, 19.1, 19.2, 19.3, 19.4 to 19.8, and everything sequenced after them |
| G2 (task 3) | `fast-check` as a dev dependency | User | Every Property test sub-task (Properties 1 to 34; 6.6 to 6.8, 7.5, 10.5 to 10.8, 12.7 to 12.16, 12.18, 14.4 to 14.7, 15.4 to 15.6, 17.2, 17.12 to 17.15, 19.4 to 19.7) |
| G3 (task 4) | Requirement 13.14 mechanism: `@eslint-community/eslint-plugin-eslint-comments` with `require-description`, or the scripted-check alternative | User picks one | Task 8, and the 13.14 confirmation in tasks 9 and 23 |

Non-gate record (informational, blocks nothing): (1) the Contact architecture decision, Option 2 (no semantic `<form>`), was made by the user on 2026-11-30 and is already reflected in the requirements and design; (2) the `/contact` CSP header `Content-Security-Policy: form-action 'none'` was separately approved by the user as defence in depth.

Gate-blocking semantics (authoritative):

- A task marked **Blocked by X** MUST NOT start until gate X is decided and its approval is recorded in that gate task's notes. If a gate is declined, every task it blocks stays blocked and the work stops for the user's direction. Nothing is substituted silently.
- The Task Dependency Graph places every blocked task in a wave **strictly after** the wave of each gate and prerequisite it depends on. Waves are a conservative ordering, not permission to parallelise: sub-tasks are always executed one at a time with a stop for the user's go-ahead after each (see the first guardrail). The "Blocked by" line on each task is the authoritative dependency list, and a task may not start before all listed gates are cleared and every earlier wave has completed.
- Tasks with no gate in their "Blocked by" line are: 1 (wave 0); 5.1, 5.2 and 5.3 (wave 1, the same wave as the gate tasks 2, 3 and 4, because they need no gate); 10.1 (wave 9, after checkpoint 9); 17.3 and 17.11 (wave 36, after checkpoint 16). Having no gate does not let a task run early or concurrently: it still follows the wave order and the one-sub-task-at-a-time rule.
- Gates G1, G2 and G3 are never weakened, merged or skipped.

Scope guardrails for every task:

- **Execute one sub-task at a time and stop after each for the user's go-ahead. Waves show order, not permission to parallelise.** This is mandatory. Several tasks in the same wave of the Task Dependency Graph only means none depends on another; they are still executed one at a time, in the listed order, each followed by a stop for the user's go-ahead. Approving this plan, a gate or a checkpoint never authorises running more than one sub-task without stopping.
- **No deployment without explicit authorisation.** Approving this specification or any task does not authorise a Vercel deployment, a preview environment or any external publication. A Vercel preview deployment is performed only if the user explicitly authorises that preview deployment; otherwise the result is recorded exactly as `Vercel delivery not checked`. No staging, committing, pushing, resetting, stashing or discarding happens without the user's explicit approval at a checkpoint.
- Modify only the files the task names. Existing Foundation and Homepage files may change only where the design lists them: the five `app/(public)/<route>/page.tsx` files, `next.config.ts` (the `/contact` `headers()` entry only), `docs/IMAGE_MANIFEST.md`, `docs/ASSUMPTIONS.md`, `docs/ROADMAP.md` and `README.md` (a short note), and `eslint.config.mjs` plus `package.json` only through gates G1 to G3.
- **Pre-existing work is protected.** Do not discard, reset, stash, stage or commit any pre-existing uncommitted work. Unrelated uncommitted changes recorded in the Baseline Record must be left alone and must never be included in this spec's commits.
- No Supabase, booking logic, artwork upload, admin or contact backend. No Server Actions, API routes, email, Playwright or Motion for React.
- Client Components exist only in `components/lookbook/lookbook-gallery.tsx` (the single island; its helper modules are imported by it) and `components/contact/contact-form.tsx`, besides the existing layout files.
- Never fabricate prices, durations, address, hours, artist details, reviews or genuine testimonials. All content is demonstration content, visibly labelled. Demonstration testimonials use the attribution `Demonstration Client` and carry no photograph. No new photography is created; only images already registered in `lib/content/homepage-images.ts` are reused, and any need for a new image stops for user review.
- No deprecated `priority` prop. `preload` appears in exactly one place: the About artist photograph, only when `photo` is present.
- The Contact_Form architecture (hydration-gated accessible `role="group"` of controls named by `aria-labelledby` to the visible `h2` `contact-message-heading`; no HTML `<form>`, no `type="submit"`, no `onSubmit`, no `required` or `maxLength` attribute; visible "Required" markers plus `aria-required="true"`; native `type="button"` "Check message" and "Clear" with no custom key handlers; one shared `runValidation`; Enter handling on Name and Email only with the IME guard; Message textarea has no `onKeyDown`; no honeypot, hidden field or other anti-bot mechanism; no network, storage, logging or telemetry; static no-JavaScript fallback with WhatsApp, email and privacy links) and the `/contact` CSP header decision must not be altered by any task.
- **Do not claim that jsdom tests or the source scan prove real-browser network or keyboard behaviour.** They prove only what they inspect. Real-browser network, Enter and Space activation, IME and CSP behaviour are checked in Manual QA 7 (task 21.3).
- jsdom tests are **not** substitutes for the Manual Browser QA in task 21.
- If a task reveals a conflict with the design or requirements, stop and report it. Do not change the design silently.
- Every task ends by running the relevant commands among `npm run typecheck`, `npm run lint`, `npm test` and, where stated, `npm run build`.

## Tasks

- [ ] 1. Baseline check, inspection and Baseline Record
  - **Blocked by:** none. Read-only inspection. Task 1 changes no application, test, config, doc or package file.
  - Run `git rev-parse HEAD`, `git status --porcelain --untracked-files=all` and `git diff --stat`, and record the output verbatim in the **Baseline Record** section at the end of this file (the record lives in this spec file, not in application source, and no new file is created by task 1; a summary is copied into `docs/PUBLIC_PAGES_QA.md` in task 21.4). Confirm HEAD is the design's inspected commit (`4e83168`) or later and note any difference.
  - Record the baseline state of every file or directory that task 19.8 compares: `app/(public)/page.tsx`, `components/home/*`, `components/layout/*`, `lib/content/homepage.ts`, `lib/content/homepage-images.ts`, `lib/config/*`, `app/layout.tsx`, `app/(public)/layout.tsx`, `app/(public)/error.tsx`, `app/error.tsx`, `app/globals.css`, any `app/admin/**` files (record "none" if absent), `next.config.ts`, `package.json`, `package-lock.json`, `eslint.config.mjs`, and the existing `tests/*`. For each, record whether it is tracked, modified or untracked in the working tree, its last-commit hash (`git log -1 --format=%h -- <path>`) and its working-tree content hash (`git hash-object <file>`), so that task 19.8 can detect any change made after the baseline whether or not the tree was clean.
  - Record which of the baseline changes are unrelated pre-existing uncommitted work. State in the record that none of it is to be discarded, reset, stashed, staged or committed by this plan.
  - Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` from a clean `.next` and record exit codes and the test file and test counts as the test baseline.
  - Record that `package.json` has no direct `zod`, `fast-check` or ESLint-comments dependency, that `tests/` contains the existing Foundation and Homepage test files, and that `eslint.config.mjs` and `next.config.ts` carry no custom rule or header. Record the existing `trailingSlash` setting in `next.config.ts` exactly as found (its literal value, or "not set" if the key is absent) in the Baseline Record; task 17.11 must preserve that exact setting. Re-read the installed Next.js docs named in the design (`image.md`, `headers.md`, `trailingSlash.md`) before any image or header work.
  - Acceptance check: all four commands exit 0 (or any pre-existing failure is recorded as baseline and reported to the user before continuing). The only file edited is this `tasks.md` (the Baseline Record section). No git state changes.
  - _Requirements: 13.12, 13.13_

- [ ] 2. GATE G1 — STOP — user approval required: install `zod` as a direct dependency
  - Present the request to the user (design: Assumptions G1, Dependencies). Do nothing until the user approves. Do not choose on the user's behalf.
  - After approval: look up the latest stable `zod` in the registry and official docs, install it pinned to that exact version (no caret), and record the version in the task notes. Do not change any other dependency.
  - Note: the design requires `.trim().min()` ordering and `z.string().trim().pipe(z.email(...))` to be confirmed by tests (done in tasks 6.1 and 17.1).
  - Acceptance check: `npm ls zod` shows the direct pinned version; `npm run typecheck`, `npm run lint` and `npm test` still pass; `git diff` shows only `package.json` and the lockfile (compared against the Baseline Record).
  - **Blocks (Blocked by G1):** 6, 7, 10.2 to 10.9, 12, 14, 15, 17.1, 17.2, 17.4 to 17.10, 17.12 to 17.16, 19.1 to 19.8 and everything sequenced after them.
  - **Task notes (G1 decision):** G1 was approved by the user on 2026-12-12. `zod@4.6.7` was installed as an exact-pinned direct production dependency (`npm install zod@4.6.7 --save-exact`); 4.6.7 was the latest stable `zod` on the registry at install time. Only `package.json` and `package-lock.json` changed.
  - _Requirements: 2.1, 8.11_

- [ ] 3. GATE G2 — STOP — user approval required: install `fast-check` as a dev dependency
  - Present the request (design: Assumptions G2). Do nothing until the user approves.
  - After approval: install the latest stable `fast-check` pinned to the exact version verified at that time and record it.
  - If the user declines, the Property sub-tasks are not converted silently. Report the loss of generated coverage and ask how to proceed.
  - Acceptance check: `npm ls fast-check` shows the pinned dev dependency; `npm test` still passes; `git diff` shows only `package.json` and the lockfile.
  - **Blocks (Blocked by G2):** every Property test sub-task: 6.6, 6.7, 6.8, 7.5, 10.5, 10.6, 10.7, 10.8, 12.7 to 12.16, 12.18, 14.4 to 14.7, 15.4 to 15.6, 17.2, 17.12 to 17.15, 19.4 to 19.7.
  - **Task notes (G2 decision):** G2 was approved by the user on 2026-12-12. `fast-check@4.11.0` was installed as an exact-pinned dev dependency (`npm install fast-check@4.11.0 --save-dev --save-exact`); 4.11.0 was the latest stable `fast-check` on the registry at install time. Its required transitive dependency `pure-rand` was added as `pure-rand@8.4.2` (resolved from `^8.0.0`). Only `package.json` and `package-lock.json` changed.
  - _Requirements: 13.1, 13.2_

- [ ] 4. GATE G3 — STOP — user approval required: choose the Requirement 13.14 mechanism
  - Present both options (design: Requirement 13.14 section, Assumptions G3): (a) `@eslint-community/eslint-plugin-eslint-comments` with `require-description` (recommended by the design, one new dev dependency), or (b) a scripted check under `scripts/` wired into `npm run lint` or a `check:any` script (no new dependency). The user picks one. Do nothing until then.
  - After approval of (a): verify the package and its latest stable version in the registry and official docs, install it pinned, and record the version. For (b), no install.
  - Acceptance check: the choice and any version are recorded. For (a), `git diff` shows only `package.json` and the lockfile.
  - **Blocks (Blocked by G3):** task 8, and the 13.14 confirmation in tasks 9 and 23.
  - **Task notes (G3 decision):** G3 was approved by the user on 2026-12-12. The user chose option (a), the ESLint comments plugin, rather than the custom scripted check (b). `@eslint-community/eslint-plugin-eslint-comments@4.8.1` was installed as an exact-pinned dev dependency (`npm install @eslint-community/eslint-plugin-eslint-comments@4.8.1 --save-dev --save-exact`); 4.8.1 was the latest stable version on the registry at install time. Its required dependencies resolved to `escape-string-regexp@4.0.0`, reused from the existing tree, and `ignore@7.0.17`, newly added and nested under the plugin. The rule to be enabled in task 8 is `@eslint-community/eslint-comments/require-description`. It is not configured yet, and `eslint.config.mjs` is unchanged. Only `package.json` and `package-lock.json` changed.
  - _Requirements: 13.14_

- [ ] 5. Non-gated building blocks (no Zod and no `lib/validation/*` or `types/content.ts` import; may proceed while gates are pending)
  - [x] 5.1 Create `lib/content/lookbook-categories.ts`
    - **Blocked by:** none (Zod-free constants).
    - Export `LOOKBOOK_CATEGORIES` (`["french","chrome","aura","minimal","bridal","bold","3d-art","custom","seasonal"] as const`, in that order) and `LOOKBOOK_CATEGORY_LABELS` (French, Chrome, Aura, Minimal, Bridal, Bold, 3D Art, Custom, Seasonal). Plain constants, no Zod import (design: Lookbook page, Data Models). Export a `LookbookCategoryValue` type derived from the constant.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 4.3, 2.3_
  - [x] 5.2 Create the formatters and the Price_Enquiry_Message text constant, and write their example tests
    - **Blocked by:** none (no Zod).
    - Create `lib/formatting/price.ts` (CAD cents to `Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" })` of `cents / 100`) and `lib/formatting/duration.ts` (integer minutes to hours and minutes, hours omitted when zero).
    - **Price_Enquiry_Message is defined as two separate pieces.** (1) The message **text** is a single exported string constant `PRICE_ENQUIRY_MESSAGE` in `lib/formatting/price.ts`. Neither `requirements.md` (Requirement 3.8) nor `design.md` (Property 7) fixes exact wording; they require only that it tells the visitor to contact Nail Up for pricing, contains the word "contact", and carries a link to `/contact`. The constant is therefore `"Contact Nail Up for pricing."` (Canadian English, no price, no figure), recorded as an assumption for review. (2) The clickable **destination** is NOT stored in or derived by the formatter module. The component that renders the message (task 10.1) takes the destination from `getRoute("/contact").path`. The formatters stay pure and contain no route string.
    - The shared Awaiting_Confirmation wording constant (exact text "Awaiting business confirmation") lives in one module used by `AwaitingConfirmation` and the duration fallback.
    - Write `tests/formatters.test.ts`: price examples for 0, 1, 9999, 12500 cents; duration examples for 30, 60, 90, 125 minutes; `PRICE_ENQUIRY_MESSAGE` is a non-empty string containing "contact" (case-insensitive), contains no digit or currency symbol, and the module exports no route or href.
    - Acceptance check: `npm test` passes; `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 3.3, 3.4, 3.5, 3.6, 3.8, 3.9, 13.3_
  - [x] 5.3 Create the shared primitives in `components/public-pages/` and write `tests/public-pages-primitives.test.tsx`
    - **Blocked by:** none. The primitives take plain props typed locally (or reuse the existing `types/homepage.ts` image types). They MUST NOT import `lib/validation/*`, `types/content.ts` or Zod, so they are not blocked by G1.
    - `PageHeader` (eyebrow, `h1`, optional intro; reuses homepage editorial patterns), `AwaitingConfirmation` (fixed text, visual treatment not colour-only), `DemonstrationLabel` (visible "Demonstration" using `editorial-label`), `AspectFrame` (aspect-ratio box around `next/image` that reserves layout space and renders the "Concept artwork" caption for concept images), and `use-hydrated.ts` (`useSyncExternalStore(subscribe, () => true, () => false)`, no `useEffect`, no `window`). Reuse `PageContainer`, `CtaLink` and `DemoNotice`; do not copy them.
    - Tests: `PageHeader` renders one `h1`; `AwaitingConfirmation` text is exact; `useHydrated` returns `false` under `renderToString` and `true` under a plain RTL `render`; no Client directive on the Server primitives.
    - Acceptance check: `npm test`, `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 1.1, 1.3, 1.6, 3.6, 7.3, 9.5, 10.5, 10.8_

- [ ] 6. Content schemas and inferred types (Blocked by G1)
  - [x] 6.1 Create `lib/validation/shared.ts` and `types/content.ts`
    - **Blocked by:** G1 (task 2).
    - Export `NonBlankString`, `PriceCents`, `DurationMinutes`, `ContentImageSchema` (mirrors the homepage `ContentImage`/`DecorativeImage` shape with the `kind` discriminant, JSON-safe), and re-export inferred types from `types/content.ts` as type aliases only (no runtime code).
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0; a throwaway check (deleted afterwards) shows that a blank string and a negative price are rejected.
    - _Requirements: 2.1, 2.9, 3.9_
  - [x] 6.2 Create `lib/validation/service.ts` and write `tests/service-schema.test.ts` (examples)
    - **Blocked by:** G1 (task 2), 6.1.
    - `ServiceCategory` enum in the fixed display order, `ServiceSchema` with optional `priceCents` and `durationMinutes`, `bookingHref: z.literal("/book")`, `authenticity`, `published`; export the inferred `Service` type.
    - Tests: valid records accepted; invalid records rejected (blank title, fractional or negative price, zero duration, unknown category, wrong `bookingHref`).
    - Acceptance check: `npm test`, `npm run typecheck`, `npm run lint` exit 0.
    - _Requirements: 2.1, 3.9, 13.1_
  - [x] 6.3 Create `lib/validation/lookbook-item.ts` and write `tests/lookbook-item-schema.test.ts` (examples)
    - **Blocked by:** G1 (task 2), 6.1, 5.1.
    - `LookbookCategory = z.enum(LOOKBOOK_CATEGORIES)`, `LookbookItemSchema`, inferred type. Client modules still import the Zod-free constants only.
    - Tests: accepts valid items; rejects blank `alt`, unknown category, missing image.
    - Acceptance check: `npm test`, `npm run typecheck`, `npm run lint` exit 0.
    - _Requirements: 2.1, 4.3, 13.1_
  - [x] 6.4 Create `lib/validation/testimonial.ts` and write `tests/testimonial-schema.test.ts` (examples)
    - **Blocked by:** G1 (task 2), 6.1.
    - Discriminated union on `authenticity` with `superRefine` exactly as in the design (Data Models: Testimonial). Tests cover every row of the design's nine-case matrix: demonstration with correct attribution and no photo accepted; wrong attribution rejected; demonstration with photo rejected; genuine text-only coverage, no photo accepted; genuine without text coverage rejected; genuine with photo and both coverages accepted; photo with text-only coverage rejected; photo with photo-only coverage rejected; genuine with no permission object rejected.
    - Acceptance check: `npm test`, `npm run typecheck`, `npm run lint` exit 0.
    - _Requirements: 2.11, 2.12, 6.8, 6.9, 6.10, 13.1, 13.8_
  - [x] 6.5 Create `lib/validation/artist-profile.ts` and write `tests/artist-profile-schema.test.ts` (examples)
    - **Blocked by:** G1 (task 2), 6.1.
    - `ArtistProfileSchema` with seven optional fields and `photo`; `PlaceholderField` rejects empty and whitespace-only strings and accepts absence; `qualifications` and `awards` are `z.array(NonBlankString).min(1).optional()`, so an empty array is rejected (design: Data Models, ArtistProfile).
    - Tests: all-absent record accepted; `""` and `"   "` rejected in each optional string field; `qualifications: []` and `awards: []` rejected; a one-item array of a non-blank string accepted; an array containing `""` rejected.
    - Acceptance check: `npm test`, `npm run typecheck`, `npm run lint` exit 0.
    - _Requirements: 2.13, 2.14, 7.2, 13.1, 13.9_
  - [x] 6.6 Write the Property 1 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 6.2, 6.3, 6.4, 6.5.
    - **Property 1: Schema round-trip** for `ServiceSchema`, `LookbookItemSchema`, `TestimonialSchema` and `ArtistProfileSchema`, added to the four schema test files. `{ numRuns: 100 }` minimum; tag `Feature: nail-up-public-pages, Property 1`.
    - **Validates: Requirements 2.9**
  - [x] 6.7 Write the Property 2 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 6.2, 6.3, 6.5.
    - **Property 2: Schema acceptance matches the reference predicate** for Service, LookbookItem and ArtistProfile, in `tests/service-schema.test.ts`, `tests/lookbook-item-schema.test.ts` and `tests/artist-profile-schema.test.ts`.
    - **Validates: Requirements 2.1, 2.14, 3.9**
  - [x] 6.8 Write the Property 3 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 6.4, 6.6 (both write `tests/testimonial-schema.test.ts`).
    - **Property 3: Testimonial schema acceptance matches the Permission_Coverage matrix**, in `tests/testimonial-schema.test.ts`.
    - **Validates: Requirements 2.11, 2.12, 6.8**

- [ ] 7. Content sources and the Data_Access_Layer (Blocked by G1)
  - [x] 7.1 Create the Service and Lookbook content sources
    - **Blocked by:** G1 (task 2), 6.2, 6.3, 5.1 (the sources are typed with the inferred types).
    - `lib/content/sources/services.ts` and `lib/content/sources/lookbook-items.ts`, typed with the inferred types. Demonstration records only; every service `authenticity: "demonstration"`; `priceCents` and `durationMinutes` omitted; `bookingHref` taken from `getRoute(businessConfig.facts.bookingRoute).path`, validated and narrowed with `ServiceSchema.shape.bookingHref.safeParse()` (throwing on failure) without a type assertion and with no `"/book"` literal under `lib/content/` (design: Content_Source file shape). Include at least one record in each of the five service categories, and published and unpublished records. Lookbook items reuse only images already registered in `lib/content/homepage-images.ts` (alt text begins "Concept artwork:"), cover at least several of the nine categories, and leave some categories empty. Every item `authenticity: "demonstration"`. Add the "TEMPORARY CONTENT, see docs/ASSUMPTIONS.md" JSDoc. No new image files.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0. No price, duration, address or hours appear in any string.
    - _Requirements: 2.3, 2.7, 2.8, 3.4, 3.6, 3.10, 4.13, 9.2, 9.5, 12.5_
  - [x] 7.2 Create the Testimonial and Artist_Profile content sources
    - **Blocked by:** G1 (task 2), 6.4, 6.5.
    - `lib/content/sources/testimonials.ts`: demonstration testimonials only, attribution exactly `Demonstration Client`, no `clientPhoto`, no `permission`, quote text with no invented name, identity, price, result, credential or endorsement wording; mix of featured and non-featured; include one unpublished record. `lib/content/sources/artist-profile.ts`: the single record with all seven optional fields and `photo` absent.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0. No `genuine` record exists.
    - _Requirements: 6.9, 6.10, 6.11, 6.16, 7.4, 12.5_
  - [x] 7.3 Create the Data_Access_Layer modules
    - **Blocked by:** G1 (task 2), 6.2, 6.3, 6.4, 6.5, 7.1, 7.2.
    - `lib/content/services.ts` (`getServices()`), `lib/content/lookbook.ts` (`getLookbookItems()`), `lib/content/testimonials.ts` (`getTestimonials()`), `lib/content/artist-profile.ts` (`getArtistProfile()`) with exactly the design's signatures. `getServices()`, `getLookbookItems()` and `getTestimonials()` follow the single rule: read all records, parse every record, throw an error naming the content type, record id (or `<unknown>`) and failing field path, then filter `published === true` and order (services by the fixed category order derived from the enum, not the source order). `getArtistProfile()` parses its single record, throws the same error format with record id `<unknown>` on failure, and returns the parsed record without publication filtering (ArtistProfile has no `published` field). Components and pages import only these modules and `types/content.ts`. No fetch, env read or database client.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.10, 3.1_
  - [x] 7.4 Write `tests/content-data-access.test.ts` (examples) and the Content_Source tests
    - **Blocked by:** G1 (task 2), 7.1, 7.2, 7.3.
    - Examples with the sources module mocked (`vi.mock`) to inject records: returns only published; throws on an invalid unpublished record; error message names content type, id and field path; service category ordering independent of source order; `getArtistProfile()` returns the parsed record, and for an invalid record throws with content type `ArtistProfile`, record id `<unknown>` and the failing field path.
    - Write `tests/love-notes-content-source.test.ts` (real source has zero `genuine` records; every record's `quote` and `attribution` pass the D9 testimonial authenticity checks and the D10 unconfirmed-business-fact checks exactly as specified in design: Testing Strategy, "Content_Source content checks (D9, D10)"), `tests/services-lookbook-content-source.test.ts` (exactly the Service `title`, `description`, `image.alt` and LookbookItem `alt`, `image.alt`, `caption` fields of the real sources pass the D10 unconfirmed-business-fact checks in the same design section; no other field is inspected) and `tests/artist-profile-content-source.test.ts` (real record has all seven fields absent).
    - Acceptance check: `npm test`, `npm run typecheck`, `npm run lint` exit 0.
    - _Requirements: 2.4, 2.5, 2.6, 3.4, 3.6, 6.9, 6.10, 6.11, 6.12, 6.16, 7.4, 12.5, 13.2, 13.8_
  - [x] 7.5 Write the Property 4 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 7.3.
    - **Property 4: Data_Access_Layer validates every record, then returns only the published ones**, appended to `tests/content-data-access.test.ts` (covers `getServices()`, `getLookbookItems()` and `getTestimonials()`; `getArtistProfile()` is validated separately and covered by the 7.4 examples).
    - **Validates: Requirements 2.4, 2.5, 2.6**
  - [x] 7.6 Write `tests/public-pages-assets.test.ts` and add the manifest usage table
    - **Blocked by:** G1 (task 2), 7.1, 7.2.
    - Test: every image path referenced by the new content sources exists under `public/images/`, and `docs/IMAGE_MANIFEST.md` lists every image used. Add a marked section to `docs/IMAGE_MANIFEST.md` (new markers, existing rows untouched) recording which registered concept artwork each Service and Lookbook record reuses, with alt text copied exactly and a replacement note. State "no new image files".
    - Acceptance check: `npm test` passes; temporarily change one manifest alt text, confirm failure, revert; `git diff docs/IMAGE_MANIFEST.md` shows only the added section.
    - _Requirements: 9.2, 9.5, 9.7, 9.9_

- [x] 8. Put the Requirement 13.14 mechanism in place (Blocked by G3)
  - **Blocked by:** G3 (task 4).
  - Implement the option chosen at G3. Option (a): enable the plugin's `require-description` rule in `eslint.config.mjs` so every `eslint-disable*` comment needs a `--` description, and `no-explicit-any` suppressions therefore need a justification. Option (b): add the scripted check under `scripts/` and wire it so it fails `npm run lint` (or a documented `check:any` script run with lint).
  - Acceptance check: add a throwaway `// eslint-disable-next-line @typescript-eslint/no-explicit-any` without description and an `any`; confirm `npm run lint` (or the script) fails with the file and line; add `-- reason`, confirm it passes; delete the throwaway file. `npm run typecheck`, `npm run lint`, `npm test` exit 0.
  - _Requirements: 13.14, 13.12_

- [x] 9. Checkpoint — foundations and data layer
  - **Blocked by:** G1 (task 2), G3 (task 4); sequenced after 5 to 8 and after the G2-gated Property tests 6.6 to 6.8 and 7.5.
  - Ensure all tests pass, ask the user if questions arise. Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`; confirm the existing Foundation and Homepage tests still pass and the five routes are unchanged placeholders. Report gate status (G1 to G3) and which Property tests are still blocked. Stop for review and commit approval.
  - _Requirements: 13.12, 13.13, 11.7_

- [ ] 10. Services page (`/services`) (Blocked by G1, except 10.1)
  - [x] 10.1 Create `price-display.tsx` and `duration-display.tsx` in `components/services/`
    - **Blocked by:** none for gates (imports only the Zod-free formatters and primitives, 5.2 and 5.3); sequenced after checkpoint 9.
    - Server Components wrapping the formatters. `PriceDisplay` with a price renders the formatted CAD value. With an absent price it renders the Price_Enquiry_Message as a link: the visible text is the exported `PRICE_ENQUIRY_MESSAGE` constant (task 5.2) and the link `href` is `getRoute("/contact").path`. The text constant and the destination are separate; neither is hardcoded in the component. Absent duration renders `AwaitingConfirmation`.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 3.3, 3.4, 3.5, 3.6, 3.8_
  - [x] 10.2 Create `service-card.tsx`, `service-category-section.tsx`, `empty-catalogue.tsx` and `services-page-content.tsx`
    - **Blocked by:** G1 (task 2), 6.2, 7.3, 10.1, 5.3 (consumes the inferred `Service` type and `getServices()`).
    - `ServiceCard`: title, description, `next/image` through `AspectFrame` with alt and a `sizes` prop (always passed; Next.js does not render it for SVG sources, see Requirement 9.3), category, price and duration displays, `DemonstrationLabel` iff `authenticity === "demonstration"`, `CtaLink` to the booking route with an accessible name containing the service title. Loading per the design's table: the first rendered card `loading="eager"`, all others `lazy`, no `preload`, no `priority`. `ServicesPageContent` awaits `getServices()`, groups in the fixed category order, omits empty categories, and renders `EmptyCatalogue` (awaiting-confirmation message with a link whose `href` is `getRoute("/contact").path`) when nothing is published. No Client Component.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 3.1, 3.2, 3.7, 3.10, 3.11, 3.12, 3.13, 9.1, 9.3, 9.12, 10.4_
  - [x] 10.3 Replace the placeholder in `app/(public)/services/page.tsx`
    - **Blocked by:** G1 (task 2), 10.2.
    - Render `PageHeader` plus `ServicesPageContent`, export unique `Metadata` (title, description using confirmed facts only; reuse `getRoute()`; no new metadata module). Do not touch other routes.
    - Acceptance check: `npm run build` exits 0 and lists `/services` as static; `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 1.1, 1.7, 1.11, 3.1, 11.2, 11.3, 13.13_
  - [x] 10.4 Write `tests/services-empty-state.test.tsx`
    - **Blocked by:** G1 (task 2), 10.2, 10.3.
    - Zero published services renders the awaiting-confirmation message and a link whose `href` equals `getRoute("/contact").path`; categories without records are omitted; demonstration label shown for demonstration records; booking links resolve to `/book`; a service without a price renders the `PRICE_ENQUIRY_MESSAGE` text as a link to `getRoute("/contact").path`.
    - Acceptance check: `npm test` passes.
    - _Requirements: 3.7, 3.8, 3.10, 3.11, 3.12_
  - [x] 10.5 Write the Property 5 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 10.2, 10.3.
    - **Property 5: Service category grouping and ordering is independent of input order**, in `tests/services-page.test.tsx`.
    - **Validates: Requirements 3.1, 3.11**
  - [x] 10.6 Write the Property 6 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 10.2.
    - **Property 6: Service rendering includes all required fields and the correct demonstration label**, in `tests/services-page.test.tsx`.
    - **Validates: Requirements 3.2, 3.7, 3.10**
  - [x] 10.7 Write the Property 7 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 10.1, 10.2.
    - **Property 7: Price selection and formatting**, in `tests/services-page.test.tsx`. For an absent price the expected value is the exported `PRICE_ENQUIRY_MESSAGE` text, rendered as a link whose `href` equals `getRoute("/contact").path`; the text constant and the destination are asserted separately.
    - **Validates: Requirements 3.3, 3.4, 3.8**
  - [x] 10.8 Write the Property 8 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 10.1, 10.2.
    - **Property 8: Duration selection and formatting**, in `tests/services-page.test.tsx`.
    - **Validates: Requirements 3.5, 3.6**
  - [x] 10.9 Verify `/services` end to end
    - **Blocked by:** G1 (task 2), 10.3 to 10.8.
    - Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Confirm `/services` is static in the build output, has one `h1`, no price or duration appears, and the first card image is the only `eager` image.
    - _Requirements: 1.6, 3.13, 9.12, 13.12, 13.13_

- [ ] 11. Checkpoint — Services
  - **Blocked by:** G1 (task 2); sequenced after 10.
  - Ensure all tests pass, ask the user if questions arise. Present `/services` for review (rendered at 375 and 1280 px). Stop for commit approval.
  - _Requirements: 3.1, 3.13, 13.12_

- [ ] 12. Lookbook page and Lightbox (`/lookbook`) (Blocked by G1)
  - [x] 12.1 Create `lookbook-filter-bar.tsx` and `lookbook-thumbnail.tsx` in `components/lookbook/`
    - **Blocked by:** G1 (task 2), 6.3 (type-only import of the inferred `LookbookItem`), 5.1, 5.3.
    - Imports only Zod-free constants and `import type` aliases (which require the schema module from 6.3 to exist). Filter bar: `role="group"` named "Filter the lookbook by category", "All" plus nine buttons iterating `LOOKBOOK_CATEGORIES`, `aria-pressed`, underline and weight for the selected state, 44 px targets. When not hydrated the same ten buttons are `disabled` inside a wrapper that is `aria-hidden`, `inert` and `invisible` (reserves space). Thumbnail `<li data-item-id>`: `<figure>` with `next/image` in `AspectFrame`, a `sizes` prop (always passed; Next.js does not render it for SVG sources, see Requirement 9.3), `break-inside: avoid`, `DemonstrationLabel`, concept caption, and (hydrated only) a sibling trigger button named `Open image ${n}: ${alt}` with `n` the 1-based position in the unfiltered list. `loading="eager"` only when `item.id === items[0].id`, otherwise `lazy`; never `priority`, `preload` or `fetchPriority`.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 4.3, 4.6, 4.9, 4.10, 4.11, 4.13, 10.4, 10.6, 10.8_
  - [x] 12.2 Create `lightbox.tsx` in `components/lookbook/`
    - **Blocked by:** G1 (task 2), 6.3 (type-only `LookbookItem`), 5.3.
    - Custom modal through `createPortal` to `document.body` only while open (never SSR): `role="dialog"`, `aria-modal="true"`, accessible name; initial focus on Close; Tab and Shift+Tab trap including the one-control case; background isolation by setting `inert` on body children it does not own and removing it from only the recorded ones; scroll lock with restoration of the prior `overflow`; Escape (with `stopPropagation` so `MobileNav` does not also fire), Close and backdrop (`target === currentTarget`) close; Left/Right arrows and Previous/Next wrap, Previous/Next rendered only for 2 or more items; "n of total" in a polite live region; only the current Enlarged_Image mounted (a separate `<Image>`, not the thumbnail); 44 px controls; one `useEffect` whose cleanup removes listeners, removes recorded `inert`, restores `overflow`, then restores focus to the opener if `isConnected`.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 5.1 to 5.13, 10.2, 10.6_
  - [x] 12.3 Create `lookbook-gallery.tsx` (the single Client Component island)
    - **Blocked by:** G1 (task 2), 12.1, 12.2, 5.3.
    - `"use client"`. State `activeCategory`, `hasChangedFilter`, `openerId`; `useHydrated()` gate per the design's hydration table; `visibleItems` derived during render and keyed by `item.id` (no `hidden` or DOM mutation); live region text "Showing n of total looks." or the empty-category message; zero-item category shows the message plus a "Show all looks" button and keeps focus on the filter button; trigger refs map; filter handler also clears `openerId`; fade-in class applied only after the first filter change using `--motion-duration`/`--motion-ease`; multi-column layout (`columns-1 md:columns-2 lg:columns-3`) with DOM order equal to display order and no CSS `order`, `*-reverse` or dense grid flow.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 4.1 to 4.8, 4.12, 4.15, 4.16, 5.6, 10.2_
  - [x] 12.4 Replace the placeholder in `app/(public)/lookbook/page.tsx`
    - **Blocked by:** G1 (task 2), 7.3, 12.3.
    - Async Server Component: `PageHeader`, `await getLookbookItems()`, `<LookbookGallery items={items} />`, a booking `CtaLink` to `/book`, unique `Metadata`.
    - Acceptance check: `npm run build` exits 0 with `/lookbook` static; `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 1.1, 1.7, 1.11, 4.14, 11.2, 11.4, 13.13_
  - [x] 12.5 Write `tests/lookbook-gallery-ssr.test.tsx` and `tests/lookbook-gallery-interaction.test.tsx`
    - **Blocked by:** G1 (task 2), 7.1, 12.3.
    - SSR: `renderToString` of the gallery for the real source items contains every published id in order, no thumbnail trigger, filter wrapper `aria-hidden` and `inert` with disabled buttons, no `role="dialog"`; `hydrateRoot` onto it with a `console.error` spy shows no hydration warning and enables the filter without remounting images. Interaction: category selection, "All", each of nine categories selectable, zero-item category message plus "Show all looks", `aria-pressed`, Enter and Space, DOM order preserved, fade class only after a change.
    - Acceptance check: `npm test` passes.
    - _Requirements: 4.3 to 4.8, 4.12, 4.15, 4.16, 10.2, 10.8, 13.4, 13.10_
  - [x] 12.6 Write `tests/lightbox-a11y.test.tsx`
    - **Blocked by:** G1 (task 2), 12.2, 12.3.
    - Open attributes; initial focus; Tab and Shift+Tab wrap and single-item case; Escape, Close, backdrop close and inside click does not; arrows and buttons wrap; "n of total"; 44 px classes; `inert` set on other body children and restored (including a pre-existing `inert` element); scroll lock restored; cleanup on every path (Escape, Close, backdrop, unmount, filter selection); focus returns to the exact opener, also after navigating to another item, and no focus move when the opener is disconnected. State that jsdom does not prove `inert` blocking, real Tab order or screen-reader output (Manual QA 5).
    - Acceptance check: `npm test` passes.
    - _Requirements: 5.2 to 5.10, 13.4_
  - [x] 12.7 Write the Property 10 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 12.3.
    - **Property 10: Lookbook filter always offers all nine categories plus All**, in `tests/lookbook-gallery.test.tsx`.
    - **Validates: Requirements 4.3**
  - [x] 12.8 Write the Property 11 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 12.3.
    - **Property 11: Lookbook filtering is an exact, order-preserving category predicate, and the announced count matches it**, in `tests/lookbook-gallery.test.tsx`.
    - **Validates: Requirements 4.4, 4.5, 4.7, 4.8**
  - [x] 12.9 Write the Property 12 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 12.1, 12.3.
    - **Property 12: Gallery_Thumbnail loading attributes are fixed by item identity**, in `tests/lookbook-gallery.test.tsx`.
    - **Validates: Requirements 4.9, 4.11, 9.4, 9.11, 9.12**
  - [x] 12.10 Write the Property 13 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 12.3.
    - **Property 13: Lookbook server-rendered HTML is the complete, inert-free gallery**, in `tests/lookbook-gallery.test.tsx`.
    - **Validates: Requirements 4.15, 4.16**
  - [x] 12.11 Write the Property 32 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 12.3.
    - **Property 32: Lookbook DOM order and trigger names are logical and unique**, in `tests/lookbook-gallery.test.tsx` (including duplicate `alt` values).
    - **Validates: Requirements 4.4, 4.6, 10.2, 10.4**
  - [x] 12.12 Write the Property 14 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 12.2, 12.3.
    - **Property 14: Lightbox shows the activated item and announces its position**, in `tests/lightbox.test.tsx`.
    - **Validates: Requirements 5.1, 5.9**
  - [x] 12.13 Write the Property 15 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 12.2, 12.3.
    - **Property 15: Lightbox navigation wraps correctly in both directions**, in `tests/lightbox.test.tsx`.
    - **Validates: Requirements 5.8**
  - [x] 12.14 Write the Property 16 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 12.2, 12.3.
    - **Property 16: Lightbox mounts only the current item's Enlarged_Image**, in `tests/lightbox.test.tsx`.
    - **Validates: Requirements 5.11, 5.12**
  - [x] 12.15 Write the Property 17 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 12.2, 12.3.
    - **Property 17: Lightbox close returns focus to the opening thumbnail**, in `tests/lightbox.test.tsx`.
    - **Validates: Requirements 5.4, 5.5, 5.6**
  - [x] 12.16 Write the Property 31 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 12.2, 12.3.
    - **Property 31: Lightbox cleanup is complete on every close path**, in `tests/lightbox.test.tsx`.
    - **Validates: Requirements 5.4, 5.5, 5.7**
  - [x] 12.17 Verify `/lookbook` end to end
    - **Blocked by:** G1 (task 2), 12.4 to 12.16, 12.18.
    - Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Confirm `/lookbook` is static, the server HTML contains every published item, and exactly one thumbnail is `eager`.
    - _Requirements: 4.15, 9.12, 13.12, 13.13_
  - [x] 12.18 Write the Property 29 test, Lookbook portion (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 12.1, 12.3; runs after 12.11 because it writes the same test file.
    - **Property 29: Accessible names are present for data-driven interactive elements**, Lookbook portion: for generated valid `LookbookItem` records, each hydrated thumbnail trigger has a non-empty accessible name that includes the item's `alt` text. Written in `tests/lookbook-gallery.test.tsx`, the location the design assigns to the Lookbook portion (design Testing Strategy file table). The Services and Testimonial-area portions of Property 29 live in `tests/accessible-names.test.tsx` (task 19.7). 12.17 verifies it.
    - **Validates: Requirements 10.4**

- [x] 13. Checkpoint — Lookbook and Lightbox
  - **Blocked by:** G1 (task 2); sequenced after 12.
  - Ensure all tests pass, ask the user if questions arise. Present `/lookbook` for review. Note that real-browser Lightbox, focus and masonry-order checks remain pending in task 21. Stop for commit approval.
  - _Requirements: 4.1, 5.1, 13.12_

- [ ] 14. Love Notes page (`/love-notes`) (Blocked by G1)
  - [x] 14.1 Create the Love Notes components in `components/love-notes/`
    - **Blocked by:** G1 (task 2), 6.4, 7.3, 5.3.
    - `testimonial-quote.tsx` (semantic `blockquote`, attribution element, photo only if `clientPhoto` exists, "Demonstration" label iff demonstration, "authentic customer review" wording only for `genuine`, no rating, no placeholder avatar), `all-demo-notice.tsx` (shown iff every published testimonial is demonstration), `empty-testimonials.tsx` (invitation plus `/book` link), `love-notes-page-content.tsx` (awaits `getTestimonials()`, stable partition featured first, booking CTA). Server Components only.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 6.1 to 6.7, 6.10, 6.12 to 6.15_
  - [x] 14.2 Replace the placeholder in `app/(public)/love-notes/page.tsx`
    - **Blocked by:** G1 (task 2), 14.1.
    - `PageHeader`, `LoveNotesPageContent`, unique `Metadata`. The homepage Love Notes section stays unchanged.
    - Acceptance check: `npm run build` exits 0 with `/love-notes` static; `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 1.1, 1.7, 1.11, 6.15, 11.2, 11.7, 13.13_
  - [x] 14.3 Write `tests/love-notes-empty-state.test.tsx`
    - **Blocked by:** G1 (task 2), 14.1, 14.2.
    - Zero published testimonials renders the invitation and `/book` link; all-demonstration data renders the notice; featured ordering example.
    - Acceptance check: `npm test` passes.
    - _Requirements: 6.1, 6.13, 6.14_
  - [x] 14.4 Write the Property 18 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 14.1.
    - **Property 18: Love Notes stable partition, featured first**, in `tests/love-notes-page.test.tsx`.
    - **Validates: Requirements 6.1**
  - [x] 14.5 Write the Property 19 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 14.1.
    - **Property 19: Testimonial rendering is complete and authenticity-correct**, in `tests/love-notes-page.test.tsx`.
    - **Validates: Requirements 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.10**
  - [x] 14.6 Write the Property 20 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 14.1.
    - **Property 20: Love Notes never renders a rating**, in `tests/love-notes-page.test.tsx`.
    - **Validates: Requirements 6.12**
  - [x] 14.7 Write the Property 21 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 14.1.
    - **Property 21: All-demonstration notice tracks the authenticity mix**, in `tests/love-notes-page.test.tsx`.
    - **Validates: Requirements 6.13**

- [ ] 15. About page (`/about`) (Blocked by G1)
  - [x] 15.1 Create the About components in `components/about/`
    - **Blocked by:** G1 (task 2), 6.2, 6.5, 7.3, 5.3.
    - `artist-field.tsx` (renders the value or `AwaitingConfirmation`, identical wording and presentation for all seven fields; an absent `qualifications` or `awards` renders `AwaitingConfirmation`, never an empty list or empty heading, and an empty array cannot reach the page because the schema rejects it), `specialties-section.tsx` (derived only from the categories of published Services, as their display names in the fixed category order; Business_Config has no specialties field and supplies no specialty values, only surrounding business facts such as the location; no new Business_Config field; no hardcoded claims), `about-page-content.tsx` (awaits `getArtistProfile()` and `getServices()`; four sections in order: Artist introduction, Philosophy, Specialties, Studio experience; location from `businessConfig`, no street address or hours; booking CTA and a `/contact` link; artist photo through `next/image` with alt and `sizes` only when `photo` exists, using `preload` only in that case and never with `loading="lazy"`). No artist claim is hardcoded outside the content source.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 7.1 to 7.11, 9.10, 9.13_
  - [x] 15.2 Replace the placeholder in `app/(public)/about/page.tsx`
    - **Blocked by:** G1 (task 2), 15.1.
    - `PageHeader`, `AboutPageContent`, unique `Metadata`.
    - Acceptance check: `npm run build` exits 0 with `/about` static; `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 1.1, 1.7, 1.11, 11.2, 13.13_
  - [x] 15.3 Write `tests/about-page-structure.test.tsx`
    - **Blocked by:** G1 (task 2), 15.1, 15.2.
    - Four sections in order; Awaiting_Confirmation for each of the seven absent fields (Requirement 13.9), with no empty `<ul>`/`<ol>` or empty heading rendered for `qualifications` or `awards`; location shown, no street address or hours; booking and `/contact` links; no `preload` when the photo is absent.
    - Acceptance check: `npm test` passes.
    - _Requirements: 7.1, 7.3, 7.6, 7.8, 13.9_
  - [x] 15.4 Write the Property 22 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 15.1.
    - **Property 22: Awaiting_Confirmation_State renders for exactly the absent Artist_Profile fields**, in `tests/about-page.test.tsx`. Generated present values are non-blank strings, positive integers and non-empty arrays of non-blank strings; absent means the field is omitted. No empty list or empty heading is ever rendered.
    - **Validates: Requirements 7.3, 7.11**
  - [x] 15.5 Write the Property 23 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 15.1.
    - **Property 23: Specialties are derived from Service_Categories, not hardcoded**, in `tests/about-page.test.tsx`. The list equals the distinct display names of the published Services' categories in the fixed order; Business_Config contributes no specialty values.
    - **Validates: Requirements 7.5**
  - [x] 15.6 Write the Property 24 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 15.1.
    - **Property 24: Artist photograph presence/absence**, in `tests/about-page.test.tsx`.
    - **Validates: Requirements 7.7**

- [x] 16. Checkpoint — Love Notes and About
  - **Blocked by:** G1 (task 2); sequenced after 14 and 15.
  - Ensure all tests pass, ask the user if questions arise. Present `/love-notes` and `/about` for review; confirm only demonstration content and Awaiting_Confirmation_State appear and no invented fact exists. Stop for commit approval.
  - _Requirements: 6.9, 6.11, 7.4, 13.12_

- [ ] 17. Contact page (`/contact`), Contact_Form (accessible group of controls) and the CSP header (Blocked by G1 for 17.1, 17.2, 17.4 to 17.10 and 17.12 to 17.16; 17.2 and 17.12 to 17.15 also by G2; 17.3 and 17.11 have no gate)
  - **Architecture note.** The old task 17.0 (a STOP question about accepting a residual network-request risk) has been **removed entirely**. The user chose Option 2 on 2026-11-30 (no semantic `<form>`), which removes native form submission by construction, so there is no residual-risk question and no gate. Sub-task numbers 17.1 to 17.16 are unchanged in count. Old to new map: 17.0 removed; 17.1 to 17.6 unchanged; old 17.7 (`contact-form-submit.test.tsx`) and old 17.8 (`contact-form-native-guard.test.tsx`) deleted and not recreated, replaced by new 17.7 (`contact-form-interaction.test.tsx`) and new 17.8 (`contact-form-fields.test.tsx`); old 17.9 (fields) is now 17.8; old 17.10 (source scan) is now 17.9; old 17.11 (fallback and channels tests) is now 17.10; old 17.12 (CSP header) is now 17.11; old 17.13 (Property 26) is now 17.12; old 17.14 (Property 27) is now 17.13; old 17.15 (Property 33) is now 17.14; new 17.15 is Property 34; 17.16 is unchanged (verification).
  - **What the tests prove.** jsdom tests, the source scan and the config-shape test prove only what they inspect. They do not prove real-browser network behaviour, real keyboard (Enter and Space) activation of the buttons, IME behaviour, or that the CSP header is delivered or enforced. Those are checked in Manual QA 7 (task 21.3).
  - [ ] 17.1 Create `lib/validation/contact-form.ts` and write `tests/contact-form-schema.test.ts` (examples)
    - **Blocked by:** G1 (task 2).
    - `ContactFormSchema` exactly as designed, trim first then bound: `name: z.string().trim().min(1, "Enter your name.").max(100, ...)`, `email: z.string().trim().pipe(z.email("Enter a valid email address."))`, `message: z.string().trim().min(10, ...).max(2000, ...)`, with the messages specified in the design. Imported only by `contact-form.tsx`.
    - Examples confirm Zod `trim()`-before-`min()` ordering at install time: a 100-character name padded with spaces passes, 101 fails, whitespace-only name fails; message 10 and 2,000 trimmed characters pass, 9 and 2,001 fail; padded valid email passes; empty and whitespace-only email fail.
    - Acceptance check: `npm test`, `npm run typecheck`, `npm run lint` exit 0.
    - _Requirements: 8.11, 13.5_
  - [ ] 17.2 Write the Property 25 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 17.1.
    - **Property 25: Contact_Form validation matches the trim-then-bound rule exactly**, in `tests/contact-form-schema.test.ts` (reference predicate uses `String.prototype.trim().length`; valid-email generator plus the fixed invalid list).
    - **Validates: Requirements 8.11**
  - [ ] 17.3 Create `contact-channels.tsx` in `components/contact/`
    - **Blocked by:** none for gates (no Zod and no schema import); sequenced after checkpoint 16.
    - WhatsApp `https://wa.me/16473347600` and Instagram `https://www.instagram.com/nailup_/` with `target="_blank"`, `rel="noopener noreferrer"` and an accessible label stating they open in a new tab; email as plain `mailto:prabhvirdi3011@gmail.com` with no `target` and no new-tab label; all values from `businessConfig`; phone and location text; 44 px targets. Exports the link components reused by the form's notice and the static fallback. No address, map or hours.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 8.1 to 8.6, 8.7, 8.8_
  - [ ] 17.4 Create `contact-form.tsx` (`"use client"`) exactly per the design's Contact_Form Architecture
    - **Blocked by:** G1 (task 2), 17.1, 17.3, 5.3.
    - **Hydration gate.** `const hydrated = useHydrated()`. While `false` (server HTML, hydration render, JavaScript off) render only the static paragraph "This demonstration needs JavaScript, and nothing typed into it is ever sent or stored. To reach Nail Up, message us on WhatsApp or write by email." with the shared WhatsApp and email Contact_Channel links. No `input`, `textarea` or `button` of any kind is rendered before hydration. **This component renders no `/privacy` link in either pass**; the single `/privacy` link is owned by `contact-page-content.tsx` (task 17.5).
    - **After hydration** render `<div role="group" aria-labelledby="contact-message-heading">` (the visible `h2` with `id="contact-message-heading"`, text "Message form (demonstration)", sits in the page section, task 17.5) containing three labelled controls with `htmlFor`/`id` association: Name `<input type="text" autoComplete="name">`, Email `<input type="email" autoComplete="email">`, Message `<textarea autoComplete="off">`. Each label has a visible "Required" text marker and each control has `aria-required="true"`. **No `required` attribute and no `maxLength` attribute** on any control. Each field has hint text and a stable error id. Then two native buttons in this order: `<button type="button">Check message</button>` and `<button type="button">Clear</button>`, with no `onKeyDown`, `onKeyUp` or `onKeyPress` on either (native Enter and Space activation applies). Tab order is document order: Name, Email, Message, Check message, Clear. Min 44 by 44 CSS px targets.
    - **State.** Values, errors and `outcome` (`"idle" | "demo-notice"`) live only in `useState`; field refs exist only to move focus. One shared `runValidation()` calls `ContactFormSchema.safeParse(values)`: on failure set per-field errors, `outcome = "idle"` and focus the first invalid field in the order Name, Email, Message; on success clear errors and set `outcome = "demo-notice"`. Both "Check message" `onClick` and the Enter handler call this same function.
    - **Errors.** Each failing field gets an inline error `<p>` with a stable id, `aria-invalid="true"` and `aria-describedby` listing the hint id and the error id. Passing fields have no `aria-invalid="true"`. Native constraint validation never runs, so Zod is the only validator and no browser validation bubble appears.
    - **Valid input** shows a `role="status"` notice: "This is a demonstration. No message has been sent, received or stored. To reach Nail Up, use [WhatsApp] or [email]." with the shared working WhatsApp and email links. The words "sent", "received" and "stored" appear only inside that negated sentence; never "submitted", "success", "confirmation", a reference number or anything implying delivery.
    - **Editing** any field resets `outcome` to `"idle"`. Trimmed values are never written back into the inputs. **Clear** (`type="button"`) resets values, errors and notice, and focus stays on Clear. **Unmount** discards state.
    - **Keyboard.** `handleSingleLineKeyDown` is attached only to the Name and Email inputs: `if (event.key !== "Enter") return;` then `if (event.nativeEvent.isComposing || event.keyCode === 229) return;` (IME guard; include a code comment justifying the deprecated `keyCode` as the documented MDN compatibility check, because `isComposing` can be `false` on the confirming keydown), then `event.preventDefault()` (defensive only, there is no implicit submission) and `runValidation()`. Modifier keys (Shift, Ctrl, Alt, Meta) do not change the behaviour. The Message textarea has no `onKeyDown`, so Enter inserts a newline and never validates. Real Enter and Space activation of the buttons is verified in Manual QA 7(c), not in jsdom.
    - **Forbidden in this file** (enforced by the source scan, task 17.9): `<form`, `type="submit"`, `onSubmit`, `requestSubmit`, `.submit(`, `FormData`, `action=`, `method=`, `formAction`, `formMethod`, `encType`, `<dialog`, `type="hidden"`, `hidden=`, `aria-hidden`, `javascript:`, `useActionState`, `useFormStatus`, `"use server"`, `fetch(`, `XMLHttpRequest`, `sendBeacon`, `console.`, `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`. No honeypot, hidden field or other anti-bot mechanism. No network request, API route, Server Action, external service, email, server-side collection, logging, analytics, telemetry, cookies or any persistence.
    - Acceptance check: `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 8.7, 8.10 to 8.19, 8.21 to 8.25, 10.7, 12.3, 12.7, 12.8_
  - [ ] 17.5 Create `contact-page-content.tsx` and replace the placeholder in `app/(public)/contact/page.tsx`
    - **Blocked by:** G1 (task 2), 17.3, 17.4.
    - Page shell: `PageHeader`, `ContactChannels`, then the Contact_Form section headed by the visible `h2` `id="contact-message-heading"` "Message form (demonstration)" containing `ContactForm`, a visible note that the studio address and opening hours are awaiting business confirmation, and the **single `/privacy` link**: this component is its only owner, renders it exactly once inside the Contact_Form section (headed by `contact-message-heading`), immediately after `ContactForm`, as server-rendered markup outside `ContactForm` (so it is present with and without JavaScript, before and after hydration), and no other component renders it. Unique `Metadata`. The form section sits below the channels so the primary links do not move when the group replaces the static paragraph. No address, map or hours.
    - Acceptance check: `npm run build` exits 0 with `/contact` listed as static; `npm run typecheck` and `npm run lint` exit 0.
    - _Requirements: 8.1, 8.8, 8.9, 8.20, 8.25, 1.1, 1.7, 1.11, 13.13_
  - [ ] 17.6 Write `tests/contact-form-ssr.test.tsx`
    - **Blocked by:** G1 (task 2), 17.4, 17.5.
    - **Server markup:** `renderToString` of the Contact page content (and of `<ContactForm/>`) contains no `<form`, no `type="submit"`, no `<input`, no `<textarea`, no `<button` and no `role="group"` within the contact section; it contains the WhatsApp (`https://wa.me/16473347600`, `target="_blank"`, `rel="noopener noreferrer"`) and `mailto:prabhvirdi3011@gmail.com` links and the static statement that the demonstration needs JavaScript and sends nothing; and none of "submitted", "success", "confirmation". The page-content render contains exactly one `/privacy` link; the `<ContactForm/>` render on its own contains none (single owner: `contact-page-content.tsx`).
    - **Hydrated markup:** `hydrateRoot` onto that markup with a `console.error` spy (no hydration warning); the hydration render equals the server HTML (no controls); after the post-hydration commit is flushed (`act`) the container has exactly one `role="group"` with an accessible name, three controls (`input[type="text"]`, `input[type="email"]`, `textarea`) with `autocomplete` values `name`, `email`, `off`, exactly two `button[type="button"]` named "Check message" and "Clear", **no `<form>` element, no `type="submit"` control, no `input[type="hidden"]`, and no element with `hidden`, `aria-hidden="true"` or `display:none` that contains a control**.
    - Acceptance check: `npm test` passes.
    - _Requirements: 8.10, 8.19, 8.20, 8.21, 8.25, 12.7, 13.6_
  - [ ] 17.7 Write `tests/contact-form-interaction.test.tsx`
    - **Blocked by:** G1 (task 2), 17.4, 17.5 (the setup renders `ContactPageContent` or its heading fixture).
    - **Setup.** Renders hydrated (plain RTL `render`, where the gate is `true`) using `ContactPageContent`, or `ContactForm` inside a fixture that includes the visible `<h2 id="contact-message-heading">Message form (demonstration)</h2>`, so the group's `aria-labelledby` resolves exactly as on the page. The accessible-name assertion is never weakened or skipped for an isolated render. Before each case, register a `submit` listener on `document` and spy on `fetch`, `XMLHttpRequest`, `navigator.sendBeacon`, `console.*`, `Storage.prototype.setItem`, the `document.cookie` setter and `indexedDB.open`.
    - **Button:** clicking "Check message" (`fireEvent.click`) runs validation once.
    - **Button keyboard readiness (jsdom-only checks):** both controls are native `<button>` elements with `type="button"` and accessible names "Check message" and "Clear"; neither has a `role` override or a non-default `tabindex`; `keyDown`/`keyUp` of Enter or Space on either button produces no validation output and is not default-prevented by the component (evidence that nothing interferes with native activation). State in the test file that this is **not** proof of real keyboard activation: jsdom does not synthesise a `click` from Enter or Space, and real activation is verified only in Manual QA 7(c).
    - **Enter in Name or Email:** `fireEvent.keyDown(input, { key: "Enter" })`, and the same with each of `shiftKey`, `ctrlKey`, `altKey` and `metaKey` set, runs the same validation as the button and the event is default-prevented. **Enter in Message:** no validation output and `defaultPrevented` is `false`. **IME:** `{ key: "Enter", isComposing: true }` and `{ key: "Enter", keyCode: 229 }` do not invoke validation and are not default-prevented. Confirm when writing the test whether jsdom forwards `isComposing` and `keyCode` from the init dictionary; if it does not, dispatch a real `KeyboardEvent`.
    - **Invalid input:** inline errors, `aria-invalid="true"` and `aria-describedby` (hint id and error id) on exactly the failing fields; `document.activeElement` is the first invalid field in the order Name, Email, Message. **Valid input:** the `role="status"` notice states it is a demonstration and that nothing was sent, received or stored, with working WhatsApp and email links, and none of "submitted", "success", "confirmation". **Clear:** values, errors and notice are discarded and focus stays on Clear.
    - **Side effects:** zero calls on every spy across click, Enter in Name or Email, Enter in Message and Clear; no `submit` event reached `document`; `window.location.href` unchanged.
    - Acceptance check: `npm test` passes.
    - _Requirements: 8.12 to 8.18, 8.22 to 8.24, 12.7, 13.5, 13.6_
  - [ ] 17.8 Write `tests/contact-form-fields.test.tsx`
    - **Blocked by:** G1 (task 2), 17.4, 17.5 (the setup renders `ContactPageContent` or its heading fixture).
    - **Setup.** Render `ContactPageContent`, or `ContactForm` inside a fixture that includes the visible `<h2 id="contact-message-heading">Message form (demonstration)</h2>`; do not weaken the accessible-name assertion for an isolated render.
    - Three fields each with an associated visible `<label>`; a visible "Required" marker and `aria-required="true"` on each; input types `text`, `email` and a `textarea`; the group's accessible name is exactly "Message form (demonstration)"; both buttons have `type="button"`; **target size (Requirement 8.7):** the Name input, Email input, Message textarea, "Check message" button and "Clear" button each carry the 44 × 44 CSS px minimum-size classes (`min-h-11`, plus `min-w-11` on the buttons, or the equivalent tokens chosen in 17.4); class presence is jsdom evidence only and the rendered size is measured in Manual QA 7(c) (task 21.3); no `maxLength` attribute; no `required` attribute; no `<form>`; editing resets the notice; Clear and unmount discard values (a remount shows empty fields); no claim of real collection, rate limiting, spam protection or server validation anywhere on the page.
    - Acceptance check: `npm test` passes.
    - _Requirements: 8.7, 8.10, 8.15, 8.21, 8.23, 8.24, 12.8, 13.5_
  - [ ] 17.9 Write `tests/contact-form-source-scan.test.ts`
    - **Blocked by:** G1 (task 2), 17.4.
    - Scan `components/contact/contact-form.tsx` for the full forbidden-token list in 17.4. Assert `preventDefault()` appears only inside the Enter-key handler, after the IME guard; `onKeyDown` is attached only to the Name and Email inputs; and neither button element carries `onKeyDown`, `onKeyUp` or `onKeyPress`. This proves only what the file contains.
    - Acceptance check: `npm test` passes; temporarily add `fetch(` and `<form`, confirm failures, revert.
    - _Requirements: 8.16 to 8.19, 8.21, 8.22, 8.24, 12.7_
  - [ ] 17.10 Write `tests/contact-page-fallback.test.tsx` and `tests/contact-page-channels.test.tsx`
    - **Blocked by:** G1 (task 2), 17.3, 17.5 (the page content imports the Zod-using form).
    - Fallback: the server-rendered page has the WhatsApp, `mailto:`, Instagram and `/privacy` links with correct attributes (exactly one `/privacy` link, inside the Contact_Form section), a visible statement that the demonstration needs JavaScript and sends nothing, and no Contact_Form control. Channels: exact hrefs, `target="_blank"`, `rel="noopener noreferrer"` and new-tab label on WhatsApp and Instagram, plain `mailto:` without `target` or new-tab label, no address, map, hours, price, artist detail or rating, the awaiting-confirmation note, 44 px classes, `/privacy` link.
    - Acceptance check: `npm test` passes.
    - _Requirements: 8.1 to 8.9, 8.20, 8.25, 13.7_
  - [ ] 17.11 Add the approved `/contact` CSP header to `next.config.ts` and write `tests/contact-csp-header-config.test.ts`
    - **Blocked by:** none for gates (no Zod, no dependency); sequenced after checkpoint 16.
    - The user-approved `Content-Security-Policy: form-action 'none'` response header is **defence in depth outside the requirements** (traced to 8.16 and 12.7), not the safety mechanism of the Contact_Form, which has no `<form>` to submit. Add the static `headers()` entry exactly as in the design's "Approved CSP safeguard": `source: "/contact"` and `headers: [{ key: "Content-Security-Policy", value: "form-action 'none'" }]`, one directive only, no `has`/`missing`/`basePath`/`locale`, no `<meta>` delivery, no `proxy.ts`. The `trailingSlash` setting stays exactly as recorded in the Baseline Record (task 1), whatever that value is; it is neither added, removed nor changed. Change nothing else in `next.config.ts`.
    - Test (design items a to d; design item (e), "`trailingSlash` is not `true`", is replaced here by the baseline-preservation check below): exactly one entry has `source === "/contact"`; its `headers` equal exactly that one header; no other entry sets a `Content-Security-Policy` header or widens the source (`/:path*`, `/(.*)`, `/contact/:path*`); no `has`, `missing`, `basePath` or `locale`; the config's `trailingSlash` value (or its absence) equals the baseline setting recorded in task 1, so the test checks that the CSP addition did not change it and does not require any particular value. If importing `next.config.ts` under Vitest is impractical, export the header list from a small Zod-free constant module used by both (recorded as an implementation choice). The test proves configuration shape only, not delivery or browser enforcement.
    - Acceptance check: `npm test` passes; `npm run build` exits 0 and `/contact` remains static; `git diff next.config.ts` shows only the `headers()` addition (compared against the Baseline Record), with the `trailingSlash` line, or its absence, identical to the baseline.
    - _Requirements: 8.16, 12.7 (defence in depth), 13.13_
  - [ ] 17.12 Write the Property 26 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 17.4.
    - **Property 26: First-invalid-field focus and ARIA association match the invalid-field combination**, in `tests/contact-form-properties.test.tsx`.
    - **Validates: Requirements 8.12, 10.7**
  - [ ] 17.13 Write the Property 27 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 17.4, 17.12 (same test file).
    - **Property 27: Contact_Form never performs network, storage, console, navigation or telemetry side effects**, in `tests/contact-form-properties.test.tsx` (jsdom-observable behaviour only; triggers are "Check message" click, Enter in Name, Enter in Email, Enter in Message and Clear; no `<form>`, submit control or hidden control in the DOM). A pass shows absence of calls through the spied APIs in jsdom and is not proof of real-browser network behaviour, which is Manual QA 7(c).
    - **Validates: Requirements 8.16, 8.17, 8.18, 12.3, 12.7**
  - [ ] 17.14 Write the Property 33 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 17.4, 17.13 (same test file).
    - **Property 33: Valid check shows only the demonstration notice**, in `tests/contact-form-properties.test.tsx`.
    - **Validates: Requirements 8.13, 8.14, 12.8**
  - [ ] 17.15 Write the Property 34 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 17.4, 17.14 (same test file).
    - **Property 34: Enter in Name or Email invokes validation if and only if it is a non-composing Enter, with or without modifiers**, in `tests/contact-form-properties.test.tsx`. Vary `key`, `isComposing`, `keyCode` (13, 229, others), each of `shiftKey`, `ctrlKey`, `altKey`, `metaKey` independently, and valid and invalid field values; validation is invoked iff `key === "Enter"`, `isComposing === false` and `keyCode !== 229`, `defaultPrevented` is `true` exactly in the invoking case; Enter keydown on the Message textarea never validates and is never default-prevented.
    - **Validates: Requirements 8.22**
  - [ ] 17.16 Verify `/contact` and the delivered header
    - **Blocked by:** G1 (task 2), 17.5 to 17.15.
    - Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Against `npm run start`, run `curl -I` on `/contact` and confirm the single `Content-Security-Policy: form-action 'none'` header; run `curl -I` on `/`, `/services`, `/lookbook`, `/love-notes`, `/about`, `/book`, `/privacy` and a static asset and confirm none carries a `Content-Security-Policy` header from this change. Run `curl -I` on `/contact/` as an explicit local verification and record the observed status code, any redirect target, and whether the final response carries the `Content-Security-Policy: form-action 'none'` header; do not assume the redirect behaviour in advance, and report any outcome where the final `/contact` document lacks the header as a finding. These are local checks of the header configuration only, not evidence of Vercel delivery. A Vercel preview deployment is checked in task 21.3(h)(i) only if the user explicitly authorises that preview deployment; neither this task nor approval of the plan authorises a deployment, and without that authorisation the result is recorded exactly as `Vercel delivery not checked`.
    - **Completion criterion.** A green result here means the jsdom tests, the source scan and the header configuration pass. These prove only what they inspect: the DOM React produces under jsdom, the contents of `contact-form.tsx` and the shape of the header config. Real-browser network behaviour, Enter and Space activation, IME behaviour and CSP enforcement are checked in Manual QA 7 (task 21.3). Report it that way.
    - _Requirements: 8.16, 12.3, 12.7, 13.12, 13.13_

- [ ] 18. Checkpoint — Contact and CSP
  - **Blocked by:** G1 (task 2); sequenced after 17.
  - Ensure all tests pass, ask the user if questions arise. Verify against the approved Contact design: accessible group-and-button structure with no `<form>` and no submit control, hydration-gated controls with the static no-JavaScript fallback (WhatsApp, email and privacy links), the single `runValidation` action, Enter handling with the IME guard on Name and Email only, the demonstration-only notice, the forbidden-token source scan, and the `/contact` CSP header configuration test. Present `/contact` for review. State that jsdom tests, the source scan and the config-shape test prove only what they inspect, and that the real-browser checks in Manual QA 7 (task 21.3) remain pending. Stop for commit approval.
  - _Requirements: 8.12 to 8.25, 12.7, 13.12_

- [ ] 19. Cross-cutting tests and regression verification
  - [ ] 19.1 Write `tests/public-pages-shell.test.tsx`, `tests/public-pages-landmarks.test.tsx` and `tests/public-pages-error-boundary.test.tsx`
    - **Blocked by:** G1 (task 2), 10.3, 12.4, 14.2, 15.2, 17.5.
    - Each page renders in the shell with exactly one `h1`, no skipped heading level, no `PlaceholderPage`, unique `Metadata` per route; no page adds a second `<main>`; nav marks the active route for all five paths; a throwing child on each new page is caught by the existing `app/(public)/error.tsx`.
    - Acceptance check: `npm test` passes.
    - _Requirements: 1.1, 1.3, 1.6, 1.7, 1.11, 10.3, 11.1, 11.2, 11.6_
  - [ ] 19.2 Write `tests/public-pages-tokens.test.ts` (source scan)
    - **Blocked by:** G1 (task 2), all component and content tasks (5 to 17).
    - Scan the new `components/*`, `lib/content/*`, `lib/formatting/*`, `lib/validation/*` and `app/(public)/*` files: only allowed token literals (no hex or arbitrary magic values); `"use client"` only in `lookbook-gallery.tsx` and `contact-form.tsx` (plus existing layout files); `components/lookbook/` imports no `lib/validation/*` at runtime (type imports only); no hardcoded internal href outside `getRoute()` (including the price-enquiry and empty-catalogue `/contact` links); no re-typed Business_Config literal; no `priority` prop; `preload` only in the About artist photo; no `dangerouslySetInnerHTML`; no CSS `order`, `*-reverse` or `grid-auto-flow: dense` in `components/lookbook/`; no credentials.
    - Acceptance check: `npm test` passes; each rule demonstrated once by a temporary violation that is reverted.
    - _Requirements: 1.2, 1.4, 1.9, 1.10, 2.3, 2.7, 2.8, 7.10, 9.4, 9.11, 9.13, 11.3, 12.1, 12.2, 12.4, 13.11_
  - [ ] 19.3 Write `tests/public-pages-image-loading.test.tsx`
    - **Blocked by:** G1 (task 2), 10.3, 12.4, 14.2, 15.2, 17.5.
    - `/about` uses `preload` only when `photo` is present and never with `loading="lazy"`; no other page sets `preload`; the Lookbook has exactly the index-0 thumbnail `eager`, including after filtering; the first service card is the only `eager` image on `/services`; no `priority` anywhere.
    - Acceptance check: `npm test` passes.
    - _Requirements: 9.4, 9.10, 9.11, 9.12, 9.13, 4.9, 4.11, 13.11_
  - [ ] 19.4 Write the Property 9 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 10.2, 12.1, 14.1, 15.1.
    - **Property 9: Content image rendering is complete for every valid image**, in `tests/image-rendering.test.tsx` (Service, LookbookItem, Testimonial `clientPhoto`, ArtistProfile `photo`).
    - Check `sizes` at two levels, as the design's Property 9 specifies. **Prop level:** with a narrowly scoped stub of `next/image` that records its props, assert that every generated image, SVG and raster, passes the required non-empty `sizes` prop. **Rendered level:** with the real `next/image`, assert `sizes` and a non-empty `srcset` on the rendered `<img>` only for raster sources. For `.svg` sources assert that `sizes` and `srcset` are absent (Next.js 16 serves SVGs unoptimised), and still assert `alt`, `width` and `height`. Never require a rendered `sizes` attribute on an SVG.
    - **Validates: Requirements 3.13, 4.10, 9.1, 9.3**
  - [ ] 19.5 Write the Property 28 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 19.4 (same test file), 10.2, 12.1.
    - **Property 28: Concept-artwork alt prefix and caption**, in `tests/image-rendering.test.tsx`.
    - **Validates: Requirements 9.5, 9.6**
  - [ ] 19.6 Write the Property 30 test (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 19.5 (same test file), 10.2, 12.1.
    - **Property 30: Content-image alt text follows the `ContentImage`/`DecorativeImage` kind discriminant**, in `tests/image-rendering.test.tsx`.
    - **Validates: Requirements 10.5**
  - [ ] 19.7 Write the Property 29 test, Services and Testimonial-area portions (Blocked by G2)
    - **Blocked by:** G2 (task 3), G1 (task 2), 10.2, 14.1.
    - **Property 29: Accessible names are present for data-driven interactive elements**, in `tests/accessible-names.test.tsx`, covering the Service booking link and the Testimonial-area link, as the design's file table assigns. The Lookbook thumbnail-trigger portion of Property 29 is written in `tests/lookbook-gallery.test.tsx` by task 12.18, matching the design. All three element kinds are covered across 12.18 and 19.7.
    - **Validates: Requirements 10.4**
  - [ ] 19.8 Baseline-aware regression verification of Spec 01 and Spec 02
    - **Blocked by:** G1 (task 2), task 1 (the Baseline Record), all implementation tasks.
    - Compare the final state against the **Baseline Record from task 1**, not against an assumed clean tree. Re-run `git status --porcelain --untracked-files=all`, `git diff --stat` and the `git hash-object` / last-commit checks for every path in the record. Any difference from the baseline must be attributable to a file this spec is allowed to change (the five route pages, the new directories, `next.config.ts` `headers()`, the docs named in the guardrails, `package.json` and the lockfile through G1 to G3, `eslint.config.mjs` through G3). Unrelated uncommitted changes that were present in the baseline must still be present and untouched. Do not discard, reset, stash, stage or commit any pre-existing work.
    - Confirm the pre-existing test files (`business-config`, `focus-and-motion`, `footer`, `hero-section`, `home-page`, `homepage-assets`, `homepage-content`, `homepage-tokens`, `mobile-nav`, `page-container`) pass unmodified. Confirm against the baseline: the homepage components, `lib/content/homepage.ts`, `lib/content/homepage-images.ts` and `app/(public)/page.tsx` are unchanged; the shell (`app/(public)/layout.tsx` and `components/layout/*`) is unchanged; `lib/config/page-metadata.ts` is unchanged; the `/your-art`, `/book`, `/privacy`, `/terms` routes still render and `PlaceholderPage` is not deleted; no `app/admin` route or admin boundary change exists (compare with the baseline "none" or the recorded files); the five target routes no longer import `PlaceholderPage`; nav links and active-route marking still work for all five routes.
    - Acceptance check: `npm test` passes with the baseline counts plus the new tests; `git diff --check` passes.
    - _Requirements: 11.1, 11.2, 11.5, 11.7, 13.12_

- [ ] 20. Static-rendering verification of all five routes
  - **Blocked by:** G1 (task 2); sequenced after 19.
  - From a clean `.next`, run `npm run build` and confirm `/services`, `/lookbook`, `/love-notes`, `/about` and `/contact` are all statically rendered (no `cookies()`, `headers()`, `force-dynamic` or uncached fetch in page code). Confirm the `/contact` CSP `headers()` config entry did not make the route dynamic.
  - Acceptance check: build exits 0; the route listing is recorded in the task notes.
  - **Task notes (static-rendering verification):** Verified on 2026-12-19. After confirming no Node process was running, the ignored `.next/` directory was deleted (user-authorised) and its absence confirmed. `npm run build` (`next build`, Next.js 16.4.6, Turbopack) was then run with `NEXT_TELEMETRY_DISABLED=1` set for that command only. It exited 0 with no errors or warnings: compiled successfully in 7.8 s, finished TypeScript in 10.4 s, and generated static pages (13 of 13) in 1,397 ms. Route listing as printed, every route marked ○ (Static, prerendered as static content):
    - ○ `/`
    - ○ `/_not-found`
    - ○ `/about`
    - ○ `/book`
    - ○ `/contact`
    - ○ `/lookbook`
    - ○ `/love-notes`
    - ○ `/privacy`
    - ○ `/services`
    - ○ `/terms`
    - ○ `/your-art`

    All five Spec 03 routes (`/services`, `/lookbook`, `/love-notes`, `/about`, `/contact`) are statically rendered, so Requirement 13.13 is met. `/contact` remains static with its CSP `headers()` configuration (`Content-Security-Policy: form-action 'none'`). No route is marked dynamic (ƒ). The build listed 11 routes and generated 13 static pages. `.next/prerender-manifest.json` has 13 prerendered entries: the 11 listed routes plus `/_global-error` and `/favicon.ico`. It has no dynamic routes. `.next/app-path-routes-manifest.json` maps the same routes and includes no `app/admin` or API route. These counts match the Task 1 baseline. A read-only source scan of the five route folders, their content components, `lib/content/`, `lib/formatting/` and `lib/validation/` (51 files) found no `cookies()`, `headers()`, `connection()`, `force-dynamic`, dynamic or revalidate route-segment export, `fetch(` or other request-dependent API. `next.config.ts` was excluded from that scan because its `headers()` is configuration, not page code. This is local build evidence only. Vercel and CDN delivery and real-browser behaviour were not verified here (`Vercel delivery not checked`).
  - _Requirements: 13.13_

- [ ] 21. Manual Browser QA (must be performed and recorded in a real browser; jsdom is not a substitute)
  - **Blocked by:** G1 (task 2); sequenced after 20.
  - Record date, browser and version, viewport and result for every item in `docs/PUBLIC_PAGES_QA.md` (a new QA log; documentation only). Use `npm run build` then `npm run start`. Playwright is out of scope.
  - [ ] 21.1 Responsive layout, overflow, zoom and hydration layout shift (design Manual QA 1, 2, 9)
    - All five pages at 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px: no horizontal scroll; Lookbook columns 1 below 768, 2 from 768, 3 from 1024; 200% text zoom usable. **Layout shift (Manual QA 9):** the Lookbook filter bar causes no visible jump (reserved space); on Contact, the static paragraph is replaced by the group of controls after hydration, which shifts content below it once. Observe it at 375 and 1280 px on the throttled profile (Slow 3G plus 6x CPU slowdown), accept it if small, and add a `min-height` token to the Contact form section if it is visually jarring. Record the min-height decision in the QA log. Fix defects within the design and re-verify.
    - _Requirements: 1.8, 4.2, 10.9_
  - [ ] 21.2 Keyboard, focus, Lookbook order, Lightbox, reduced motion and no-JavaScript Lookbook (design Manual QA 3, 4, 5, 6, 8)
    - Tab order and visible focus on all five pages; filter buttons with Enter and Space; Lookbook visual versus Tab and Lightbox order at each column count with unique trigger names; Lightbox in a real browser (initial focus, Tab trapping, background not focusable or clickable, Escape, Close, backdrop, focus return, scroll lock and release, no stuck state after navigating away or Back); reduced-motion removes the filter fade and Lightbox transitions; JavaScript disabled shows the complete gallery with no operable filter or enlarge control (the reserved filter-bar gap is acceptable).
    - _Requirements: 1.9, 1.10, 4.15, 4.16, 5.3 to 5.7, 5.13, 10.2, 10.8_
  - [ ] 21.3 Contact_Form (group of controls) and CSP header in a real browser (design Manual QA 7(a) to 7(h))
    - (a) **JavaScript off:** the Contact section shows only the static explanation, the working WhatsApp and email links and the privacy link, and these links work. Inspect **only the Contact section** (the element containing the "Message form (demonstration)" heading and its paragraph) in the Elements panel, not the whole document: within that section there is no `input`, `textarea`, `button`, `role="group"` or `<form>`. Controls elsewhere on the page (site header, navigation, mobile-menu toggle, footer) belong to the Application_Shell and are out of scope. The URL stays unchanged.
    - (b) **Before hydration with JavaScript on** (hard reload on a throttled Slow 3G plus 6x CPU slowdown profile): the Contact section contains no form control until hydration completes; the links remain usable; after hydration the group and controls appear and are interactive.
    - (c) **Buttons and Enter key after hydration:** clicking "Check message" and pressing Enter in Name or Email, with valid and invalid input, never changes the URL, adds no `?` or fragment, never reloads the page, and the Network panel (Preserve log on, All selected) shows **zero** new requests; inline errors or the demonstration notice appear; focus lands on the first invalid field. Shift+Enter (and, where the platform allows, Ctrl+Enter or Cmd+Enter) in Name or Email also runs validation. Enter in Message inserts a newline and does not validate. **Physical keyboard activation of both buttons:** Tab to "Check message", press Enter, then Space; Tab to "Clear", press Enter, then Space; record for each key whether the button activated (validation ran, or the fields cleared), with browser and version. This is the only verification of real Enter and Space activation. "Clear" resets everything. **Target size (Requirement 8.7):** in DevTools (box model or computed size) measure the Name input, Email input, Message textarea, "Check message" button and "Clear" button at 375 and 1280 px and confirm each is at least 44 × 44 CSS px; record the measured sizes.
    - (d) **Real IME composition:** with a real IME (for example Japanese or Chinese Pinyin), type in Name, confirm a composition with Enter and verify validation is **not** invoked by that confirming Enter and no error appears; then press Enter again outside composition and verify validation runs. Record browser, OS and IME for each attempt in Safari, Chrome and Firefox where available; if no IME is available, record "real IME check not performed" explicitly. This is the only verification of the `keyCode === 229` assumption.
    - (e) **Keyboard and screen-reader pass of the group:** Tab order is Name, Email, Message, Check message, Clear; the group name is announced on entering it; each label, the "Required" marker, the invalid state and the inline error are announced; the demonstration notice is announced through its status region; the browser's own validation bubble never appears. Do not claim screen-reader testing unless one was used.
    - (f) **Autofill:** record whether the browser offers saved name and email through `autocomplete`.
    - (g) **No hidden controls:** in the Elements panel confirm the hydrated section contains no `<form>`, `input[type=hidden]`, honeypot-like field or hidden control, and no `submit` event is logged (for example with `monitorEvents(document, "submit")` in the console) during any interaction above.
    - (h) **CSP header delivery and enforcement** (defence in depth only; it does not test the safety of the group-and-button architecture). (i) *Header delivered:* against a local production build (`npm run build` then `npm run start`), run `curl -I <origin>/contact` (or DevTools Network, Response Headers) and confirm `Content-Security-Policy: form-action 'none'` with exactly that value and no other directive; also check `curl -I <origin>/contact/` and record the redirect target and final response. Record this as local header-configuration evidence. **Vercel delivery:** a Vercel preview deployment may be performed only if the user explicitly authorises that preview deployment; approving the specification, this task or any checkpoint does not authorise a deployment, a preview environment or any external publication. Ask the user before deploying. If authorised, repeat the same `curl -I` checks against the preview origin and record them as Vercel delivery evidence. Otherwise record the result exactly as: `Vercel delivery not checked`. (ii) *Other routes unaffected:* `curl -I` on `/`, `/services`, `/lookbook`, `/love-notes`, `/about`, `/book`, `/privacy` and a static asset, confirming none carries a `Content-Security-Policy` header from this change. (iii) *Browser enforcement:* on the real `/contact` page from the production build, insert a throwaway GET form from the DevTools console to simulate a form accidentally added (for example `document.body.insertAdjacentHTML("beforeend", '<form id="csp-probe" method="get" action="/contact?csp-probe=1"><button type="submit">probe</button></form>')`), then click its button or call `document.getElementById("csp-probe").requestSubmit()`. Expect a console report of a refused form submission citing `form-action 'none'`, the URL unchanged, no document request in the Network panel and the page still loaded; remove the probe afterwards. The same probe on `/services` (no header) is expected to navigate, confirming the header is what blocks it. This uses only the DevTools console and changes no shipped code. (iv) *No violation in normal use:* with the console open and Preserve log on, use the Contact_Form with valid input, invalid input, Enter in Name and Email, "Check message" and "Clear", and confirm no CSP violation message and no other console error appears; activate the WhatsApp, email and Instagram links on `/contact` with the header present and confirm they still work (a link navigation is not a form submission). Record browser names and versions for each step.
    - Record results as observations per browser and version. Any browser or deployment where (c) shows a navigation or request, or (h) shows a missing header, is reported to the user as a finding.
    - _Requirements: 8.12, 8.13, 8.16, 8.17, 8.18, 8.19, 8.21, 8.22, 8.23, 8.24, 8.25, 10.7, 12.3, 12.7_
  - [ ] 21.4 Record outcomes, defects and open items
    - Summarise results in `docs/PUBLIC_PAGES_QA.md` (including a summary of the Baseline Record from task 1); list any check not performed and why; do not claim screen-reader testing unless one was used.
    - _Requirements: 10.1 to 10.9, 13.12_

- [ ] 22. Update documentation
  - **Blocked by:** G1 (task 2); sequenced after 21.
  - Update `docs/IMAGE_MANIFEST.md` (confirm the table from task 7.6 matches the content sources and the loading decisions), `docs/ASSUMPTIONS.md` (demonstration content for services, lookbook and testimonials; absent price, duration, artist and address; the `PRICE_ENQUIRY_MESSAGE` wording assumption; the Contact_Form is a demonstration group of controls with no `<form>` (Option 2, 2026-11-30); the approved `/contact` CSP header as defence in depth; image reuse, no new photography; open items such as the `keyCode === 229` IME assumption confirmed only by Manual QA 7(d)), `docs/ROADMAP.md` (mark this spec complete and note the dependencies installed by G1 to G3), and a short `README.md` note listing the new directories (`components/public-pages/`, `components/services/`, `components/lookbook/`, `components/love-notes/`, `components/about/`, `components/contact/`, `lib/validation/`, `lib/content/sources/`, `lib/formatting/`, `types/content.ts`).
  - Acceptance check: `git diff` of the docs shows only these additions; every file and identifier named exists.
  - **Task notes (sequencing deviation):** On 2026-12-21 the user approved starting Task 22 before Task 21 is complete, as a recorded deviation from the Task Dependency Graph (wave 54 after wave 53). Task 21 manual browser QA is **deferred, not completed or waived**, and its checkboxes stay unticked. The only Task 21 evidence so far is a general user visual review recorded in `docs/PUBLIC_PAGES_QA.md`, plus partial user-reported Task 21.1 results (C1 horizontal overflow, where the 1280, 1440 and 1920 px results are unconfirmed because the Edge device toolbar stopped at 1232 px during C2; and C2 Lookbook columns at 375, 390, 430, 768 and 1024 px) that were reported in conversation but are not yet recorded in `docs/PUBLIC_PAGES_QA.md`. The rest of 21.1 and all of 21.2 to 21.4 remain pending. Because of this, `docs/ROADMAP.md` records "Implementation complete; manual browser QA (Task 21) and final checkpoint (Task 23) pending." and does not claim the spec is complete. Task 23 remains pending until it is actually performed.
  - _Requirements: 9.7, 12.8, 13.12_

- [ ] 23. Final checkpoint — verification, requirements walk-through and scope review
  - **Blocked by:** G1, G2, G3 (tasks 2 to 4); sequenced after 22. The 13.14 confirmation depends on task 8 (G3).
  - From a clean `.next` run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`; confirm all exit 0 and all five routes are static. Confirm task 21 results are recorded in `docs/PUBLIC_PAGES_QA.md`. Confirm the Requirement 13.14 mechanism from task 8 is active. Confirm with `git status` and `git diff --stat`, compared against the Baseline Record, that changes are limited to the files this plan names, that dependency changes are limited to what G1 to G3 approved, that the only `next.config.ts` change is the `/contact` `headers()` entry and its `trailingSlash` setting (or absence) still matches the Baseline Record, that pre-existing unrelated work is untouched, that no Supabase, booking, admin, backend or invented fact exists, and that `git diff --check` passes.
  - Walk the Requirements Coverage table below and report any requirement without a passing implementation and verification. **Report Requirements 8.16 and 12.7 as met by construction** (design: "Network and persistence boundary"): the Contact interaction has no `<form>`, no submit control, no submit event and no navigation mechanism, and the component contains no network, storage, logging or telemetry code. State plainly the limits of the evidence: the jsdom tests prove only the DOM and spied-API behaviour under jsdom, the source scan proves only the contents of `contact-form.tsx`, the config-shape test proves only the header configuration, and real-browser network, keyboard, IME and CSP behaviour rest on the Manual QA 7 results in `docs/PUBLIC_PAGES_QA.md`. The design does not defend against script already running in the page or a compromised dependency. Ensure all tests pass, ask the user if questions arise. Stop for commit approval.
  - **Task notes (sequencing deviation):** On 2026-12-21 the user approved Task 23 proceeding while Task 21 remains **deferred, not completed or waived**, as a recorded deviation from the Task Dependency Graph (wave 55 after waves 50 to 53). Requirements whose verification depends on Task 21 are reported as implemented where the implementation and automated checks support it, with real-browser verification pending. Task 23 does not claim that all manual QA, or the whole specification, has passed, and its final status discloses the outstanding browser QA.
  - **Task notes (verification, 2026-12-21):** The production server had already exited, and no Node process was running. The ignored `.next/` was deleted (user-authorised) and its absence confirmed. Results:
    - `npm run typecheck`: exit 0. `npm run lint`: exit 0, no problems; the `@eslint-community/eslint-comments/require-description` rule is configured as `"error"` in `eslint.config.mjs`, so Requirement 13.14 is enforced. `npm test`: exit 0, 48 test files and 1,118 tests passed. `npm run build` (Next.js 16.4.6, Turbopack): exit 0, no warnings, 13 of 13 static pages; all 11 listed routes, including `/services`, `/lookbook`, `/love-notes`, `/about` and `/contact`, marked ○ (Static).
    - `git status --porcelain --untracked-files=all`: modified `tasks.md`, `README.md`, `docs/ASSUMPTIONS.md`, `docs/ROADMAP.md`; untracked `docs/PUBLIC_PAGES_QA.md` and the seven Task 19 test files. `git diff --stat`: 4 files, 119 insertions, 0 deletions (documentation only). `git diff --check`: exit 0, no whitespace errors. `next.config.ts`, `package.json`, `package-lock.json` and `eslint.config.mjs` have no uncommitted changes; their committed changes against the Baseline Record were verified in task 19.8 (the `/contact` `headers()` entry only, `trailingSlash` not set, and G1 to G3 dependencies only).
    - A source scan of `app/`, `components/`, `lib/` and `types/` found no Supabase, Resend, `"use server"`, `process.env` or `fetch(` code (only comments about a future Supabase swap), no `app/admin`, no `app/api` and no route handler. Invented facts are guarded by the content-source tests, which passed.
    - Requirements coverage: every requirement has an implementation and passing automated checks, except where verification depends on Task 21, which remains pending (see `docs/PUBLIC_PAGES_QA.md`). Those are 1.8, 1.9, 1.10, 4.2, 4.12 (reduced motion), 4.15, 4.16, 5.3 to 5.7, 5.13, 8.7 (measured size), 8.12 to 8.18 and 8.25 (real-browser network and no-JavaScript behaviour), 8.22 (real IME), 8.24 (real Enter and Space), 10.1 (contrast, not measured), 10.2, 10.6 (measured size), 10.8, 10.9, and CSP enforcement (defence in depth). Requirements 8.16 and 12.7 are met by construction. That evidence comes from jsdom, the source scan and the config-shape test only, and it does not cover script already running in the page or a compromised dependency.
    - "Task 21 results are recorded in `docs/PUBLIC_PAGES_QA.md`": **not fully met**. Only a general visual review and partial user-reported 21.1 C1 and C2 results are recorded, and Task 21 is deferred.
    - Status: automated verification complete; manual browser QA (Task 21) deferred. Feature Spec 03 is not claimed complete.
  - _Requirements: 1.1 to 13.14_

## Requirements Coverage

| Requirement | Implementation tasks | Verification tasks |
|---|---|---|
| 1 Shared page foundations | 5.3, 10.3, 12.4, 14.2, 15.2, 17.5 | 19.1, 19.2, 20, 21.1, 21.2 |
| 2 Typed data models and DAL | 5.1, 6.1 to 6.5, 7.1 to 7.3 | 6.2 to 6.8, 7.4, 7.5, 19.2 |
| 3 Services page | 5.2, 10.1 to 10.3 | 5.2, 10.4 to 10.9, 19.3, 19.4 |
| 4 Lookbook layout and filters | 5.1, 12.1, 12.3, 12.4 | 12.5, 12.7 to 12.11, 12.17, 12.18, 19.3, 21.1, 21.2 |
| 5 Lightbox | 12.2 | 12.6, 12.12 to 12.16, 21.2 |
| 6 Love Notes | 6.4, 7.2, 14.1, 14.2 | 7.4, 14.3 to 14.7, 6.8 |
| 7 About | 6.5, 7.2, 15.1, 15.2 | 7.4, 15.3 to 15.6 |
| 8 Contact (8.1 to 8.9, 8.10 to 8.25) | 17.1, 17.3, 17.4, 17.5, 17.11 | 17.1, 17.2, 17.6 to 17.10, 17.12 to 17.16, 21.1, 21.3 |
| 9 Images | 7.1, 7.6, 5.3, 12.1, 15.1 | 7.6, 19.3 to 19.5, 22 |
| 10 Accessibility | 5.3, 12.1 to 12.3, 17.4 | 12.5, 12.6, 12.18, 17.7, 17.8, 17.12, 19.1, 19.6, 19.7, 21.1 to 21.4 |
| 11 Navigation and integration | 10.3, 12.4, 14.2, 15.2, 17.5 | 19.1, 19.8 |
| 12 Security and privacy (12.3, 12.7, 12.8 for Contact) | 17.4, 17.11, 19.2 | 17.6 to 17.9, 17.11, 17.13, 17.14, 17.16, 19.2, 21.3 |
| 13 Quality verification | 5.2, 8, 17.11 | 13.1 to 13.14 via 6, 7.4, 10, 12, 14, 15, 17, 19, 20, 23 |

Requirement 8 criterion map: 8.1 to 8.6 (17.3, 17.10), 8.7 (channel links: 17.3, 17.10; Name, Email, Message, "Check message" and "Clear": 17.4, 17.8 class assertions, 21.3(c) measured size), 8.8 and 8.9 (17.5, 17.10), 8.10 (17.4, 17.6, 17.8), 8.11 (17.1, 17.2), 8.12 (17.4, 17.7, 17.12), 8.13 and 8.14 (17.4, 17.7, 17.14), 8.15 (17.4, 17.8), 8.16 to 8.18 (17.4, 17.7, 17.9, 17.13, 17.11 as defence in depth), 8.19 (17.4, 17.6, 17.9), 8.20 (17.5 is the single owner of the `/privacy` link; verified by 17.6 and 17.10), 8.21 (17.4, 17.6, 17.8, 17.9), 8.22 (17.4, 17.7, 17.9, 17.15), 8.23 (17.4, 17.7, 17.8), 8.24 (17.4, 17.8, 17.9), 8.25 (17.4 static fallback paragraph and links, 17.5 `/privacy` link; verified by 17.6, 17.10 and 21.3(a)). Manual QA 7 (task 21.3) covers real-browser behaviour for 8.7 (measured target size), 8.12 to 8.18, 8.22 to 8.24 and 8.25.

Requirements 13.1 to 13.14 map as follows: 13.1 (6.2 to 6.5), 13.2 (7.4), 13.3 (5.2), 13.4 (12.5, 12.6), 13.5 (17.1, 17.7, 17.8, 17.9, 17.12, 17.14, 17.15), 13.6 (17.6, 17.7, 17.13), 13.7 (17.10), 13.8 (6.4, 7.4), 13.9 (6.5, 15.3), 13.10 (12.5), 13.11 (19.2, 19.3), 13.12 (every task and 23), 13.13 (10.3, 12.4, 14.2, 15.2, 17.5, 17.11, 20), 13.14 (4, 8).

Requirements 8.16 and 12.7 are met by construction (no `<form>`, submit control or submit event; no network, storage or logging code in the component), with the limits of jsdom, source-scan and config-shape evidence stated in task 17.16 and task 23. The `/contact` CSP header is defence in depth outside the requirements.

No requirement is left uncovered. Gaps and caveats are recorded in the Notes below.

## Baseline Record (to be filled in by Task 1; empty until Task 1 runs)

This section lives in the spec file, not in application source, so recording it changes no code. Task 19.8 and task 23 compare the final state against it. Do not discard, reset, stash, stage or commit any pre-existing work recorded here.

Recorded by Task 1 on 2026-11-30. Inspection used read-only commands. The checks run were `npm run lint`, `npm test`, `npm run typecheck`, and `npm run build` after the user-authorised deletion of `.next/`.

- **HEAD commit:** `4e83168ae7d78be204d124ebf528b407d5a7026f` (`4e83168 feat: implemented spec2 homepage feature`). This is the design's inspected commit.
- **`git status --porcelain --untracked-files=all` output** (captured before the Baseline Record was edited):
  ```
  ?? .kiro/specs/nail-up-public-pages/.config.kiro
  ?? .kiro/specs/nail-up-public-pages/design.md
  ?? .kiro/specs/nail-up-public-pages/requirements.md
  ?? .kiro/specs/nail-up-public-pages/tasks.md
  ```
  No tracked file is modified, staged or deleted. The working tree is **not** clean: the four Spec 03 files above are untracked.
- **`git diff --stat` output:** empty (no unstaged changes to tracked files).
- **Ignored paths present** (`git status --porcelain --ignored=matching`): `.next/` (an existing build output, last written 2026-11-28 00:29–00:35), `next-env.d.ts`, `node_modules/`, `others/`, `tsconfig.tsbuildinfo`. None was inspected in depth, modified or deleted. `others/` is pre-existing ignored content unrelated to this spec.
- **Pre-existing uncommitted work, to be left untouched:** only the four untracked Spec 03 files (this spec's own documents) and the ignored paths above. There are no modified tracked files and no unrelated uncommitted application work. None of it is to be discarded, reset, stashed, staged or committed by this plan.
- **`app/admin/`:** none. The directory does not exist and has no tracked or untracked files.
- **Protected directory contents (recursive).** These were enumerated with `git ls-files -co --exclude-standard`. They match the on-disk count (40 files, no ignored extras):
  - `components/home/`: 15 files.
  - `components/layout/`: 12 files.
  - `lib/config/`: 2 files.
  - `tests/`: 11 files.
- **Per-path baseline.** Columns are path, tracked state, `git status`, last-commit hash (`git log -1 --format=%h`) and working-tree hash (`git hash-object`). Every path is tracked and clean.

  | Path | Tracked | Status | Last commit | `git hash-object` |
  |---|---|---|---|---|
  | `app/(public)/page.tsx` | tracked | clean | 4e83168 | 93fd314e453e0eff30664b8fd8d01be3cef03c4a |
  | `app/layout.tsx` | tracked | clean | 317478f | f81f8acda7488e686fe9d742f08a87f226939aff |
  | `app/(public)/layout.tsx` | tracked | clean | 97cdb98 | bbcab9cb99332bbcc95fde35660e6af10223712a |
  | `app/(public)/error.tsx` | tracked | clean | 28d69c4 | bde910f26fe0e320e47493b3a3339f55837c37d1 |
  | `app/error.tsx` | tracked | clean | 28d69c4 | 2d83c619bc8dc56d8908f8b3746b6640cb9f6fb7 |
  | `app/globals.css` | tracked | clean | 4e83168 | f20ae88918e2bdbb7909dfb9d569dea2c9b7f03a |
  | `lib/content/homepage.ts` | tracked | clean | 4e83168 | add216be724560a5b866e7fecf65df6aaaaebddf |
  | `lib/content/homepage-images.ts` | tracked | clean | 4e83168 | e316fe70fc9221dda156d9eaae9ec4cf8549500a |
  | `lib/config/business.ts` | tracked | clean | eb41fc5 | c3bc0a2da8e846ecb54193622199fa2051dffe61 |
  | `lib/config/page-metadata.ts` | tracked | clean | 1ba641a | ecbc5760f32507b11e569e9d61e0a6100e661ba1 |
  | `next.config.ts` | tracked | clean | bf144c5 | e9ffa3083ad279ecf95fd8eae59cb253e9a539c4 |
  | `package.json` | tracked | clean | db5e6cc | 47603335d375aa98677bf8f146aa046118a9a06d |
  | `package-lock.json` | tracked | clean | db5e6cc | 68dc488d47757b77d756251b333da3b910d3297c |
  | `eslint.config.mjs` | tracked | clean | bf144c5 | 05e726d1b4201bc8c7716d2b058279676582e8c0 |
  | `components/home/booking-cta-section.tsx` | tracked | clean | 4e83168 | 368fdedd5a8478f5b00d54467386f9b1b990b328 |
  | `components/home/brand-intro-section.tsx` | tracked | clean | 4e83168 | 21ff3b4a532b2a6332251fc992123acbab3c3be1 |
  | `components/home/client-canvas-section.tsx` | tracked | clean | 4e83168 | 3d330037c3e4cb86d0f46d5f8166dfb192a10575 |
  | `components/home/cta-link.tsx` | tracked | clean | 4e83168 | 82510670878f55c714dbfafb7a2f31f41efe1411 |
  | `components/home/demo-notice.tsx` | tracked | clean | 4e83168 | cb3ef9770e71134ae0adcdff64f4956f03d30017 |
  | `components/home/editorial-image.tsx` | tracked | clean | 4e83168 | de1dc565c2e3aa19d0a53f2e07e013764f0bc0cf |
  | `components/home/featured-services-section.tsx` | tracked | clean | 4e83168 | 30ec3a0d99759f191282f073c2f0b17810da8d18 |
  | `components/home/hero-section.tsx` | tracked | clean | 4e83168 | abc12bc890ba8ba1e603f590db2136695e612db0 |
  | `components/home/home-section.tsx` | tracked | clean | 4e83168 | 20109c78102bb8533657883203aac0a788408f39 |
  | `components/home/how-it-works-section.tsx` | tracked | clean | 4e83168 | 768d7cee6992beaae2808c0c20423a0599c7acb0 |
  | `components/home/instagram-showcase-section.tsx` | tracked | clean | 4e83168 | 3f349bb73ad03631d8581b9e03f0f16417c4a174 |
  | `components/home/love-notes-section.tsx` | tracked | clean | 4e83168 | c6725f814b0988db065c28d9e7c249f735b445f3 |
  | `components/home/meet-the-artist-section.tsx` | tracked | clean | 4e83168 | 938b9fdae74078184461b2077ee34c86aafcc6aa |
  | `components/home/signature-artistry-section.tsx` | tracked | clean | 4e83168 | 83a3de87cef24da17329e3908ec4554bb65b9b24 |
  | `components/home/your-art-section.tsx` | tracked | clean | 4e83168 | 59ff5b79fc75b3d428cbd86ecad4c4d7166373bf |
  | `components/layout/announcement-bar.tsx` | tracked | clean | 97cdb98 | fb459bbdf9acd98b9f813a19d07deb3e37ce8cac |
  | `components/layout/book-cta.tsx` | tracked | clean | 97cdb98 | ce724a1401da540bce3cb712084fd759572c25a4 |
  | `components/layout/error-state.tsx` | tracked | clean | 28d69c4 | b6d6d3cc560a673d7417bd2f8d27607c564e7dfa |
  | `components/layout/footer.tsx` | tracked | clean | 97cdb98 | 99667312992a36e5a18a452319e878bbe175b129 |
  | `components/layout/header.tsx` | tracked | clean | 97cdb98 | 440227eea2a7db082645e3cb7696d8a00e5322e8 |
  | `components/layout/main-nav.tsx` | tracked | clean | 97cdb98 | 1c2236fc605b6476056c91a28a4fc456a937d874 |
  | `components/layout/mobile-nav.tsx` | tracked | clean | 97cdb98 | 1c412ab434dcf6ba2174e7290880cd149ca57036 |
  | `components/layout/nav-link.tsx` | tracked | clean | 97cdb98 | 265a44061c06c0ef8b0df26131f5666167fdca51 |
  | `components/layout/page-container.tsx` | tracked | clean | f9924c0 | 316dbc875a4f1dd6c54fb393a09b7912bb0308ec |
  | `components/layout/placeholder-page.tsx` | tracked | clean | 1ba641a | eea3d8741e3fd302a8d5110385c85811de837be2 |
  | `components/layout/social-links.tsx` | tracked | clean | 97cdb98 | d5072d3bd7c4e5f71c5be65854caee34b8a6716d |
  | `components/layout/wordmark.tsx` | tracked | clean | 97cdb98 | 3cd3fea10ea35ebdda8e49ecd25d6d77e460a0d5 |
  | `tests/business-config.test.ts` | tracked | clean | 6d2373d | ceb0f319498ed920e944377381c6cadc6faf3550 |
  | `tests/focus-and-motion.test.ts` | tracked | clean | a47c8b9 | f41a0a9f4bee10ff2b585fda987bb336ca138941 |
  | `tests/footer.test.tsx` | tracked | clean | 7020088 | 7806f232635a1ac9b034d2152c598db9f306a04b |
  | `tests/hero-section.test.tsx` | tracked | clean | 4e83168 | 6d880702294fe04b0c9e6efe689bddb65dda5a12 |
  | `tests/home-page.test.tsx` | tracked | clean | 4e83168 | 80e40cde553eec4e08d2169016d48ffa1b4f68a4 |
  | `tests/homepage-assets.test.ts` | tracked | clean | 4e83168 | 65a3f4cc5cdf32a487111fbd5ab266ecff08daa9 |
  | `tests/homepage-content.test.ts` | tracked | clean | 4e83168 | b059adea4449f1c015ad58806337a5e4acb71474 |
  | `tests/homepage-tokens.test.ts` | tracked | clean | 4e83168 | 2201fa3b9509f8d24dc61a37f9845cee5aa87a9a |
  | `tests/mobile-nav.test.tsx` | tracked | clean | a47c8b9 | 69eec5cdf4cee01782fdd5344b628d7de0a3ca04 |
  | `tests/page-container.test.tsx` | tracked | clean | 3dfd2f6 | 9ad61602a897feb9f4e2cc695744f51a50af2e56 |
  | `tests/setup.ts` | tracked | clean | db5e6cc | 1c6336e2884cb51580172cc9f1faf28bcc2c080f |

- **Test baseline:**
  - `npm run lint` (`eslint .`): exit 0, no reported problems.
  - `npm test` (`vitest --run`, Vitest 4.1.12): exit 0, 10 test files passed (10) and 169 tests passed (169). Vite printed a non-failing warning that `vitest.config.ts` uses ESM syntax in a file loaded as CommonJS. This is pre-existing and was not repaired. Vitest may update its own cache under the ignored `node_modules/.vite/`.
  - `npm run typecheck` (`next typegen && tsc --noEmit`): **exit 0.** It printed "Generating route types... Types generated successfully". `tsc` reported no errors and no warnings. With the user's authorisation, it regenerated files in the ignored `.next/types/` and updated the ignored `tsconfig.tsbuildinfo`.
  - `npm run build` (`next build`, Next.js 16.4.6, Turbopack): **exit 0, from a clean `.next`.** The user authorised deleting the existing ignored `.next/` first. It was deleted, and its absence was confirmed before the build. Results:
    - `next.config.ts` ran in 123 ms.
    - Compiled successfully in 5.8 s.
    - TypeScript finished in 5.3 s.
    - Generated 13 of 13 static pages.
    - No warnings or errors were printed.
    - Every route is static (○, prerendered as static content): `/`, `/_not-found`, `/about`, `/book`, `/contact`, `/lookbook`, `/love-notes`, `/privacy`, `/services`, `/terms`, `/your-art`.
  - **After the checks:**
    - `git status --porcelain --untracked-files=all` is unchanged: only the four untracked Spec 03 files.
    - `git diff --stat` is empty.
    - The ignored paths are unchanged (`.next/` regenerated, `next-env.d.ts`, `node_modules/`, `others/`, `tsconfig.tsbuildinfo`), and `others/` is still present.
    - The `git hash-object` values of `next.config.ts`, `package.json`, `package-lock.json`, `eslint.config.mjs` and `app/(public)/page.tsx` still match the table above.
- **Dependency baseline:**
  - `package.json` direct `dependencies`: `next` 16.4.6, `react` 19.3.0, `react-dom` 19.3.0.
  - Direct `devDependencies`: `@tailwindcss/postcss` 4.3.5, `@testing-library/dom` 10.4.2, `@testing-library/react` 16.3.3, `@types/node` 20.19.43, `@types/react` 19.3.0, `@types/react-dom` 19.3.0, `eslint` 9.39.5, `eslint-config-next` 16.4.6, `jsdom` 31.0.1, `tailwindcss` 4.3.5, `typescript` 5.9.3, `vitest` 4.1.12.
  - `overrides`: `@typescript-eslint/typescript-estree` → `minimatch` 11.0.8.
  - `zod` is **not** a direct dependency. It is present only transitively as `zod@4.6.7`, via `eslint-config-next@16.4.6` → `eslint-plugin-react-hooks@7.1.1` (directly and via `zod-validation-error@4.0.2`), according to `npm ls`.
  - `fast-check`, `@eslint-community/eslint-plugin-eslint-comments` and `eslint-plugin-eslint-comments` are **not installed**, either directly or transitively.
- **`next.config.ts` `trailingSlash` setting, exactly as found:** **not set.** The file is `const nextConfig: NextConfig = { /* config options here */ };` with no keys, so it has no `trailingSlash`, no `headers` and no other option. Task 17.11 must keep `trailingSlash` not set.
- **`eslint.config.mjs`:** extends `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript`, plus one `globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"])`. It has no custom rule.
- **Next.js documentation re-read** (installed 16.4.6):
  - **`image.md`:** `preload` is for an LCP or above-the-fold image and is not used with `loading` or `fetchPriority`. `priority` is deprecated since v16. `loading` defaults to `lazy`.
  - **`headers.md`:** `headers()` returns `source` and `headers`, with optional `basePath`, `locale`, `has` and `missing`. Headers are checked before the filesystem, and the last matching key overrides.
  - **`trailingSlash.md`:** by default a trailing-slash URL redirects to the version without it.

## Notes

- Gates G1 to G3 are decisions for the user. This plan installs nothing and changes no package file. Each gate task performs the install only after approval, pinned to the latest stable version verified at that time, and records it.
- All Property test sub-tasks are required (the existing specs do not mark tests optional) and are Blocked by G2. If G2 is declined, ask the user how to proceed; do not substitute example tests silently.
- Homepage Requirements 2.5 and 3.2 remain unmet by accepted compromise (Spec 02). This spec does not alter that.
- Contact architecture: the user chose Option 2 (no semantic `<form>`) on 2026-11-30. Requirements 8.16 and 12.7 are met by construction. jsdom tests and the source scan prove only what they inspect; task 21.3 (Manual QA 7) verifies real-browser network, keyboard, IME and CSP behaviour. The `/contact` CSP header is separately user-approved defence in depth outside the requirements.
- Design gaps and assumptions to confirm at review: (1) the concept-artwork caption and `AspectFrame` responsibility is assigned to `AspectFrame` in task 5.3 because the design names no separate image component; (2) the Data_Access_Layer tests inject records with `vi.mock` of the sources module because the function signatures take no arguments; (3) `docs/PUBLIC_PAGES_QA.md` is a new QA log file allowed by the design's "QA log under `docs/`", created in task 21 and not before; (4) the exact `PRICE_ENQUIRY_MESSAGE` wording ("Contact Nail Up for pricing.") is not fixed by the requirements or design and is an assumption for review; the destination is `getRoute("/contact").path`, kept separate from the text; (5) Property 29 is split as the design's file table specifies: Lookbook portion in `tests/lookbook-gallery.test.tsx` (task 12.18), Services and Testimonial-area portions in `tests/accessible-names.test.tsx` (task 19.7); (6) the Baseline Record is kept in this spec file because task 1 must not create files and the design allows no other non-source location before task 21.
- Throwaway files and deliberate failures introduced to prove a test works are deleted or reverted before the task ends and never committed. Browser probes live outside the repository.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2", "3", "4", "5.1", "5.2", "5.3"] },
    { "id": 2, "tasks": ["6.1"] },
    { "id": 3, "tasks": ["6.2", "6.3", "6.4", "6.5"] },
    { "id": 4, "tasks": ["6.6", "7.1", "7.2"] },
    { "id": 5, "tasks": ["6.7", "6.8", "7.3"] },
    { "id": 6, "tasks": ["7.4", "7.6", "8"] },
    { "id": 7, "tasks": ["7.5"] },
    { "id": 8, "tasks": ["9"] },
    { "id": 9, "tasks": ["10.1"] },
    { "id": 10, "tasks": ["10.2"] },
    { "id": 11, "tasks": ["10.3"] },
    { "id": 12, "tasks": ["10.4", "10.5"] },
    { "id": 13, "tasks": ["10.6"] },
    { "id": 14, "tasks": ["10.7"] },
    { "id": 15, "tasks": ["10.8"] },
    { "id": 16, "tasks": ["10.9"] },
    { "id": 17, "tasks": ["11"] },
    { "id": 18, "tasks": ["12.1", "12.2"] },
    { "id": 19, "tasks": ["12.3"] },
    { "id": 20, "tasks": ["12.4"] },
    { "id": 21, "tasks": ["12.5", "12.6", "12.7", "12.12"] },
    { "id": 22, "tasks": ["12.8", "12.13"] },
    { "id": 23, "tasks": ["12.9", "12.14"] },
    { "id": 24, "tasks": ["12.10", "12.15"] },
    { "id": 25, "tasks": ["12.11", "12.16"] },
    { "id": 26, "tasks": ["12.18"] },
    { "id": 27, "tasks": ["12.17"] },
    { "id": 28, "tasks": ["13"] },
    { "id": 29, "tasks": ["14.1", "15.1"] },
    { "id": 30, "tasks": ["14.2", "15.2"] },
    { "id": 31, "tasks": ["14.3", "14.4", "15.3", "15.4"] },
    { "id": 32, "tasks": ["14.5", "15.5"] },
    { "id": 33, "tasks": ["14.6", "15.6"] },
    { "id": 34, "tasks": ["14.7"] },
    { "id": 35, "tasks": ["16"] },
    { "id": 36, "tasks": ["17.1", "17.3", "17.11"] },
    { "id": 37, "tasks": ["17.2", "17.4"] },
    { "id": 38, "tasks": ["17.5", "17.9"] },
    { "id": 39, "tasks": ["17.6", "17.7", "17.8", "17.10", "17.12"] },
    { "id": 40, "tasks": ["17.13"] },
    { "id": 41, "tasks": ["17.14"] },
    { "id": 42, "tasks": ["17.15"] },
    { "id": 43, "tasks": ["17.16"] },
    { "id": 44, "tasks": ["18"] },
    { "id": 45, "tasks": ["19.1", "19.2", "19.3", "19.4", "19.7"] },
    { "id": 46, "tasks": ["19.5"] },
    { "id": 47, "tasks": ["19.6"] },
    { "id": 48, "tasks": ["19.8"] },
    { "id": 49, "tasks": ["20"] },
    { "id": 50, "tasks": ["21.1"] },
    { "id": 51, "tasks": ["21.2"] },
    { "id": 52, "tasks": ["21.3"] },
    { "id": 53, "tasks": ["21.4"] },
    { "id": 54, "tasks": ["22"] },
    { "id": 55, "tasks": ["23"] }
  ]
}
```
