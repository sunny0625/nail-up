/**
 * Lookbook categories (Feature Spec 03, nail-up-public-pages).
 *
 * Plain constants with no Zod import, so client modules such as the Lookbook
 * gallery can use them without pulling Zod into the browser bundle. The Zod
 * schema in `lib/validation/lookbook-item.ts` builds its enum from this list,
 * so the schema and the filter UI share one source of truth (design: Lookbook
 * page, Data Models).
 *
 * The order is the fixed display order of the nine Lookbook_Categories in
 * requirements.md: French, Chrome, Aura, Minimal, Bridal, Bold, 3D Art,
 * Custom, Seasonal. The filter iterates this list rather than the categories
 * present in the content, so every category stays selectable even when it has
 * no published item (Requirement 4.3).
 */
export const LOOKBOOK_CATEGORIES = [
  "french",
  "chrome",
  "aura",
  "minimal",
  "bridal",
  "bold",
  "3d-art",
  "custom",
  "seasonal",
] as const;

/** One of the nine Lookbook category values. */
export type LookbookCategoryValue = (typeof LOOKBOOK_CATEGORIES)[number];

/** Visible display label for each Lookbook category. */
export const LOOKBOOK_CATEGORY_LABELS: Readonly<Record<LookbookCategoryValue, string>> = {
  french: "French",
  chrome: "Chrome",
  aura: "Aura",
  minimal: "Minimal",
  bridal: "Bridal",
  bold: "Bold",
  "3d-art": "3D Art",
  custom: "Custom",
  seasonal: "Seasonal",
};
