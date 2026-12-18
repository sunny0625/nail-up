import { fireEvent, render, within } from "@testing-library/react";
import fc, { type Arbitrary } from "fast-check";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LookbookGallery } from "@/components/lookbook/lookbook-gallery";
import { LOOKBOOK_CATEGORIES, type LookbookCategoryValue } from "@/lib/content/lookbook-categories";
import type { LookbookItem } from "@/types/content";

/*
 * Property tests for the Lookbook gallery (Feature Spec 03, tasks 12.7 to
 * 12.11 and 12.18). This file holds one property per task, added in order.
 * Currently present: Property 10 (task 12.7), Property 11 (task 12.8),
 * Property 12 (task 12.9), Property 13 (task 12.10), Property 32 (task 12.11)
 * and the Lookbook portion of Property 29 (task 12.18).
 *
 * Plain RTL `render` has no hydration step, so `useHydrated()` is true and
 * the gallery is the hydrated one. jsdom is not a browser: these properties
 * check the rendered DOM, not real layout, focus or screen-reader output.
 */

const FILTER_GROUP_NAME = "Filter the lookbook by category";

/*
 * Oracle data for Property 10, written as literals from the Lookbook_Category
 * glossary entry in requirements.md (French, Chrome, Aura, Minimal, Bridal,
 * Bold, 3D Art, Custom, Seasonal), independent of `LOOKBOOK_CATEGORIES` and
 * `LOOKBOOK_CATEGORY_LABELS` in the code under test.
 */
const REFERENCE_FILTER_LABELS = [
  "All",
  "French",
  "Chrome",
  "Aura",
  "Minimal",
  "Bridal",
  "Bold",
  "3D Art",
  "Custom",
  "Seasonal",
] as const;

/*
 * Oracle data for Property 11: the display label of each category, as literals
 * from the same glossary entry, independent of `LOOKBOOK_CATEGORY_LABELS`.
 */
const REFERENCE_CATEGORY_LABELS: Readonly<Record<LookbookCategoryValue, string>> = {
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

const nonBlank = (text: string) => text.trim().length > 0;

type GeneratedFields = {
  category: LookbookCategoryValue;
  alt: string;
  caption: string | undefined;
  authenticity: LookbookItem["authenticity"];
  width: number;
  height: number;
};

/**
 * Published, valid LookbookItem records whose categories cover an arbitrary
 * subset of the nine categories. The subset is chosen first (it can be empty,
 * which gives an empty array), then every record draws its category from it,
 * so subsets of every size are common and not only the full set.
 */
const publishedItemsArbitrary: Arbitrary<LookbookItem[]> = fc
  .subarray<LookbookCategoryValue>([...LOOKBOOK_CATEGORIES])
  .chain((presentCategories) =>
    presentCategories.length === 0
      ? fc.constant<GeneratedFields[]>([])
      : fc.array(
          fc.record({
            category: fc.constantFrom(...presentCategories),
            alt: fc.string({ minLength: 1, maxLength: 30 }).filter(nonBlank),
            caption: fc.option(fc.string({ minLength: 1, maxLength: 30 }).filter(nonBlank), { nil: undefined }),
            authenticity: fc.constantFrom("demonstration", "confirmed"),
            width: fc.integer({ min: 100, max: 2000 }),
            height: fc.integer({ min: 100, max: 2000 }),
          }),
          { maxLength: 10 },
        ),
  )
  .map((records) =>
    records.map(
      (record, index): LookbookItem => ({
        id: `look-${index}`,
        image: {
          kind: "content",
          src: "/images/lookbook/concept-feed-01.svg",
          width: record.width,
          height: record.height,
          alt: `Concept artwork: ${record.alt.trim()}`,
        },
        alt: `Concept artwork: ${record.alt.trim()}`,
        category: record.category,
        ...(record.caption ? { caption: record.caption.trim() } : {}),
        authenticity: record.authenticity,
        published: true,
      }),
    ),
  );

/**
 * Records that always contain duplicate alt text (Property 32), by
 * construction:
 * - the base array has at least two records (`.filter` only lets such arrays
 *   through), with the ids, categories and other fields that
 *   `publishedItemsArbitrary` generated, so those still vary;
 * - the first two records are then given the same `shared` alt text, so every
 *   generated array holds at least two records with exactly equal `alt`;
 * - the remaining records take alt text from the same pool, which adds more
 *   duplicates and some distinct values.
 * - the second record takes the first record's category, so the duplicate pair
 *   can be kept together by a filter on that category; every later record keeps
 *   the category it was generated with, so categories still vary.
 * Only `alt` (all records) and the second record's `category` are rewritten.
 * Ids stay the unique `look-<index>` values and every record stays a valid
 * published LookbookItem. `publishedItemsArbitrary` itself is not changed.
 */
const DUPLICATE_ALT_POOL = ["Concept artwork: first look", "Concept artwork: second look"] as const;
const duplicateAltItemsArbitrary: Arbitrary<LookbookItem[]> = publishedItemsArbitrary
  .filter((items) => items.length >= 2)
  .chain((items) =>
    fc
      .tuple(
        fc.constantFrom(...DUPLICATE_ALT_POOL),
        fc.array(fc.constantFrom(...DUPLICATE_ALT_POOL), {
          minLength: items.length - 2,
          maxLength: items.length - 2,
        }),
      )
      .map(([shared, rest]) =>
        items.map((item, index) => ({
          ...item,
          alt: index < 2 ? shared : rest[index - 2],
          // The second record joins the first record's category, so a filter on that
          // category keeps the duplicate pair together. Later records keep their own.
          category: index === 1 ? items[0].category : item.category,
        })),
      ),
  );

type Property32Input = { items: LookbookItem[]; selected: "all" | LookbookCategoryValue };

/** Ordinary records with any selected filter. */
const ordinaryCase: Arbitrary<Property32Input> = fc.record({
  items: publishedItemsArbitrary,
  selected: fc.constantFrom<"all" | LookbookCategoryValue>("all", ...LOOKBOOK_CATEGORIES),
});

/**
 * Duplicate-alt records with a selected filter that keeps the duplicate pair
 * visible together. `selected` is drawn after the records are known, and is
 * either "all" or the category shared by the first two records. The first two
 * records have the same alt text and the same category (above), so under
 * either filter both are in the visible list.
 */
const duplicateAltCase: Arbitrary<Property32Input> = duplicateAltItemsArbitrary.chain((items) =>
  fc.record({
    items: fc.constant(items),
    selected: fc.constantFrom<"all" | LookbookCategoryValue>("all", items[0].category),
  }),
);

describe("Lookbook gallery properties", () => {
  // Feature: nail-up-public-pages, Property 10: Lookbook filter always offers all nine categories plus All
  // Validates: Requirements 4.3
  it("Property 10: the filter always offers All and all nine categories, whichever are present", () => {
    fc.assert(
      fc.property(publishedItemsArbitrary, (items) => {
        const { container, unmount } = render(<LookbookGallery items={items} />);
        try {
          const group = within(container).getByRole("group", { name: FILTER_GROUP_NAME });
          const buttons = within(group).getAllByRole("button");

          // Exactly the ten controls, in order, labelled as the glossary lists them.
          expect(buttons.map((button) => button.textContent)).toEqual([...REFERENCE_FILTER_LABELS]);

          // Every one of them is enabled, and the filter is not hidden or inert.
          for (const button of buttons) expect((button as HTMLButtonElement).disabled).toBe(false);
          expect(group.parentElement?.hasAttribute("aria-hidden")).toBe(false);
          expect(group.parentElement?.hasAttribute("inert")).toBe(false);
        } finally {
          unmount();
        }
      }),
      { numRuns: 100 },
    );
  });

  // Feature: nail-up-public-pages, Property 11: Lookbook filtering is an exact, order-preserving category predicate, and the announced count matches it
  // Validates: Requirements 4.4, 4.5, 4.7, 4.8
  //
  // The domain is arrays with at least one item. An empty gallery shows the
  // approved "No looks are published yet." message instead of a count or a
  // "Show all looks" button, and is covered by the example tests in
  // lookbook-gallery-interaction.test.tsx.
  it("Property 11: filtering is an exact, order-preserving category predicate and the announced count matches it", () => {
    fc.assert(
      fc.property(
        publishedItemsArbitrary.filter((items) => items.length > 0),
        fc.constantFrom<"all" | LookbookCategoryValue>("all", ...LOOKBOOK_CATEGORIES),
        (items, selected) => {
          const { container, unmount } = render(<LookbookGallery items={items} />);
          try {
            const group = within(container).getByRole("group", { name: FILTER_GROUP_NAME });
            const choose = (label: string) => fireEvent.click(within(group).getByRole("button", { name: label }));

            if (selected === "all") {
              // "All" is already selected, and an unchanged selection announces nothing
              // (Requirement 4.7), so reach it by a genuine change: another category, then All.
              choose(REFERENCE_CATEGORY_LABELS.french);
              choose("All");
            } else {
              choose(REFERENCE_CATEGORY_LABELS[selected]);
            }

            // The reference predicate, written out here and not taken from the component.
            const expectedIds = items
              .filter((item) => selected === "all" || item.category === selected)
              .map((item) => item.id);
            const renderedIds = Array.from(container.querySelectorAll("li[data-item-id]")).map((li) =>
              li.getAttribute("data-item-id"),
            );
            expect(renderedIds).toEqual(expectedIds); // exact set, original order, original ids

            const announcement = within(container).getByRole("status").textContent;
            const showAll = within(container).queryByRole("button", { name: "Show all looks" });
            if (selected !== "all" && expectedIds.length === 0) {
              expect(announcement).toBe(
                `There are no published ${REFERENCE_CATEGORY_LABELS[selected]} looks yet.`,
              );
              expect(showAll).not.toBeNull();
            } else {
              expect(announcement).toBe(`Showing ${expectedIds.length} of ${items.length} looks.`);
              expect(showAll).toBeNull();
            }
          } finally {
            unmount();
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  // Feature: nail-up-public-pages, Property 12: Gallery_Thumbnail loading attributes are fixed by item identity
  // Validates: Requirements 4.9, 4.11, 9.4, 9.11, 9.12
  //
  // The real next/image is used, so `preload`, `priority` and `fetchPriority`
  // are observed through their effects: `fetchPriority` becomes a `fetchpriority`
  // attribute, and `preload` or `priority` makes next/image add an image
  // `<link rel="preload">` to the document head. A `priority` without `loading`
  // would also leave the `loading` attribute off, which the exact check below
  // catches. This is a client render; server-rendered resource hints are not
  // examined here.
  it("Property 12: thumbnail loading is eager only for the first unfiltered item, before and after any filter", () => {
    fc.assert(
      fc.property(
        publishedItemsArbitrary.filter((items) => items.length > 0),
        fc.constantFrom<"all" | LookbookCategoryValue>("all", ...LOOKBOOK_CATEGORIES),
        (items, selected) => {
          const { container, unmount } = render(<LookbookGallery items={items} />);
          try {
            const firstItemId = items[0].id; // the first item of the UNFILTERED array

            const loadingById = (): Map<string, string | null> =>
              new Map(
                Array.from(container.querySelectorAll("li[data-item-id]")).map((li) => [
                  li.getAttribute("data-item-id") as string,
                  li.querySelector("img")?.getAttribute("loading") ?? null,
                ]),
              );
            const expectFixedByIdentity = (state: Map<string, string | null>) => {
              for (const [id, loading] of state) {
                // Exactly one of the two values: eager for the first item, lazy for every other.
                expect(loading, `item ${id}`).toBe(id === firstItemId ? "eager" : "lazy");
              }
            };

            const before = loadingById();
            expect(before.size).toBe(items.length);
            expectFixedByIdentity(before);

            const group = within(container).getByRole("group", { name: FILTER_GROUP_NAME });
            const choose = (label: string) => fireEvent.click(within(group).getByRole("button", { name: label }));
            if (selected === "all") {
              choose(REFERENCE_CATEGORY_LABELS.french); // a genuine change, then back to All
              choose("All");
            } else {
              choose(REFERENCE_CATEGORY_LABELS[selected]);
            }

            const after = loadingById();
            expectFixedByIdentity(after);
            // The value of any given item is the same before and after the filter change.
            for (const [id, loading] of after) expect(loading, `item ${id} after filtering`).toBe(before.get(id));

            // No thumbnail receives fetchPriority, and none caused an image preload.
            for (const image of Array.from(container.querySelectorAll("li[data-item-id] img"))) {
              expect(image.hasAttribute("fetchpriority")).toBe(false);
            }
            expect(document.head.querySelectorAll('link[rel="preload"][as="image"]')).toHaveLength(0);
          } finally {
            unmount();
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  // Feature: nail-up-public-pages, Property 13: Lookbook server-rendered HTML is the complete, inert-free gallery
  // Validates: Requirements 4.15, 4.16
  //
  // The array may be empty: an empty gallery renders no list items, and the
  // filter is still present and gated. The server HTML is parsed into a
  // detached element, so nothing is added to the document.
  it("Property 13: the server HTML is the complete gallery with no operable control", () => {
    fc.assert(
      fc.property(publishedItemsArbitrary, (items) => {
        const container = document.createElement("div");
        container.innerHTML = renderToString(<LookbookGallery items={items} />);

        // Exactly one list item per record, identified by data-item-id, in input order.
        const listItems = Array.from(container.querySelectorAll("li"));
        expect(listItems.map((li) => li.getAttribute("data-item-id"))).toEqual(items.map((item) => item.id));

        // No thumbnail trigger, and no button at all except the ten filter buttons, every one disabled.
        expect(container.querySelectorAll('button[aria-label^="Open image"]')).toHaveLength(0);
        const buttons = Array.from(container.querySelectorAll("button"));
        expect(buttons).toHaveLength(10);
        for (const button of buttons) expect(button.hasAttribute("disabled")).toBe(true);

        // The filter is not exposed: its wrapper is aria-hidden and inert, and holds every button.
        const wrapper = container.querySelector(`[role="group"][aria-label="${FILTER_GROUP_NAME}"]`)?.parentElement;
        expect(wrapper).toBeTruthy();
        expect(wrapper?.getAttribute("aria-hidden")).toBe("true");
        expect(wrapper?.hasAttribute("inert")).toBe(true);
        for (const button of buttons) expect(wrapper?.contains(button)).toBe(true);

        // The gallery itself is not inert or hidden: the filter wrapper is the only inert element,
        // and no list item sits inside an inert or aria-hidden ancestor.
        const inertElements = Array.from(container.querySelectorAll("[inert]"));
        expect(inertElements).toHaveLength(1);
        expect(inertElements[0]).toBe(wrapper);
        for (const li of listItems) {
          expect(li.closest("[inert]")).toBeNull();
          expect(li.closest('[aria-hidden="true"]')).toBeNull();
        }

        // No Lightbox.
        expect(container.querySelector('[role="dialog"]')).toBeNull();
        expect(container.querySelector("[data-lightbox-root]")).toBeNull();
      }),
      { numRuns: 100 },
    );
  });

  // Feature: nail-up-public-pages, Property 32: Lookbook DOM order and trigger names are logical and unique
  // Validates: Requirements 4.4, 4.6, 10.2, 10.4
  //
  // Half of the cases come from `ordinaryCase` (alt text is usually unique, any
  // selected filter) and half from `duplicateAltCase`, whose arrays always hold
  // a first pair with the same alt text and the same category, and whose
  // selected filter is either "all" or that shared category, so both records
  // of the pair are always visible together. The expected order is the input
  // order restricted to the selected category, and the expected alt text comes
  // from the generated record, not from the component.
  it("Property 32: DOM order follows the data order and trigger names are unique, even with duplicate alt text", () => {
    fc.assert(
      fc.property(
        fc.oneof(ordinaryCase, duplicateAltCase),
        ({ items, selected }) => {
          const { container, unmount } = render(<LookbookGallery items={items} />);
          try {
            const group = within(container).getByRole("group", { name: FILTER_GROUP_NAME });
            const choose = (label: string) => fireEvent.click(within(group).getByRole("button", { name: label }));
            if (selected === "all") {
              choose(REFERENCE_CATEGORY_LABELS.french); // a genuine change, then back to All
              choose("All");
            } else {
              choose(REFERENCE_CATEGORY_LABELS[selected]);
            }

            // The DOM order is the data order, restricted to the selected category.
            const expected = items.filter((item) => selected === "all" || item.category === selected);
            const listItems = Array.from(container.querySelectorAll("li[data-item-id]"));
            expect(listItems.map((li) => li.getAttribute("data-item-id"))).toEqual(expected.map((item) => item.id));

            // Each item has exactly one trigger, and the triggers follow the same order in the document.
            const triggers = within(container).queryAllByRole("button", { name: /^Open image / });
            expect(triggers).toHaveLength(expected.length);
            const names = listItems.map((li, index) => {
              const own = li.querySelectorAll('button[aria-label^="Open image"]');
              expect(own).toHaveLength(1);
              expect(own[0]).toBe(triggers[index]);
              return own[0].getAttribute("aria-label") as string;
            });

            // The names are pairwise distinct and each contains its item's alt text.
            expect(new Set(names).size).toBe(names.length);
            names.forEach((name, index) => expect(name).toContain(expected[index].alt));
          } finally {
            unmount();
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  // Feature: nail-up-public-pages, Property 29: Accessible names are present for data-driven interactive elements
  // Validates: Requirements 10.4
  //
  // Lookbook portion only: the Services and Testimonial-area portions are written in
  // tests/accessible-names.test.tsx (task 19.7). The accessible name of every hydrated
  // thumbnail trigger is the one the testing library computes from the DOM (its `name`
  // matcher is handed the computed name), not the raw `aria-label` attribute. Accessible
  // names collapse runs of whitespace, so the expected alt text is normalised the same way.
  it("Property 29 (Lookbook): every thumbnail trigger has a non-empty accessible name that includes its item's alt text", () => {
    const normalise = (text: string) => text.replace(/\s+/g, " ").trim();

    fc.assert(
      fc.property(
        fc.oneof(publishedItemsArbitrary, duplicateAltItemsArbitrary).filter((items) => items.length > 0),
        (items) => {
          const { container, unmount } = render(<LookbookGallery items={items} />);
          try {
            // Collect the accessible name that is computed for each button in the gallery.
            const computedNames = new Map<Element, string>();
            within(container).queryAllByRole("button", {
              name: (accessibleName, element) => {
                computedNames.set(element, accessibleName);
                return true;
              },
            });

            const listItems = Array.from(container.querySelectorAll("li[data-item-id]"));
            expect(listItems).toHaveLength(items.length);
            listItems.forEach((listItem, index) => {
              const trigger = listItem.querySelector('button[aria-label^="Open image"]');
              expect(trigger, `item ${index} has a trigger`).not.toBeNull();
              const accessibleName = computedNames.get(trigger as Element);
              expect(accessibleName, `item ${index} has a computed accessible name`).toBeDefined();
              expect(normalise(accessibleName as string).length, `item ${index} name is not empty`).toBeGreaterThan(0);
              expect(normalise(accessibleName as string)).toContain(normalise(items[index].alt));
            });
          } finally {
            unmount();
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
