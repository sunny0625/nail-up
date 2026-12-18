import {
  LOOKBOOK_CATEGORIES,
  LOOKBOOK_CATEGORY_LABELS,
  type LookbookCategoryValue,
} from "@/lib/content/lookbook-categories";

/** The selected filter: every item, or one of the nine Lookbook_Categories. */
export type LookbookFilter = "all" | LookbookCategoryValue;

/** Accessible name of the filter group (Requirement 4.6). */
export const LOOKBOOK_FILTER_GROUP_LABEL = "Filter the lookbook by category";

type LookbookFilterBarProps = Readonly<{
  /** The currently selected filter. */
  activeCategory: LookbookFilter;
  /**
   * `false` on the server, during hydration and with JavaScript off
   * (`useHydrated()` in the gallery island). See the hydration table in the
   * design: the same ten buttons are rendered either way, so hydration only
   * changes attributes and nothing remounts.
   */
  hydrated: boolean;
  onSelect: (filter: LookbookFilter) => void;
}>;

type FilterOption = Readonly<{ value: LookbookFilter; label: string }>;

/**
 * "All" followed by the nine categories, taken from `LOOKBOOK_CATEGORIES`
 * rather than from the items on the page, so every category stays selectable
 * even when it has no published item (Requirement 4.3).
 */
const FILTER_OPTIONS: readonly FilterOption[] = [
  { value: "all", label: "All" },
  ...LOOKBOOK_CATEGORIES.map((category) => ({
    value: category,
    label: LOOKBOOK_CATEGORY_LABELS[category],
  })),
];

/**
 * Lookbook category filter (Requirements 4.3, 4.6, 10.6, 10.8, 4.16).
 *
 * Before hydration the wrapper is `aria-hidden`, `inert` and `invisible` and
 * every button is `disabled`. The bar still takes up its own space, so it does
 * not push the gallery down when it becomes operable, and it exposes nothing
 * to assistive technology and cannot be focused or activated without
 * JavaScript. After hydration those attributes are removed from the same
 * nodes.
 *
 * The selected state is exposed with `aria-pressed` and shown with an
 * underline and a heavier weight, so colour is never the only cue.
 */
export function LookbookFilterBar({ activeCategory, hydrated, onSelect }: LookbookFilterBarProps) {
  return (
    <div
      aria-hidden={hydrated ? undefined : true}
      inert={!hydrated}
      className={hydrated ? "mb-md" : "invisible mb-md"}
    >
      <div role="group" aria-label={LOOKBOOK_FILTER_GROUP_LABEL} className="flex flex-wrap gap-xs">
        {FILTER_OPTIONS.map(({ value, label }) => {
          const selected = value === activeCategory;
          return (
            <button
              key={value}
              type="button"
              disabled={!hydrated}
              aria-pressed={selected}
              onClick={() => onSelect(value)}
              className={`editorial-label min-h-11 min-w-11 px-sm text-xs ${
                selected ? "font-semibold underline" : "font-normal"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
