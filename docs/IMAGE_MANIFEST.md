# Nail Up — Image Manifest

All images use `next/image`. Use **replaceable placeholders** until real Nail Up photography (or
properly licensed assets) is available. **Never** copy images from reference websites. Prioritise
hero loading; lazy-load the rest; prevent cumulative layout shift with explicit dimensions.

Local asset folders:

```
public/images/hero/
public/images/services/
public/images/lookbook/
public/images/artist/
public/images/clients/
public/images/branding/
```

## Manifest

| File | Folder | Purpose | Aspect ratio | Recommended dimensions | Alt text |
| --- | --- | --- | --- | --- | --- |
| hero-main.jpg | hero/ | Homepage editorial hero | 3:4 (portrait) | 1200×1600 | Close-up of a hand with sculpted nail-extension art |
| hero-secondary.jpg | hero/ | Layered hero accent | 1:1 | 1000×1000 | Detail of chrome nail finish |
| svc-extensions.jpg | services/ | Nail Extensions category | 4:5 | 1000×1250 | Freshly applied nail extensions |
| svc-signature.jpg | services/ | Signature Sets | 4:5 | 1000×1250 | Signature designed nail set |
| svc-custom-art.jpg | services/ | Custom Nail Art | 4:5 | 1000×1250 | Hand-painted custom nail art |
| svc-maintenance.jpg | services/ | Maintenance & Refills | 4:5 | 1000×1250 | Refill maintenance in progress |
| svc-removal.jpg | services/ | Removal & Repairs | 4:5 | 1000×1250 | Gentle nail removal step |
| look-french-01.jpg | lookbook/ | French category sample | varies (masonry) | ~1080 wide | French-tip nail design |
| look-chrome-01.jpg | lookbook/ | Chrome category sample | varies | ~1080 wide | Chrome mirror nail design |
| look-aura-01.jpg | lookbook/ | Aura category sample | varies | ~1080 wide | Aura gradient nail design |
| look-minimal-01.jpg | lookbook/ | Minimal category sample | varies | ~1080 wide | Minimalist nail design |
| look-bridal-01.jpg | lookbook/ | Bridal category sample | varies | ~1080 wide | Bridal nail design |
| look-bold-01.jpg | lookbook/ | Bold category sample | varies | ~1080 wide | Bold statement nail design |
| look-3d-01.jpg | lookbook/ | 3D Art category sample | varies | ~1080 wide | 3D sculpted nail art |
| look-seasonal-01.jpg | lookbook/ | Seasonal category sample | varies | ~1080 wide | Seasonal themed nail design |
| artist-portrait.jpg | artist/ | About page artist portrait | 4:5 | 1000×1250 | Nail Up artist at work _(placeholder — real photo pending)_ |
| studio-atmosphere.jpg | artist/ | Studio atmosphere | 3:2 | 1500×1000 | Nail Up studio interior _(placeholder — real photo pending)_ |
| client-canvas-01.jpg | clients/ | Approved client artwork (Client Canvas) | varies | ~1080 wide | Client-submitted nail inspiration _(only shown with explicit permission)_ |
| logo-wordmark.svg | branding/ | Primary wordmark | — | vector | Nail Up logo |
| logo-mark.svg | branding/ | Compact mark / favicon source | 1:1 | vector | Nail Up monogram |
| og-default.jpg | branding/ | Open Graph share image | 1.91:1 | 1200×630 | Nail Up — Your nails. Your canvas. |

Categories to represent in the lookbook: French, Chrome, Aura, Minimal, Bridal, Bold, 3D Art,
Custom, Seasonal. Add more numbered samples per category as real assets arrive. All alt text must be
descriptive for accessibility.

## Homepage concept artwork

Original SVG concept artwork used on the homepage until genuine Nail Up photography is available
(Feature Spec 02, decision A; see `docs/ASSUMPTIONS.md`). It is never presented as real Nail Up
photography, client work or Instagram posts. The table below is the alt-text source checked by the
homepage tests: keep it in sync with `lib/content/homepage-images.ts`, keep exactly four columns,
and never use `|` inside alt text.

<!-- homepage-concept-artwork:start -->
| File | Folder | Intrinsic size | Alt text |
| --- | --- | --- | --- |
| concept-hero-main.svg | hero/ | 1200×1600 | Concept artwork: a stylised hand with four long almond nails in plum, chrome, espresso and blush, set against a blush arch |
| concept-hero-accent.svg | hero/ | 1000×1000 | Concept artwork: a fingertip with an oversized mirror-chrome almond nail on a champagne circle |
| concept-artistry-01.svg | lookbook/ | 1000×1250 | Concept artwork: five almond nails fanned in an arc, each with a different design: French tip, chrome, aura, minimal line and dot, and plum with a champagne stripe |
| concept-artistry-02.svg | lookbook/ | 1000×1000 | Concept artwork: sweeping polish-stroke swatches in muted blush, dusty rose, plum and champagne, with a small espresso nail and a chrome swatch |
| concept-artistry-03.svg | lookbook/ | 1200×1600 | Concept artwork: a tall coffin nail with sculpted cream flowers and chrome pearl accents on deep espresso |
| concept-canvas-01.svg | clients/ | 1000×1250 | Concept artwork: a line sketch of an almond nail above five colour swatches on a tilted cream card |
| concept-canvas-02.svg | clients/ | 1000×1250 | Concept artwork: three stiletto nails with soft aura gradients in plum, dusty rose and champagne on muted blush |
| concept-canvas-03.svg | clients/ | 1000×1250 | Concept artwork: four squoval nails in milky cream joined by flowing espresso line art on champagne |
| concept-feed-01.svg | lookbook/ | 1000×1000 | Concept artwork: two almond nails with ivory French tips on dusty rose |
| concept-feed-02.svg | lookbook/ | 1000×1000 | Concept artwork: a mirror-chrome coffin nail inside fine chrome rings on deep espresso |
| concept-feed-03.svg | lookbook/ | 1000×1000 | Concept artwork: a muted blush almond nail with a single plum dot over a grid of small plum dots |
| concept-feed-04.svg | lookbook/ | 1000×1000 | Concept artwork: a champagne almond nail with a curved row of pearls inside an ivory arch on muted blush |
<!-- homepage-concept-artwork:end -->

## Public pages image usage

Which registered concept artwork each Feature Spec 03 Service and Lookbook record reuses
(`lib/content/sources/services.ts`, `lib/content/sources/lookbook-items.ts`). No new image files are
added by this spec. All referenced artwork is existing registered original concept artwork. It is
never presented as genuine Nail Up photography or client work. The table below is checked by
`tests/public-pages-assets.test.ts`: keep it in sync with the content sources, keep exactly six
columns, and never use `|` inside a cell.

<!-- public-pages-image-usage:start -->
| Record | Published | Image path | Intrinsic dimensions | Alt text | Replacement note |
| --- | --- | --- | --- | --- | --- |
| Service svc-nail-extensions | yes | /images/hero/concept-hero-main.svg | 1200×1600 | Concept artwork: a stylised hand with four long almond nails in plum, chrome, espresso and blush, set against a blush arch | Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available. |
| Service svc-signature-sets | yes | /images/lookbook/concept-artistry-01.svg | 1000×1250 | Concept artwork: five almond nails fanned in an arc, each with a different design: French tip, chrome, aura, minimal line and dot, and plum with a champagne stripe | Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available. |
| Service svc-custom-nail-art | yes | /images/lookbook/concept-artistry-03.svg | 1200×1600 | Concept artwork: a tall coffin nail with sculpted cream flowers and chrome pearl accents on deep espresso | Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available. |
| Service svc-maintenance-refills | yes | /images/lookbook/concept-artistry-02.svg | 1000×1000 | Concept artwork: sweeping polish-stroke swatches in muted blush, dusty rose, plum and champagne, with a small espresso nail and a chrome swatch | Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available. |
| Service svc-removal-repairs | yes | /images/hero/concept-hero-accent.svg | 1000×1000 | Concept artwork: a fingertip with an oversized mirror-chrome almond nail on a champagne circle | Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available. |
| Service svc-signature-sets-draft | no | /images/lookbook/concept-feed-04.svg | 1000×1000 | Concept artwork: a champagne almond nail with a curved row of pearls inside an ivory arch on muted blush | Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available. |
| LookbookItem look-french-01 | yes | /images/lookbook/concept-feed-01.svg | 1000×1000 | Concept artwork: two almond nails with ivory French tips on dusty rose | Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available. |
| LookbookItem look-chrome-01 | yes | /images/lookbook/concept-feed-02.svg | 1000×1000 | Concept artwork: a mirror-chrome coffin nail inside fine chrome rings on deep espresso | Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available. |
| LookbookItem look-minimal-01 | yes | /images/lookbook/concept-feed-03.svg | 1000×1000 | Concept artwork: a muted blush almond nail with a single plum dot over a grid of small plum dots | Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available. |
| LookbookItem look-3d-art-01 | yes | /images/lookbook/concept-artistry-03.svg | 1200×1600 | Concept artwork: a tall coffin nail with sculpted cream flowers and chrome pearl accents on deep espresso | Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available. |
| LookbookItem look-bridal-01 | yes | /images/lookbook/concept-feed-04.svg | 1000×1000 | Concept artwork: a champagne almond nail with a curved row of pearls inside an ivory arch on muted blush | Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available. |
| LookbookItem look-chrome-02 | no | /images/hero/concept-hero-accent.svg | 1000×1000 | Concept artwork: a fingertip with an oversized mirror-chrome almond nail on a champagne circle | Temporary concept artwork reused from the homepage image registry. Replace only when genuine, appropriately licensed and approved Nail Up photography is available. |
<!-- public-pages-image-usage:end -->
