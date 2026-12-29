import { artistryImage03, feedImage01, feedImage02, feedImage03, feedImage04, heroAccentImage } from "@/lib/content/homepage-images";
import type { LookbookItem } from "@/lib/validation/lookbook-item";

/**
 * Lookbook Content_Source (Feature Spec 03, nail-up-public-pages; design:
 * Content_Source file shape).
 *
 * TEMPORARY CONTENT, see docs/ASSUMPTIONS.md. Every item is demonstration
 * content: reused concept artwork from the homepage image registry, not
 * Nail Up photography or client work. No new image files are added.
 *
 * Each item's `alt` is its image's registered alt text (`alt: image.alt`), so
 * the two always match and both begin "Concept artwork:".
 *
 * Categories with no suitable registered artwork are left empty for now:
 * Aura, Bold, Custom and Seasonal. The filter still offers them
 * (Requirement 4.3) and shows the empty-category message.
 *
 * Pages never import this module directly; they use the Data_Access_Layer.
 */
export const LOOKBOOK_ITEM_RECORDS: readonly LookbookItem[] = [
  {
    id: "look-french-01",
    image: feedImage01,
    alt: feedImage01.alt,
    category: "french",
    caption: "Ivory French tips",
    authenticity: "demonstration",
    published: true,
  },
  {
    id: "look-chrome-01",
    image: feedImage02,
    alt: feedImage02.alt,
    category: "chrome",
    caption: "Mirror chrome",
    authenticity: "demonstration",
    published: true,
  },
  {
    id: "look-minimal-01",
    image: feedImage03,
    alt: feedImage03.alt,
    category: "minimal",
    authenticity: "demonstration",
    published: true,
  },
  {
    id: "look-3d-art-01",
    image: artistryImage03,
    alt: artistryImage03.alt,
    category: "3d-art",
    caption: "Sculpted florals",
    authenticity: "demonstration",
    published: true,
  },
  {
    id: "look-bridal-01",
    image: feedImage04,
    alt: feedImage04.alt,
    category: "bridal",
    authenticity: "demonstration",
    published: true,
  },
  {
    id: "look-chrome-02",
    image: heroAccentImage,
    alt: heroAccentImage.alt,
    category: "chrome",
    authenticity: "demonstration",
    published: false,
  },
];
