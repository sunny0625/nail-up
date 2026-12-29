"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useHydrated } from "@/components/public-pages/use-hydrated";
import { LOOKBOOK_CATEGORY_LABELS } from "@/lib/content/lookbook-categories";
import type { LookbookItem } from "@/types/content";
import { Lightbox } from "./lightbox";
import { LookbookFilterBar, type LookbookFilter } from "./lookbook-filter-bar";
import { LookbookThumbnail } from "./lookbook-thumbnail";

type LookbookGalleryProps = Readonly<{
  /** Every published Lookbook item, in display order, from the Data_Access_Layer. */
  items: readonly LookbookItem[];
}>;

/** Shown when no Lookbook item is published at all. */
export const EMPTY_GALLERY_MESSAGE = "No looks are published yet.";

/**
 * Applied to the list only after the first actual filter change (Requirement
 * 4.12). `*:` targets each direct child, so the thumbnail component needs no
 * animation prop. Items that enter the list fade in over `--motion-duration`
 * (200 ms) with `--motion-ease`. Items that stay do not animate, and items
 * that leave simply disappear. The global reduced-motion rule sets transition
 * durations to zero, so under `prefers-reduced-motion` the change is instant.
 */
const FILTER_CHANGE_CLASSES =
  "*:transition-opacity *:duration-(--motion-duration) *:ease-(--motion-ease) *:starting:opacity-0";

/** Message for a category that has no published item (Requirement 4.8). */
function emptyCategoryMessage(filter: Exclude<LookbookFilter, "all">): string {
  return `There are no published ${LOOKBOOK_CATEGORY_LABELS[filter]} looks yet.`;
}

/**
 * The Lookbook gallery island: category filter, masonry list and Lightbox
 * (Requirements 4.1 to 4.8, 4.12, 4.15, 4.16, 5.6, 10.2).
 *
 * The server renders the "All" view: every published item, in order, with the
 * filter bar disabled and hidden and no thumbnail triggers (Requirements 4.15,
 * 4.16). After hydration the same nodes become operable. Filtering is React
 * state: items that do not match are not rendered, and nothing is hidden or
 * mutated in the DOM. Items are keyed by `item.id`, so a filter change keeps
 * the identity and order of the items that remain.
 */
export function LookbookGallery({ items }: LookbookGalleryProps) {
  const hydrated = useHydrated();
  const [activeCategory, setActiveCategory] = useState<LookbookFilter>("all");
  const [hasChangedFilter, setHasChangedFilter] = useState(false);
  const [openerId, setOpenerId] = useState<string | null>(null);

  // Trigger elements by item id, so the Lightbox can return focus to its
  // opener. A ref-held map never causes a re-render. It is created lazily and
  // only touched from callbacks, never during render.
  const triggerMapRef = useRef<Map<string, HTMLButtonElement> | null>(null);
  const registerTrigger = useCallback((itemId: string, element: HTMLButtonElement | null) => {
    triggerMapRef.current ??= new Map();
    if (element) triggerMapRef.current.set(itemId, element);
    else triggerMapRef.current.delete(itemId);
  }, []);

  // "Show all looks" removes itself from the page, so focus moves to the "All"
  // filter button once the update has been committed.
  const filterBarRef = useRef<HTMLDivElement>(null);
  const focusAllAfterUpdateRef = useRef(false);
  useEffect(() => {
    if (!focusAllAfterUpdateRef.current || activeCategory !== "all") return;
    focusAllAfterUpdateRef.current = false;
    filterBarRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [activeCategory]);

  const total = items.length;
  const visibleItems =
    activeCategory === "all" ? items : items.filter((item) => item.category === activeCategory);
  // Only the first item of the unfiltered list is loaded eagerly, whatever the filter.
  const firstItemId = items[0]?.id ?? "";
  // 1-based position in the unfiltered list: it keeps trigger names unique and stable.
  const positionById = new Map(items.map((item, index) => [item.id, index + 1] as const));

  function handleSelect(next: LookbookFilter) {
    if (next === activeCategory) return;
    setOpenerId(null); // a filter change always closes the Lightbox, so no stale opener survives
    setActiveCategory(next);
    setHasChangedFilter(true);
  }

  function handleShowAll() {
    focusAllAfterUpdateRef.current = true;
    handleSelect("all");
  }

  const emptyGallery = total === 0;
  const emptyCategory = !emptyGallery && visibleItems.length === 0 && activeCategory !== "all";

  let liveText = "";
  if (hasChangedFilter) {
    if (emptyGallery) liveText = EMPTY_GALLERY_MESSAGE;
    else if (activeCategory !== "all" && visibleItems.length === 0) liveText = emptyCategoryMessage(activeCategory);
    else liveText = `Showing ${visibleItems.length} of ${total} looks.`;
  }

  const openIndex = openerId === null ? -1 : visibleItems.findIndex((item) => item.id === openerId);

  return (
    <div>
      <div ref={filterBarRef}>
        <LookbookFilterBar activeCategory={activeCategory} hydrated={hydrated} onSelect={handleSelect} />
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {liveText}
      </p>
      {emptyGallery ? (
        <p>{EMPTY_GALLERY_MESSAGE}</p>
      ) : emptyCategory ? (
        <div>
          <p>{emptyCategoryMessage(activeCategory)}</p>
          <button
            type="button"
            onClick={handleShowAll}
            className="editorial-label border-hairline mt-sm min-h-11 min-w-11 px-sm text-xs"
          >
            Show all looks
          </button>
        </div>
      ) : (
        <ul
          className={`columns-1 gap-md md:columns-2 lg:columns-3 ${hasChangedFilter ? FILTER_CHANGE_CLASSES : ""}`}
        >
          {visibleItems.map((item) => (
            <LookbookThumbnail
              key={item.id}
              item={item}
              position={positionById.get(item.id) ?? 0}
              firstItemId={firstItemId}
              hydrated={hydrated}
              onOpen={setOpenerId}
              registerTrigger={registerTrigger}
            />
          ))}
        </ul>
      )}
      {openerId !== null && openIndex >= 0 ? (
        <Lightbox
          key={openerId}
          items={visibleItems}
          initialIndex={openIndex}
          onClose={() => setOpenerId(null)}
          getOpenerElement={() => triggerMapRef.current?.get(openerId) ?? null}
        />
      ) : null}
    </div>
  );
}
