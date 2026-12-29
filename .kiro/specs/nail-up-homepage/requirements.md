# Requirements Document

## Introduction

This is **Feature Spec 02 — "nail-up-homepage"**. It builds strictly on top of the already-approved
**Feature Spec 01 — "nail-up-foundation"** (hereafter "the Foundation"). The deliverable is the
distinctive, premium **homepage** and the complete **global visual experience** for Nail Up — a
premium nail extension and nail art studio in Brampton, Ontario, Canada — composed as a set of
reusable, typed homepage section components that plug into the Foundation's existing
Application_Shell and public route group.

The homepage and global experience must read as *luxury fashion editorial × premium beauty campaign*
— the "Editorial Beauty Experience" — and must not resemble a generic salon template or SaaS layout.
This spec operates purely as a **content and composition layer** on top of the Foundation: it
reuses, and never recreates, the Foundation's project configuration, architecture, Design_System
tokens, Business_Config, Application_Shell (announcement bar, navigation, mobile navigation,
wordmark, primary CTA, footer, social shortcuts, page container), public route group, admin
boundary, and public route placeholders.

All visible copy and business facts rendered on the homepage must be sourced from the Foundation's
Business_Config and must honour the Unconfirmed_Fact rule: unknown business details (artist
name/bio/credentials, genuine testimonials/ratings, prices, durations, hours, street address) are
never fabricated — they are either omitted or flagged "awaiting business confirmation", and any
demonstration content is clearly labelled as such.

### Foundation Dependencies (what Spec 02 inherits from Spec 01)

Spec 02 depends on, and must not duplicate or redefine, the following Foundation deliverables:

- **Application_Shell (Foundation Req 4)** — the `(public)` route group layout that already renders
  the announcement bar, header, navigation, mobile navigation, wordmark, primary "BOOK YOUR SET"
  CTA, footer, WhatsApp/Instagram/email social shortcuts, and the reusable page container. The
  homepage renders **inside** this shell as the `/` route's page content; it does not re-build any
  shell component.
- **Design_System tokens (Foundation Req 3)** — the eight brand colour Design_Tokens, typography,
  the uppercase editorial label, spacing, container widths, borders, shadows, radii, button styles,
  interactive states (hover and focus-visible), and breakpoint tokens. The homepage consumes these
  tokens and defines **no new brand colours**.
- **Business_Config (Foundation Req 4.13)** — the single typed source of confirmed facts and brand
  copy (announcement text, homepage headline, supporting statement, taglines, CTA labels, Your Art
  copy, WhatsApp/Instagram/email, booking route). The homepage sources all confirmed copy and facts
  from Business_Config.
- **CSS_Breakpoint_System and Viewport_Set (Foundation Req 3.10, 5.7)** — the mobile-first breakpoint
  system (768, 1024, 1280, 1440 px) and the eight responsive testing viewport widths (375, 390, 430,
  768, 1024, 1280, 1440, 1920 px). The homepage reuses these definitions; it does not define a
  different breakpoint or viewport set.
- **Admin boundary (Foundation Req 2.11)** — the structural separation that keeps future admin routes
  outside the `(public)` route group. The homepage renders only within the `(public)` group and must
  not weaken this boundary.
- **Public route placeholders (Foundation Req 4.16, 4.17)** — every public route referenced by the
  global navigation and footer already resolves without a 404, with deferred routes rendering
  clearly-marked placeholders. The homepage depends on these and must not break them.
- **Unconfirmed_Fact handling (Foundation Req 4.15, 1.15)** — the established pattern for omitting or
  flagging unknown business facts, which the homepage reuses.
- **Engineering-quality guardrails (Foundation Req 5)** — Server-Components-by-default, strict
  typing, semantic landmarks, reduced-motion handling, environment discipline, visible focus, and the
  naming convention. The homepage follows these guardrails rather than restating their setup.

### Out of Scope (deferred to their own specs)

- **Database and booking backend** — no Supabase client, schema, migrations, RLS, or runtime data
  access; no appointment booking logic. The homepage links to `/book` only (the booking flow is a
  later spec).
- **Real photography** — authentic Nail Up photography and final brand imagery; the homepage uses
  clearly-identified replaceable placeholder assets per `docs/IMAGE_MANIFEST.md`.
- **Actual content of deferred pages** — the full implementations of `/services`, `/lookbook`,
  `/love-notes`, `/your-art`, `/about`, `/book`, `/contact`, `/privacy`, and `/terms` remain their
  own specs; the homepage only links to these routes (whose placeholders exist in the Foundation).
- **Admin** — no admin dashboard, admin routes, or admin functionality.
- **Rebuilding Foundation deliverables** — the project config, architecture, Design_System tokens,
  Business_Config, Application_Shell components (announcement bar, navigation, mobile navigation,
  footer, social shortcuts, page container), admin boundary, and route placeholders already exist in
  the Foundation and are reused, not recreated.
- **End-to-end (Playwright) test suites** — only the Foundation's Vitest unit/integration
  infrastructure is used.

## Glossary

### Homepage-specific terms (defined here)

- **Homepage**: The content rendered at the public `/` route, composed of the ordered set of
  Homepage_Sections, rendered inside the Foundation Application_Shell.
- **Homepage_Section**: A single, self-contained composition region of the Homepage (e.g. Hero, Brand
  Introduction, Featured Services), rendered by a corresponding Section_Component.
- **Section_Component**: A reusable, typed React component that renders one Homepage_Section, accepts
  its content via typed props, and sources all design values from Design_Tokens.
- **Placeholder_Asset**: A clearly-identified, replaceable local image asset used in place of
  authentic Nail Up photography until real assets are available, declared in `docs/IMAGE_MANIFEST.md`
  and served from `public/images/`.
- **Data_Seam**: A documented, typed integration boundary through which Section_Components receive
  their content from in-code typed temporary data, structured so a future Supabase data source can
  replace the temporary data without changing Section_Component interfaces.
- **Temporary_Content**: In-code, typed demonstration content supplied to Section_Components via the
  Data_Seam, containing only confirmed copy and clearly-labelled demonstration items, never
  fabricated business facts.

### Foundation terms (defined in Spec 01 — referenced, not redefined)

- **Application_Shell**: The Foundation's reusable `(public)` shell (announcement bar, header,
  navigation, mobile navigation, wordmark, primary CTA, footer, social shortcuts, page container).
  Defined in the Foundation; reused here.
- **Design_System** / **Design_Token**: The Foundation's "Editorial Beauty Experience" token set and
  its individual named values. Defined in the Foundation; consumed here.
- **Business_Config**: The Foundation's single typed source of confirmed business facts and brand
  copy. Defined in the Foundation; read here.
- **CSS_Breakpoint_System**: The Foundation's mobile-first breakpoint system (768, 1024, 1280,
  1440 px). Defined in the Foundation; reused here.
- **Viewport_Set**: The Foundation's eight responsive testing viewport widths (375, 390, 430, 768,
  1024, 1280, 1440, 1920 px). Defined in the Foundation; reused here.
- **Unconfirmed_Fact**: A business detail unknown until the owner confirms it (street address, hours,
  prices, durations, artist bio, testimonials), never fabricated. Defined in the Foundation; reused
  here.
- **Server_Component** / **Client_Component**: The Foundation's rendering conventions. Defined in the
  Foundation; followed here.

## Requirements

### Requirement 1: Homepage Composition and Section Ordering

**User Story:** As a site visitor, I want a cohesive, editorial homepage that presents Nail Up's
identity and offerings in a clear order, so that I immediately understand the brand and can move
toward booking.

#### Acceptance Criteria

1. THE Homepage SHALL render as the page content of the public `/` route inside the Foundation Application_Shell, without introducing a second announcement bar, header, navigation, or footer.
2. THE Homepage SHALL compose the following Homepage_Sections in this exact top-to-bottom order: Hero, Brand Introduction, Signature Nail Artistry, Featured Services, Your Art Introduction, How It Works, Meet The Artist, The Love Notes, Client Canvas, Instagram-Inspired Showcase, and Booking Call-To-Action.
3. THE Homepage SHALL render each Homepage_Section using a dedicated reusable Section_Component that receives its content through typed props.
4. THE Homepage SHALL render every Homepage_Section with meaningful visible content, with no empty or content-free section among the eleven Homepage_Sections.
5. THE Homepage SHALL render all Homepage_Sections within the Foundation page container so that content width, spacing, and layout values derive from Design_Tokens rather than hard-coded literals.
6. WHERE the Foundation footer is rendered by the Application_Shell beneath the Homepage, THE Homepage SHALL rely on that existing footer and SHALL NOT render a duplicate footer.

### Requirement 2: Hero Section

**User Story:** As a site visitor, I want a striking hero that states what Nail Up offers and gives me clear next steps, so that I can book or explore within seconds of arriving.

#### Acceptance Criteria

1. THE Hero Section SHALL display the headline "Your nails. Your canvas." sourced from Business_Config.
2. THE Hero Section SHALL display the supporting statement "Luxury nail extensions and custom nail artistry, designed around your style." sourced from Business_Config.
3. THE Hero Section SHALL render a primary call-to-action labelled "Book Your Set" that links to the booking route `/book`.
4. THE Hero Section SHALL render a secondary call-to-action labelled "Explore the Lookbook" that links to the route `/lookbook`.
5. THE Hero Section SHALL display at least one editorial nail photograph sourced from a Placeholder_Asset declared in `docs/IMAGE_MANIFEST.md` and rendered through `next/image`.
6. THE Hero Section SHALL provide descriptive alternative text for each Hero image, matching the alt text defined in `docs/IMAGE_MANIFEST.md`.
7. WHEN a Hero image is rendered, THE Hero Section SHALL reserve the image's layout space using explicit dimensions so that loading the image does not shift surrounding content.
8. THE Hero Section SHALL mark its primary Placeholder_Asset for priority loading so that the above-the-fold hero image is not lazy-loaded.

### Requirement 3: Content Homepage Sections

**User Story:** As a site visitor, I want each homepage section to communicate a distinct part of the Nail Up story and offering, so that I understand the brand, services, and how to engage.

#### Acceptance Criteria

1. THE Brand Introduction Section SHALL present the Nail Up tagline "Nails, but make them art." and brand-introduction copy sourced from Business_Config or clearly-labelled Temporary_Content.
2. THE Signature Nail Artistry Section SHALL present an editorial showcase of Nail Up's artistry using Placeholder_Assets rendered through `next/image` with descriptive alternative text.
3. THE Featured Services Section SHALL present a set of service categories drawn from clearly-labelled Temporary_Content, and SHALL NOT display any service price or duration while those values remain an Unconfirmed_Fact.
4. THE Your Art Introduction Section SHALL present the heading "Your Idea. Our Canvas." and the supporting text "Found a nail design you love? Share it with Nail Up and let's make your next set personal." sourced from Business_Config, with a link to the `/your-art` route.
5. THE How It Works Section SHALL present an ordered sequence of at least three steps describing the Nail Up booking-to-service journey using clearly-labelled Temporary_Content.
6. IF the Meet The Artist Section would otherwise display an artist name, biography, qualifications, awards, or experience, THEN THE Meet The Artist Section SHALL omit that value or render a placeholder whose visible text contains "awaiting business confirmation", and SHALL NOT display a fabricated substitute value.
7. IF the The Love Notes Section would otherwise display a genuine customer review, testimonial, or rating, THEN THE The Love Notes Section SHALL either omit that value or render clearly-labelled demonstration content, and SHALL NOT present fabricated content as a genuine customer testimonial.
8. THE Client Canvas Section SHALL present client-submitted artwork only from clearly-labelled demonstration Placeholder_Assets, rendered through `next/image` with descriptive alternative text.
9. THE Instagram-Inspired Showcase Section SHALL present an editorial image grid using Placeholder_Assets and SHALL render a link to the Instagram profile `https://www.instagram.com/nailup_/` sourced from Business_Config, opening in a new browsing context with an accessible label.
10. THE Booking Call-To-Action Section SHALL render a call-to-action labelled "Book Your Set" that links to the booking route `/book`.

### Requirement 4: Editorial Visual Design

**User Story:** As a site visitor, I want the homepage to feel like a luxury editorial beauty campaign, so that Nail Up reads as premium and distinctive rather than a generic salon template.

#### Acceptance Criteria

1. THE Homepage SHALL apply at least one asymmetric editorial composition across its Homepage_Sections rather than rendering every section as an identical symmetric block.
2. THE Homepage SHALL present at least one large-format image layout among its Homepage_Sections.
3. THE Homepage SHALL apply the Foundation typography Design_Tokens, pairing the serif headline family with the sans-serif body family, for section headings and body copy.
4. THE Homepage SHALL render editorial labels using the Foundation uppercase editorial label Design_Token where section eyebrow labels are shown.
5. THE Homepage SHALL source every meaningful design-system value — colours, spacing, typography, radii, borders, shadows, and breakpoints — from Design_Tokens.
6. WHERE a CSS value is a necessary structural or primitive value, such as `0`, `100%`, or a basic border width of `1px`, THE Homepage SHALL permit that literal value without creating a Design_Token for it.
7. IF a Section_Component uses a meaningful design-system value hard-coded as a literal instead of sourced from a Design_Token, THEN THE Homepage SHALL be treated as non-compliant, except for the structural or primitive values permitted in acceptance criterion 6.
8. THE Homepage SHALL use only the eight Foundation brand colour Design_Tokens as brand palette colours, and SHALL NOT introduce any additional brand palette colour.
9. WHERE success, error, warning, or accessibility-focus states are needed, THE Homepage SHALL use the Foundation semantic Design_Tokens, and these SHALL NOT count as additional brand palette colours.

### Requirement 5: Motion and Interaction

**User Story:** As a site visitor, I want subtle, elegant motion and refined hover interactions, so that the homepage feels alive and premium without being distracting or inaccessible.

#### Acceptance Criteria

1. WHERE section entrance or scroll-triggered animation is applied, THE Homepage SHALL implement it using Motion for React.
2. THE Homepage SHALL apply hover-state treatments to interactive elements using the Foundation interactive-state Design_Tokens.
3. WHILE the user has `prefers-reduced-motion` enabled, THE Homepage SHALL disable all non-essential motion.
4. THE Homepage SHALL ensure that motion never blocks or delays interaction with any call-to-action or navigation control.
5. WHERE a Section_Component requires browser interactivity for motion or hover behaviour, THE Homepage SHALL mark only that component as a Client_Component and keep its scope minimal, rendering non-interactive Section_Components as Server_Components.

### Requirement 6: Responsiveness and Image Behaviour

**User Story:** As a mobile-first visitor arriving from Instagram, I want the homepage to look and work beautifully on my phone and on large screens, so that I can browse and book comfortably on any device.

#### Acceptance Criteria

1. THE Homepage SHALL apply the Foundation CSS_Breakpoint_System mobile-first, with base styles below 768 px and progressive overrides at the 768, 1024, 1280, and 1440 px breakpoints.
2. WHEN the Homepage is rendered at each of the eight Viewport_Set widths 375, 390, 430, 768, 1024, 1280, 1440, and 1920 px, THE Homepage SHALL display without horizontal scrolling.
3. WHEN the Homepage is rendered at each of the eight Viewport_Set widths, THE Homepage SHALL display without overlapping or clipped interactive elements.
4. THE Homepage SHALL render every Placeholder_Asset through `next/image` with responsive sizing so that images scale to their container across the Viewport_Set widths.
5. WHEN any Homepage image is loaded, THE Homepage SHALL reserve that image's layout space using explicit dimensions so that image loading does not cause a visible content shift.
6. THE Homepage SHALL lazy-load every Placeholder_Asset except the priority Hero image identified in Requirement 2.
7. WHILE the viewport width is below the 768 px CSS_Breakpoint_System value, THE Homepage SHALL rely on the Foundation mobile navigation for primary navigation and SHALL NOT introduce a competing navigation control.

### Requirement 7: Navigation, Routing, and Call-To-Action Integrity

**User Story:** As a site visitor, I want every link and call-to-action on and around the homepage to lead somewhere valid, so that I never hit a dead end while exploring or booking.

#### Acceptance Criteria

1. WHEN any public route referenced by the Foundation global navigation or footer — `/`, `/services`, `/lookbook`, `/love-notes`, `/your-art`, `/about`, `/book`, `/contact`, `/privacy`, and `/terms` — is requested while the Homepage experience is active, THE Homepage SHALL rely on the Foundation route placeholders so that each route resolves without returning a 404 response, and SHALL NOT remove or override those placeholders.
2. WHEN the primary "Book Your Set" call-to-action in the Hero Section or the Booking Call-To-Action Section is activated, THE Homepage SHALL navigate to the booking route `/book`.
3. WHEN the secondary "Explore the Lookbook" call-to-action is activated, THE Homepage SHALL navigate to the route `/lookbook`.
4. WHEN a Homepage internal link references a public route, THE Homepage SHALL use a route path defined in Business_Config rather than a duplicated hard-coded literal path.
5. THE Homepage SHALL render only within the Foundation `(public)` route group and SHALL NOT cause any Homepage_Section to render within a future admin route outside the `(public)` route group.

### Requirement 8: Accessibility

**User Story:** As a visitor using assistive technology or a keyboard, I want the homepage to be perceivable and operable, so that I can understand the content and reach the booking actions.

#### Acceptance Criteria

1. THE Homepage SHALL provide descriptive alternative text for every Placeholder_Asset, matching the alt text declared in `docs/IMAGE_MANIFEST.md`.
2. THE Homepage SHALL structure its Homepage_Section headings as a logical heading hierarchy with exactly one top-level page heading.
3. THE Homepage SHALL provide a visible keyboard focus indicator, sourced from the Foundation focus Design_Token, for every focusable interactive element it renders.
4. WHEN a Homepage interactive control is operated by keyboard, THE Homepage SHALL expose the same navigation outcome as pointer activation.
5. THE Homepage SHALL render its content within the single Foundation `<main>` landmark and SHALL NOT introduce an additional `<main>` landmark.
6. WHERE an image conveys only decorative value, THE Homepage SHALL mark that image so that assistive technology treats it as decorative.

### Requirement 9: Content Integrity and Data Seam

**User Story:** As the Nail Up owner, I want the homepage to show only truthful, confirmed information and to be structured so real data can be added later, so that the site never misleads visitors and remains easy to extend.

#### Acceptance Criteria

1. THE Homepage SHALL source all confirmed business facts and brand copy from Business_Config, with no duplicated hard-coded literal of those confirmed values in Section_Components.
2. THE Homepage SHALL supply content to Section_Components through a documented Data_Seam backed by in-code typed Temporary_Content.
3. THE Homepage SHALL define the Data_Seam so that a future Supabase-backed data source can replace the Temporary_Content without changing Section_Component prop interfaces.
4. IF a Section_Component would otherwise display an Unconfirmed_Fact — street address, opening hours, service prices, service durations, artist name, artist biography, artist qualifications, artist awards, artist experience, or a genuine customer testimonial or rating — THEN THE Homepage SHALL omit that value or render a placeholder whose visible text contains "awaiting business confirmation", and SHALL NOT display a fabricated substitute value.
5. WHERE demonstration content is displayed, THE Homepage SHALL clearly label that content as demonstration content so that visitors do not mistake it for confirmed business information.
6. THE Homepage SHALL NOT implement any database, booking backend, or runtime data-access logic, and SHALL NOT wire up a Supabase client within this spec.

### Requirement 10: Verification

**User Story:** As a developer, I want the homepage work to pass the Foundation's existing verification commands, so that type correctness, lint compliance, tests, and build integrity are preserved.

#### Acceptance Criteria

1. WHEN the typecheck command is run after the Homepage is added, THE Homepage SHALL complete type checking with zero reported type errors.
2. WHEN the lint command is run after the Homepage is added, THE Homepage SHALL complete linting with zero reported violations.
3. THE Homepage SHALL include at least one unit test, using the Foundation Vitest infrastructure, that verifies the Hero Section renders the confirmed headline and the "Book Your Set" call-to-action linking to `/book`.
4. WHEN the production build command is run after the Homepage is added, THE Homepage SHALL produce a successful production build.
5. WHEN the typecheck, lint, Vitest, and production-build commands are all run after the Homepage is added, THE Homepage SHALL complete each command without reporting errors.
