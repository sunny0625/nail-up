# Requirements Document

## Introduction

This is **Feature Spec 03, "nail-up-public-pages"**. It builds on **Spec 01 (nail-up-foundation)** and **Spec 02 (nail-up-homepage)**. The deliverable is the full content of five public routes for Nail Up, a premium nail extension and nail art studio in Brampton, Ontario, Canada: `/services`, `/lookbook`, `/love-notes`, `/about` and `/contact`. These routes currently render Foundation placeholders.

The pages reuse the Foundation's Application_Shell, Design_System tokens, Business_Config and public route group, and follow the visual patterns of the homepage. Each page reads its content through a typed data-access abstraction, so a later spec can connect Supabase without redesigning the pages.

The following business facts are unconfirmed and must never be invented: street address, opening hours, service prices and durations, artist name and biography, qualifications, awards, and genuine customer reviews. Pages either omit them or flag them as awaiting business confirmation. Demonstration content is explicitly labelled.

### Out of Scope

- Booking backend and the `/book` flow (the pages link to `/book` only).
- Artwork submission backend and the `/your-art` page.
- Admin CMS and all `/admin` routes.
- Persistent contact submissions, email notifications, rate limiting and server-side form processing (deferred to a dedicated future spec). The Contact_Form in this spec is a browser-side, non-functional demonstration group of controls and is not an HTML form element.
- Any Supabase client, schema, migration or runtime database access.
- Genuine photography, prices, durations, testimonials and artist details (awaiting business confirmation).

## Glossary

- **Public_Pages**: The five routes `/services`, `/lookbook`, `/love-notes`, `/about` and `/contact`.
- **Application_Shell**: The Foundation `(public)` layout containing the announcement bar, header, navigation, footer and page container.
- **Business_Config**: The typed module `lib/config/business.ts` holding confirmed business facts, brand copy and routes.
- **Design_System**: The Foundation design tokens, typography, spacing, button styles and interactive states.
- **Data_Access_Layer**: The set of async server-side functions (one per content type) that return typed content to Public_Pages. It is the only module the pages use to obtain content.
- **Content_Schema**: A Zod schema that defines the shape of one content type. TypeScript types are inferred from it.
- **Content_Source**: The in-code temporary content that backs the Data_Access_Layer until Supabase is connected.
- **Service**: A bookable offering with title, description, image, category, optional CAD price, optional duration and a booking CTA.
- **Service_Category**: One of Nail Extensions, Signature Sets, Custom Nail Art, Maintenance and Refills, Removal and Repairs.
- **Price_Enquiry_Message**: The visible text shown in place of a price when no price has been supplied.
- **Lookbook_Item**: A gallery photograph with image, alt text, category and optional caption.
- **Lookbook_Category**: One of French, Chrome, Aura, Minimal, Bridal, Bold, 3D Art, Custom, Seasonal.
- **Lightbox**: The accessible modal viewer that shows a single Lookbook_Item enlarged.
- **Testimonial**: A client quote with quote text, attribution, optional client photograph, featured flag and an Authenticity_Status.
- **Authenticity_Status**: Either `genuine` or `demonstration`.
- **Demonstration_Content**: Placeholder content that is not real, carrying a visible label.
- **Demonstration_Attribution**: The neutral attribution text "Demonstration Client", the only attribution a demonstration Testimonial may carry.
- **Permission_Record**: The business's recorded confirmation that a named client approved publication of their feedback, photograph or both. In this spec it is only a required reference field in the Testimonial content model; it is not a permission-management system, database, admin interface or backend.
- **Permission_Coverage**: The scope declared by a Permission_Record reference. Text coverage means the client approved publication of the Testimonial text. Photograph coverage means the client approved publication of the client photograph. The two are separate: text coverage never implies photograph coverage, and photograph coverage never implies text coverage. A `genuine` Testimonial without a client photograph requires text coverage. A `genuine` Testimonial with a client photograph requires both text coverage and photograph coverage.
- **Artist_Profile**: The typed About page content model. It holds the optional editable fields artist name, biography, qualifications, awards, years of experience, philosophy content and studio experience content. Specialties are derived, not stored (see Requirement 7).
- **Awaiting_Confirmation_State**: The consistent visible state "Awaiting business confirmation", rendered when an optional content field has no value. An absent value is the only input that produces this state.
- **Placeholder_Field**: An optional editable content field that renders the Awaiting_Confirmation_State until real content is supplied. A Placeholder_Field never holds a fabricated placeholder value.
- **Contact_Channel**: One of WhatsApp, email or Instagram, each rendered as a working link. WhatsApp and Instagram are external web destinations. Email is a `mailto:` link and is not an external website.
- **Contact_Form**: The browser-side, non-functional demonstration on `/contact`, made of an accessible group of controls (Name, Email and Message fields, a "Check message" button and a "Clear" button). Despite its name, it is **not** an HTML `<form>` element and has no submit button, submit event or native form submission. It validates input in the browser only through the single validation action of Requirement 8 criterion 22 (the "Check message" button, or Enter in the Name or Email field) and transmits, stores and sends nothing.
- **Hero_Image**: The single image that is the Largest Contentful Paint candidate of a Public_Page, where the page has one.
- **Preload**: The `preload` prop of `next/image` in Next.js 16, which inserts a preload link in the document head. It replaces the deprecated `priority` prop.
- **Gallery_Thumbnail**: The Lookbook_Item image shown in the masonry grid.
- **Enlarged_Image**: The Lookbook_Item image shown in the Lightbox.
- **Viewport_Set**: The eight Foundation test widths: 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px.
- **Reduced_Motion_Preference**: The user's `prefers-reduced-motion: reduce` setting.

## Requirements

### Requirement 1: Shared Page Foundations

**User Story:** As a visitor, I want every public page to look and behave consistently, so that Nail Up feels like one premium studio.

#### Acceptance Criteria

1. THE Public_Pages SHALL render inside the Application_Shell using the Foundation page container.
2. THE Public_Pages SHALL use only Design_System tokens for colour, typography, spacing, borders and button styles.
3. THE Public_Pages SHALL present a page heading, an uppercase editorial eyebrow label and an introduction in the same pattern as the homepage sections.
4. THE Public_Pages SHALL render as Server Components, with Client Components limited to the Lookbook filter, the Lightbox, the Contact_Form and any other genuinely interactive control.
5. THE Public_Pages SHALL use Canadian English in all visible copy.
6. THE Public_Pages SHALL expose one `h1` per page and a heading order that does not skip levels.
7. THE Public_Pages SHALL provide unique page title and meta description values for each route through the existing page metadata module.
8. WHEN a Public_Page is rendered at any width in the Viewport_Set, THE Public_Page SHALL display without horizontal scrolling.
9. WHILE the Reduced_Motion_Preference is active, THE Public_Pages SHALL disable non-essential animation and transitions.
10. THE Public_Pages SHALL provide a visible focus indicator on every interactive element.
11. THE Public_Pages SHALL replace the Foundation placeholder content for the five routes.

### Requirement 2: Typed Data Models and Data-Access Abstraction

**User Story:** As a developer, I want typed content models behind a single data-access layer, so that Supabase can replace the in-code content without changing the pages.

#### Acceptance Criteria

1. THE Content_Schema for Service, Lookbook_Item, Testimonial and Artist_Profile SHALL be defined with Zod, and TypeScript types SHALL be inferred from the schemas.
2. THE Data_Access_Layer SHALL expose one async function for each of services, lookbook items, testimonials and the Artist_Profile.
3. THE Public_Pages SHALL obtain content only through the Data_Access_Layer and SHALL NOT import the Content_Source directly.
4. THE Data_Access_Layer SHALL validate each returned record against its Content_Schema before returning it.
5. IF a Content_Source record fails Content_Schema validation, THEN THE Data_Access_Layer SHALL raise an error that names the content type and the failing field.
6. THE Data_Access_Layer SHALL return only records marked published, for each content type whose Content_Schema has a published flag (Service, Lookbook_Item and Testimonial).
7. THE Data_Access_Layer SHALL perform no network request, read no environment variable and use no database client while the Content_Source is in-code.
8. THE Content_Source SHALL take confirmed facts and routes from Business_Config instead of repeating them.
9. FOR ALL valid content records, parsing the record with its Content_Schema, serialising it to JSON and parsing it again SHALL produce an equivalent record (round-trip property).
10. THE Data_Access_Layer SHALL keep the same function signatures when the Content_Source is later replaced by Supabase.
11. THE Testimonial Content_Schema SHALL reject a record with Authenticity_Status `demonstration` unless its attribution equals the Demonstration_Attribution and it has no client photograph.
12. THE Testimonial Content_Schema SHALL reject a record with Authenticity_Status `genuine` unless it carries a Permission_Record reference that declares text Permission_Coverage.
    - THE Testimonial Content_Schema SHALL reject a `genuine` record that includes a client photograph unless its Permission_Record reference also declares photograph Permission_Coverage.
    - THE Testimonial Content_Schema SHALL require both text and photograph Permission_Coverage for a `genuine` record that includes a client photograph.
    - THE Testimonial Content_Schema SHALL treat text Permission_Coverage alone as insufficient for publishing a client photograph, and photograph Permission_Coverage alone as insufficient for publishing the Testimonial text.
    - IF a `genuine` record lacks the Permission_Coverage required by this criterion, THEN THE Testimonial Content_Schema SHALL fail validation of that record, and THE Data_Access_Layer SHALL raise the error described in criterion 5.
13. THE Artist_Profile Content_Schema SHALL define artist name, biography, qualifications, awards, years of experience, philosophy content and studio experience content as optional fields, and SHALL treat an absent value as the Awaiting_Confirmation_State.
14. THE Artist_Profile Content_Schema SHALL reject a field whose value is an empty string or whitespace only, so that a fabricated or blank placeholder value cannot stand in for an absent value.

### Requirement 3: Services Page Catalogue

**User Story:** As a prospective client, I want to browse Nail Up's services by category, so that I can choose the set I want to book.

#### Acceptance Criteria

1. WHEN a visitor opens `/services`, THE Services_Page SHALL display the Services grouped under the five Service_Categories in this order: Nail Extensions, Signature Sets, Custom Nail Art, Maintenance and Refills, Removal and Repairs.
2. THE Services_Page SHALL display for each Service its title, description, image, category and booking CTA.
3. WHERE a Service has a price, THE Services_Page SHALL display the price in CAD formatted for the `en-CA` locale.
4. WHERE a Service has no price, THE Services_Page SHALL display the Price_Enquiry_Message in place of a price.
5. WHERE a Service has a duration, THE Services_Page SHALL display the duration in hours and minutes.
6. WHERE a Service has no duration, THE Services_Page SHALL omit the duration and flag it as awaiting business confirmation.
7. WHEN a visitor activates a Service booking CTA, THE Services_Page SHALL navigate to the Business_Config booking route.
8. THE Price_Enquiry_Message SHALL tell the visitor to contact Nail Up for pricing and SHALL link to `/contact`.
9. THE Services_Page SHALL store prices as integer cents and durations as integer minutes in the Service Content_Schema, so that both are configurable without code changes to the page.
10. WHILE a Service is Demonstration_Content, THE Services_Page SHALL display a visible demonstration label on that Service.
11. IF a Service_Category contains no published Service, THEN THE Services_Page SHALL omit that category heading.
12. IF no published Service exists, THEN THE Services_Page SHALL display a message that the service menu is awaiting business confirmation, with a link to `/contact`.
13. THE Services_Page SHALL render each Service image with `next/image`, a descriptive alt text, a `sizes` attribute (as defined in Requirement 9 criterion 3, so it is a prop that Next.js does not render for SVG sources) and either explicit dimensions or an aspect-ratio frame.

### Requirement 4: Lookbook Gallery Layout and Filters

**User Story:** As a prospective client, I want to explore editorial nail photography by style, so that I can find inspiration for my set.

#### Acceptance Criteria

1. WHEN a visitor opens `/lookbook`, THE Lookbook_Page SHALL display the published Lookbook_Items in an editorial masonry layout.
2. THE Lookbook_Page SHALL arrange the layout in one column below 768 px, two columns from 768 px, and three columns from 1024 px.
3. THE Lookbook_Page SHALL provide a category filter with an "All" option and one option for each of the nine Lookbook_Categories, including each Lookbook_Category that has no published Lookbook_Item.
4. WHEN a visitor selects a Lookbook_Category, THE Lookbook_Page SHALL display only the Lookbook_Items in that category.
5. WHEN a visitor selects "All", THE Lookbook_Page SHALL display every published Lookbook_Item.
6. THE category filter SHALL expose the selected option to assistive technology and SHALL be operable by keyboard.
7. WHEN the filter selection changes, THE Lookbook_Page SHALL announce the number of visible items through a polite live region.
8. IF the selected Lookbook_Category contains no published Lookbook_Item, THEN THE Lookbook_Page SHALL keep that category selectable, display an accessible empty-category message that names the category, announce the message through the polite live region, and display an option to return to "All".
9. THE Lookbook_Page SHALL render Gallery_Thumbnails with `loading="lazy"`, except that Gallery_Thumbnails in the first row MAY use `loading="eager"` WHERE they are in the initial viewport, and SHALL NOT use the deprecated `priority` prop.
10. THE Lookbook_Page SHALL render every image with `next/image`, alt text, explicit dimensions or an aspect-ratio frame, and a `sizes` attribute (as defined in Requirement 9 criterion 3, so it is a prop that Next.js does not render for SVG sources), so that layout does not shift during loading.
11. THE Lookbook_Page SHALL NOT set the `preload` prop on any Gallery_Thumbnail, because the Lookbook_Page has no Hero_Image.
12. WHEN filtering changes the visible items, THE Lookbook_Page SHALL animate the change in under 300 ms, and SHALL apply no animation while the Reduced_Motion_Preference is active.
13. WHILE a Lookbook_Item is Demonstration_Content, THE Lookbook_Page SHALL display a visible demonstration label on that item.
14. THE Lookbook_Page SHALL include a booking CTA that links to the Business_Config booking route.
15. THE Lookbook_Page SHALL include every published Lookbook_Item in the initial server-rendered HTML, so that the complete published gallery is visible without JavaScript and initial rendering does not depend on a client-side filter interaction.
16. WHILE JavaScript is unavailable, THE Lookbook_Page SHALL display the complete published gallery and SHALL NOT present the category filter or the Lightbox as operable, because both require JavaScript.

### Requirement 5: Lookbook Lightbox

**User Story:** As a visitor, I want to view a lookbook photograph enlarged, so that I can study the detail of the artistry.

#### Acceptance Criteria

1. WHEN a visitor activates a Lookbook_Item, THE Lightbox SHALL open showing that item enlarged with its caption and category.
2. WHILE the Lightbox is open, THE Lightbox SHALL expose `role="dialog"`, `aria-modal="true"` and an accessible name.
3. WHILE the Lightbox is open, THE Lightbox SHALL keep keyboard focus inside the dialog.
4. WHEN a visitor presses the Escape key, THE Lightbox SHALL close.
5. WHEN a visitor activates the close control or the backdrop, THE Lightbox SHALL close.
6. WHEN the Lightbox closes, THE Lightbox SHALL return keyboard focus to the Lookbook_Item that opened it.
7. WHILE the Lightbox is open, THE Lightbox SHALL prevent the page behind it from scrolling.
8. WHEN a visitor activates the next or previous control or presses the Right or Left arrow key, THE Lightbox SHALL show the next or previous item among the currently filtered items, wrapping at the ends.
9. WHEN the Lightbox shows an item, THE Lightbox SHALL announce the item position in the form "n of total".
10. THE Lightbox SHALL provide previous, next and close controls with a minimum target size of 44 by 44 CSS pixels.
11. WHEN the Lightbox opens or changes item, THE Lightbox SHALL load the Enlarged_Image of the current item only, and SHALL NOT eagerly load the Enlarged_Image of any other item in the gallery, except that THE Lightbox MAY load the Enlarged_Image of the immediately previous and next items in advance.
12. THE Lightbox SHALL use Gallery_Thumbnails in the grid and Enlarged_Images only inside the Lightbox, and SHALL NOT load any Enlarged_Image before a visitor opens the Lightbox, except as permitted by criterion 11.
13. WHILE the Reduced_Motion_Preference is active, THE Lightbox SHALL open and change items without animation.

### Requirement 6: The Love Notes Testimonial Experience

**User Story:** As a prospective client, I want to read what real clients say about Nail Up, so that I can trust the studio before booking.

#### Acceptance Criteria

1. WHEN a visitor opens `/love-notes`, THE LoveNotes_Page SHALL display featured Testimonials first, in an editorial quote layout, followed by the remaining published Testimonials.
2. THE LoveNotes_Page SHALL display for each Testimonial the quote text and its attribution.
3. WHERE a Testimonial has Authenticity_Status `genuine` and a client photograph, THE LoveNotes_Page SHALL display the photograph with alt text that names the client.
4. WHERE a Testimonial has no client photograph, THE LoveNotes_Page SHALL display the Testimonial without an image placeholder that implies a real person.
5. THE LoveNotes_Page SHALL mark each quote with semantic `blockquote` markup and attribute it with the Testimonial attribution.
6. WHERE a Testimonial has Authenticity_Status `demonstration`, THE LoveNotes_Page SHALL display a visible "Demonstration" label on that Testimonial.
7. THE LoveNotes_Page SHALL describe a Testimonial as an authentic customer review only WHERE its Authenticity_Status is `genuine`.
8. THE Testimonial Content_Schema SHALL require an explicit Authenticity_Status of `genuine` or `demonstration` on every record.
9. THE Content_Source SHALL contain no Testimonial with Authenticity_Status `genuine` until the business supplies verified feedback whose Permission_Record covers the published text and, WHERE a client photograph is included, also separately covers that photograph. Text coverage never substitutes for photograph coverage, and photograph coverage never substitutes for text coverage.
10. WHERE a Testimonial has Authenticity_Status `demonstration`, THE LoveNotes_Page SHALL display the Demonstration_Attribution as its attribution and SHALL display no client photograph.
11. THE Content_Source SHALL give every Testimonial with Authenticity_Status `demonstration` the Demonstration_Attribution, no client photograph, and quote text that uses no invented customer name, fabricated identity or wording implying that an actual customer endorsed Nail Up.
12. THE LoveNotes_Page SHALL display no star rating, aggregate score or review count.
13. IF every published Testimonial is Demonstration_Content, THEN THE LoveNotes_Page SHALL display a notice that the quotes are demonstration content and that genuine client reviews are awaiting business confirmation.
14. IF no published Testimonial exists, THEN THE LoveNotes_Page SHALL display an invitation message and a link to `/book`.
15. THE LoveNotes_Page SHALL include a booking CTA that links to the Business_Config booking route.
16. THE Demonstration_Content quotes SHALL make no claim about a named client, service price, result, artist credential or actual customer experience, and SHALL NOT be associated with a real person.

### Requirement 7: About Page

**User Story:** As a prospective client, I want to know who creates my nails and how the studio works, so that I feel confident booking.

#### Acceptance Criteria

1. WHEN a visitor opens `/about`, THE About_Page SHALL display four sections in this order: Artist introduction, Philosophy, Specialties and Studio experience.
2. THE About_Page SHALL source the artist name, biography, qualifications, awards, years of experience, philosophy content and studio experience content only from the Artist_Profile, with each defined as an optional Placeholder_Field.
3. WHILE an Artist_Profile field has no value, THE About_Page SHALL display the Awaiting_Confirmation_State in place of that field, using the same wording and presentation for every field.
4. THE Content_Source SHALL contain no artist name, biography, qualification, award, years of experience, philosophy content or studio experience content until the business supplies them, and SHALL represent each such field as absent rather than as a fabricated placeholder value.
5. THE About_Page SHALL derive the Specialties section only from the Service_Categories and confirmed Business_Config facts, until the business supplies a specialties list.
6. THE About_Page SHALL display the studio location from Business_Config and SHALL NOT display a street address or opening hours.
7. WHERE an artist photograph is supplied, THE About_Page SHALL render it with `next/image` and alt text; otherwise THE About_Page SHALL omit the photograph.
8. THE About_Page SHALL include a booking CTA that links to the Business_Config booking route and a link to `/contact`.
9. THE Artist_Profile Content_Schema SHALL permit each Artist_Profile field to be added or edited without changes to the About_Page component.
10. THE About_Page SHALL render no biography, credential, award, years-of-experience, philosophy or studio claim that is hardcoded in the page component or any file other than the Content_Source.
11. THE About_Page SHALL distinguish an absent optional field, rendered as the Awaiting_Confirmation_State, from a fabricated placeholder value, which is prohibited in the Content_Source and in the rendered page.

### Requirement 8: Contact Page

**User Story:** As a prospective client, I want to reach Nail Up through my preferred channel, so that I can ask questions before booking.

#### Acceptance Criteria

1. WHEN a visitor opens `/contact`, THE Contact_Page SHALL display the name "Nail Up", the location "Brampton, Ontario, Canada", the phone number "+1-6473347600", the email "prabhvirdi3011@gmail.com" and the Instagram URL `https://www.instagram.com/nailup_/`, all taken from Business_Config.
2. THE Contact_Page SHALL render the WhatsApp Contact_Channel as a link whose destination is exactly `https://wa.me/16473347600`, taken from Business_Config.
3. THE Contact_Page SHALL render the email Contact_Channel as a link whose destination is exactly `mailto:prabhvirdi3011@gmail.com`, taken from Business_Config.
4. THE Contact_Page SHALL render the Instagram Contact_Channel as a link whose destination is exactly `https://www.instagram.com/nailup_/`, taken from Business_Config, with no tracking parameters, redirect or proxy wrapper, and no trailing punctuation.
5. THE Contact_Page SHALL render the WhatsApp and Instagram Contact_Channel links, which are external destinations, with `target="_blank"`, `rel="noopener noreferrer"` and an accessible label stating that the link opens in a new tab.
6. THE Contact_Page SHALL render the email Contact_Channel as a `mailto:` link without `target="_blank"` and without an external-site or new-tab label, because a `mailto:` link opens the visitor's email application and not a website.
7. THE Contact_Page SHALL render each interactive target, including every Contact_Channel link, the Contact_Form fields, the "Check message" button and the "Clear" button, with a minimum size of 44 by 44 CSS pixels.
8. THE Contact_Page SHALL display no street address, map, or opening hours.
9. THE Contact_Page SHALL display a visible note that the studio address and opening hours are awaiting business confirmation.
10. THE Contact_Form SHALL be a browser-side, non-functional demonstration with Name, Email and Message fields, each with a programmatically associated visible label, a visible required-field indication that is also exposed programmatically, an appropriate input type (`text` for Name, `email` for Email, and a multi-line text control for Message) and an appropriate `autocomplete` attribute (`name` for Name, `email` for Email, and `off` for Message).
11. THE Contact_Form SHALL validate its fields in the browser with a Zod schema that requires a name of 1 to 100 characters, a syntactically valid email address, and a message of 10 to 2,000 characters.
12. WHEN the validation action of criterion 22 is invoked while any field is invalid, THE Contact_Form SHALL display an inline error message next to that field, set `aria-invalid="true"` on that field, associate the message with the field through `aria-describedby`, and move keyboard focus to the first invalid field.
13. WHEN the validation action of criterion 22 is invoked and all fields are valid, THE Contact_Form SHALL display a notice that states the Contact_Form is a demonstration, that no message has been sent, received or stored, and that visitors should use the WhatsApp or email Contact_Channel, THE Contact_Form SHALL present both Contact_Channels as working links within that notice, and THE Contact_Form SHALL expose the notice to assistive technology through a live region.
14. THE Contact_Form SHALL NOT display a success message, confirmation, reference number or any other wording that states or implies a message was sent or received.
15. THE Contact_Form SHALL hold entered values only transiently in browser component state for validation, and SHALL discard the values when the visitor activates the "Clear" button or the component unmounts.
16. THE Contact_Form SHALL NOT send a network request, call an API route or Server Action, use an external form service or third-party integration, or send an email or background submission. THE Contact_Form satisfies this by construction, because it contains no HTML `<form>` element, no submit control and no submit event, so no native form submission or navigation mechanism exists to invoke (see criterion 21).
17. THE Contact_Form SHALL NOT write entered values to the console, an analytics event, telemetry or an error-reporting payload, and SHALL NOT transmit them through any of those channels.
18. THE Contact_Form SHALL NOT persist entered values in `localStorage`, `sessionStorage`, cookies, IndexedDB, files or any other storage.
19. THE Contact_Form SHALL NOT include a honeypot field or any other hidden field or control, and SHALL NOT introduce any other anti-bot mechanism. The Contact_Form is a browser-side demonstration group of controls with no form submission, backend or automated submission endpoint, so a honeypot has no purpose and would add unnecessary complexity.
20. THE Contact_Page SHALL display a link to `/privacy` near the Contact_Form.
21. THE Contact_Form SHALL be implemented as an accessible group of controls, for example an element with `role="group"` and an accessible name, and SHALL NOT use any of the following: an HTML `<form>` element; a submit-type button or input, or any submit event; native form submission or navigation; a form `action`, `method="dialog"` or a native submit guard; an API route, Server Action, network request, external form service, third-party integration, email submission or background submission; logging, analytics, telemetry or error-reporting transmission of entered values; browser storage, cookies or other persistence of entered values.
22. THE Contact_Form SHALL run validation through one single validation action, which SHALL be invoked only in these ways, and SHALL NOT dispatch a submit event, navigate, reload the page or send a network request in any of them:
    - WHEN a visitor clicks the "Check message" button, THE Contact_Form SHALL invoke the validation action. The "Check message" button SHALL be implemented as `type="button"` and SHALL have the accessible name "Check message".
    - WHEN a visitor presses Enter in the single-line Name field or the single-line Email field, and the key press is not part of an active IME composition, THE Contact_Form SHALL invoke the same validation action as the "Check message" button.
    - WHEN a visitor presses Enter in the Message multi-line control, THE Contact_Form SHALL insert a newline and SHALL NOT invoke the validation action.
    - WHILE an IME composition is active in any field, THE Contact_Form SHALL NOT invoke the validation action when Enter is pressed to confirm the composition.
23. THE Contact_Form SHALL provide a "Clear" button implemented as `type="button"` that discards the entered values, the inline errors and the demonstration notice.
24. THE Contact_Form SHALL give its group an accessible name, SHALL place its controls in a logical keyboard focus order (Name, Email, Message, "Check message", "Clear"), and SHALL keep every control operable with the keyboard, including activating each button with Enter and Space, so that it is usable with a keyboard and a screen reader without native form semantics.
25. WHILE JavaScript is unavailable, THE Contact_Page SHALL display a static explanation that the demonstration needs JavaScript and sends nothing, the working WhatsApp and email Contact_Channel links and the `/privacy` link, and SHALL NOT present the Contact_Form controls as operable.

### Requirement 9: Image Handling and Placeholder Assets

**User Story:** As a business owner, I want images to load quickly and be easy to replace, so that real photography can be added later without code changes.

#### Acceptance Criteria


1. THE Public_Pages SHALL render every raster or vector image through `next/image` with explicit alt text.
2. THE Content_Source SHALL reference every image by path under `public/images/`, and each referenced file SHALL exist.
3. THE Public_Pages SHALL set a `sizes` attribute on every `next/image` that is not a fixed-size icon. The `sizes` attribute is always set as a prop on `next/image`, including for SVG sources. For raster images that Next.js optimises, the rendered HTML carries that `sizes` value and a responsive `srcSet`. For SVG images, which Next.js 16 serves unoptimised, the rendered HTML has no `sizes` or `srcSet` attribute; this omission is expected framework behaviour and does not fail this criterion. An SVG image SHALL still use `next/image`, receive the `sizes` prop, have appropriate alt text, and keep its intrinsic width and height. Wherever another criterion requires a `sizes` attribute (including Requirements 3.13 and 4.10), it is read the same way.
4. THE Public_Pages SHALL use the Next.js 16.4.6 `next/image` loading API (`preload`, `loading` and `fetchPriority`) and SHALL NOT use the deprecated `priority` prop.
5. WHILE an image is concept or demonstration artwork rather than genuine Nail Up photography, THE Public_Pages SHALL begin its alt text with "Concept artwork:" and display a visible caption stating so.
6. THE Public_Pages SHALL NOT present concept artwork as genuine client work or real Nail Up photography.
7. THE `docs/IMAGE_MANIFEST.md` document SHALL list every new image added by this spec with its path, dimensions, alt text and replacement note.
8. IF a referenced image fails to load, THEN THE Public_Pages SHALL keep the surrounding layout intact and keep the alt text available.
9. THE Public_Pages SHALL use only original or properly licensed images and SHALL NOT copy imagery from reference sites.
10. WHERE a Public_Page has a Hero_Image, THE Public_Page SHALL load that Hero_Image with high priority using `fetchPriority="high"`, `loading="eager"` or `preload`, and SHALL use `preload` on no image other than the Hero_Image. The installed Next.js documentation recommends `loading="eager"` or `fetchPriority="high"` in most cases and `preload` only when the image must start loading from the document head.
11. THE Public_Pages SHALL NOT set `preload` on an image solely because it appears in the initial viewport.
12. THE Public_Pages SHALL render an image that is in the initial viewport but is not the Hero_Image with `loading="eager"` or the default lazy loading, as chosen in the design phase, and SHALL render every image below the initial viewport with `loading="lazy"`.
13. WHERE an image uses a Next.js 16 `next/image` prop that conflicts with another, such as `preload` with `loading`, THE Public_Pages SHALL follow the combinations documented in the installed Next.js 16.4.6 documentation.
14. THE Technical Design SHALL document the image loading strategy for the five Public_Pages as follows:
    - THE Technical Design SHALL identify the Hero_Image, if any, for each of the five Public_Pages.
    - THE Technical Design SHALL explain the loading strategy chosen for each identified Hero_Image, consistent with criterion 10.
    - THE Technical Design SHALL explain the loading strategy for each non-Hero_Image image in the initial viewport, including the first row of Gallery_Thumbnails on the Lookbook_Page, consistent with criterion 12 and Requirement 4 criterion 9.
    - THE Technical Design SHALL preserve the rule that only a genuine page Hero_Image may use `preload`, consistent with criteria 10 and 11 and Requirement 4 criterion 11.
    - THE Technical Design SHALL follow the installed Next.js 16.4.6 `next/image` loading API and its documented prop combinations, consistent with criteria 4 and 13.

### Requirement 10: Accessibility

**User Story:** As a visitor using assistive technology, I want every public page to be fully usable, so that I can learn about and contact Nail Up independently.

#### Acceptance Criteria

1. THE Public_Pages SHALL meet WCAG 2.2 Level AA colour contrast for text and interactive controls.
2. THE Public_Pages SHALL be fully operable by keyboard alone, in a logical focus order.
3. THE Public_Pages SHALL use semantic landmarks, with one `main` landmark per page.
4. THE Public_Pages SHALL give every link and button an accessible name that describes its purpose.
5. THE Public_Pages SHALL provide a text alternative for every informative image and an empty alt attribute for every decorative image.
6. THE Public_Pages SHALL render interactive targets with a minimum size of 44 by 44 CSS pixels.
7. WHEN a Contact_Form validation error occurs, THE Contact_Form SHALL associate the error message with its field through `aria-describedby` and `aria-invalid`.
8. THE Public_Pages SHALL not rely on colour alone to convey the selected filter, an error or a demonstration label.
9. THE Public_Pages SHALL remain usable when text is resized to 200 percent.

### Requirement 11: Navigation and Integration

**User Story:** As a visitor, I want to move between pages and into booking easily, so that I can go from inspiration to booking.

#### Acceptance Criteria

1. THE Application_Shell navigation SHALL link to each of the five Public_Pages, and WHILE a Public_Page is the current route, THE navigation SHALL mark the matching link as the current page.
2. WHEN a homepage link to a Public_Page is activated, THE Application_Shell SHALL resolve the route to the implemented page and not to a placeholder.
3. THE Public_Pages SHALL obtain internal paths through `getRoute()` so that an unknown path fails the build.
4. WHEN a visitor activates a booking CTA on a Public_Page, THE Public_Pages SHALL navigate to `/book` without implementing booking logic.
5. THE Public_Pages SHALL not modify or weaken the admin route boundary.
6. WHEN an unrecoverable rendering error occurs on a Public_Page, THE Application_Shell SHALL display the existing public error boundary.
7. WHEN the Homepage Featured Services, Meet The Artist and Love Notes sections are rendered, THE Homepage SHALL keep its current content and links unchanged.

### Requirement 12: Security and Privacy

**User Story:** As the business owner, I want the public pages to expose no secrets, and I want the demonstration Contact_Form to keep anything a visitor types only temporarily in their own browser for validation, so that client trust is protected. Specifically: (a) input is held only in browser component state for client-side validation; (b) there is no server-side collection or processing; (c) there is no network transmission, logging, analytics, telemetry or error-reporting transmission; (d) there is no browser or other persistence; and (e) there is no email sending or background submission.

#### Acceptance Criteria


1. THE Public_Pages SHALL contain no service-role key, API key or other privileged credential.
2. THE Public_Pages SHALL render all content as escaped text and SHALL NOT use `dangerouslySetInnerHTML` with content from the Content_Source.
3. THE Contact_Page SHALL perform no server-side collection or processing of personal data, and SHALL persist no personal data, in this spec. The only handling of entered values is the transient browser component state permitted by Requirement 8 criterion 15, used solely for client-side validation.
4. THE Public_Pages SHALL grant no write access to any data store.
5. THE Content_Source SHALL contain no real client name, photograph or review without recorded client permission.
6. THE Public_Pages SHALL contain no `.env` value, and `.env.example` SHALL contain placeholders only.
7. THE Contact_Form SHALL satisfy the privacy boundary in Requirement 8 criteria 15 to 18: entered values exist only in transient browser component state for validation, and involve no network request, API route, Server Action, external form service, console logging, analytics, telemetry, error-reporting transmission, browser or other storage, database write, email sending or background submission. THE Contact_Form satisfies this by construction, because it contains no HTML `<form>` element, no submit control, no submit event and no native form submission or navigation mechanism (Requirement 8 criterion 21).
8. THE Public_Pages SHALL NOT describe the Contact_Form as collecting, submitting or protecting real enquiries, and SHALL NOT claim rate limiting, spam protection or server validation for it.

### Requirement 13: Quality Verification

**User Story:** As a developer, I want automated checks for the pages, so that regressions in content rules and accessibility are caught.

#### Acceptance Criteria

1. THE project SHALL include unit tests that verify each Content_Schema accepts valid records and rejects invalid records.
2. THE project SHALL include unit tests that verify the Data_Access_Layer returns only published records and records in the specified category order.
3. THE project SHALL include unit tests for the price formatter, duration formatter and Price_Enquiry_Message selection.
4. THE project SHALL include component tests for the Lookbook filter and the Lightbox covering open, close, Escape, focus return, arrow navigation and wrap-around.
5. THE project SHALL include component tests for the Contact_Form covering the Zod rules, inline errors with `aria-invalid` and `aria-describedby`, focus on the first invalid field, the demonstration notice shown after valid input with working WhatsApp and email links, the absence of any wording that states or implies a message was sent or received other than the required statement that no message was sent, received or stored, the accessible name of the group, the `type="button"` "Check message" and "Clear" buttons, keyboard operation of both buttons, the Enter-key rules of Requirement 8 criterion 22 (Enter in Name or Email invokes the same validation as "Check message", Enter in the Message control inserts a newline and does not validate, and Enter during an active IME composition does not validate), and the absence of any honeypot or other hidden field or control.
6. THE project SHALL include tests that verify the Contact_Form makes no `fetch`, `XMLHttpRequest` or `sendBeacon` call, writes nothing to `localStorage`, `sessionStorage`, cookies or IndexedDB, and writes no entered value to the console, and that the server-rendered and hydrated DOM of the Contact_Page contains no `<form>` element and no `type="submit"` control, and that activating either button, or pressing Enter in the Name or Email field, dispatches no submit event, causes no navigation or reload, and leaves the page URL unchanged.
7. THE project SHALL include tests that verify the Contact_Page links, including `target="_blank"` and `rel="noopener noreferrer"` on WhatsApp and Instagram, a `mailto:` email link without `target="_blank"`, and the absence of invented address, hours, prices, artist details and ratings.
8. THE project SHALL include tests that verify the Testimonial Content_Schema rejects a `demonstration` record without the Demonstration_Attribution or with a client photograph, rejects a `genuine` record without a Permission_Record reference declaring text Permission_Coverage, and covers these combinations explicitly: a `genuine` record with text coverage and no photograph is accepted; a `genuine` record with a client photograph and both text and photograph coverage is accepted; a `genuine` record with a client photograph and text-only coverage is rejected; a `genuine` record with a client photograph and photograph-only coverage is rejected; a `genuine` record with no Permission_Record or no coverage is rejected. The tests SHALL also verify that no `genuine` Testimonial exists in the Content_Source.
9. THE project SHALL include tests that verify the Artist_Profile Content_Schema accepts a record with every optional field absent, rejects empty or whitespace-only values, and that the About_Page renders the Awaiting_Confirmation_State for each absent field.
10. THE project SHALL include tests that verify the Lookbook_Page lists all nine Lookbook_Categories plus "All" in the filter including categories with no items, shows the empty-category message, and includes every published item in the initial server-rendered HTML.
11. THE project SHALL include a check that no source file uses the deprecated `priority` prop of `next/image` and that `preload` is set only on a Hero_Image.
12. THE project SHALL pass `npm run typecheck`, `npm run lint` and `npm test` with no errors.
13. THE project SHALL complete `npm run build` with all five Public_Pages statically rendered.
14. THE project SHALL enforce the rule that `any` is not used without a justifying comment through the project's ESLint configuration or an explicit automated check, and SHALL NOT assume that such a rule exists. The current `eslint.config.mjs` extends `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript` and adds no rule of its own. The inherited `typescript-eslint` recommended set reports `@typescript-eslint/no-explicit-any`, but nothing in the configuration requires a justification comment on a suppression. The Technical Design phase SHALL therefore choose and record a verifiable mechanism, for example an ESLint rule that requires a description on `eslint-disable` directives, or a scripted check, and the implementation phase SHALL put it in place before this criterion is treated as met.
