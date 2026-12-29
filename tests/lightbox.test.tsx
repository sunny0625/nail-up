import { fireEvent, render, screen, within } from "@testing-library/react";
import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { LookbookGallery } from "@/components/lookbook/lookbook-gallery";
import { LOOKBOOK_CATEGORIES, type LookbookCategoryValue } from "@/lib/content/lookbook-categories";
import type { LookbookItem } from "@/types/content";

/*
 * Property tests for the Lookbook Lightbox (Feature Spec 03, tasks 12.12 to
 * 12.16). This file holds one property per task, added in order. Currently
 * present: Properties 14 (task 12.12), 15 (task 12.13), 16 (task 12.14),
 * 17 (task 12.15) and 31 (task 12.16).
 *
 * The Lightbox is opened the way a visitor opens it, by activating a
 * thumbnail trigger in the gallery. jsdom is not a browser: these properties
 * check the rendered DOM and attributes, not real focus, `inert` blocking,
 * layout or screen-reader output (see tests/lightbox-a11y.test.tsx and Manual
 * QA 5). The generator below is this file's own, because test files cannot
 * share one without importing each other's tests.
 */

const FILTER_GROUP_NAME = "Filter the lookbook by category";
const DIALOG_NAME = "Enlarged lookbook image";

/*
 * Oracle data: the display label of each category, as literals from the
 * Lookbook_Category glossary entry in requirements.md, independent of
 * `LOOKBOOK_CATEGORY_LABELS` in the code under test.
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

/**
 * One to ten valid published records with arbitrary categories and optional
 * captions. Each record has its own image `src`, so the image the Lightbox
 * shows identifies the record that was activated.
 */
const itemsArbitrary: Arbitrary<LookbookItem[]> = fc
  .array(
    fc.record({
      category: fc.constantFrom(...LOOKBOOK_CATEGORIES),
      alt: fc.string({ minLength: 1, maxLength: 30 }).filter(nonBlank),
      caption: fc.option(fc.string({ minLength: 1, maxLength: 30 }).filter(nonBlank), { nil: undefined }),
      authenticity: fc.constantFrom("demonstration", "confirmed"),
      width: fc.integer({ min: 100, max: 2000 }),
      height: fc.integer({ min: 100, max: 2000 }),
    }),
    { minLength: 1, maxLength: 10 },
  )
  .map((records) =>
    records.map(
      (record, index): LookbookItem => ({
        id: `look-${index}`,
        image: {
          kind: "content",
          src: `/images/lookbook/concept-lightbox-${index}.svg`,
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

type Property14Case = {
  items: LookbookItem[];
  selected: "all" | LookbookCategoryValue;
  indexSeed: number;
};

/**
 * The records, a selected filter chosen from "all" and the categories that
 * actually occur (so the visible list is never empty), and a seed that picks
 * an index into the visible list.
 */
const caseArbitrary: Arbitrary<Property14Case> = itemsArbitrary.chain((items) =>
  fc.record({
    items: fc.constant(items),
    selected: fc.constantFrom<"all" | LookbookCategoryValue>("all", ...new Set(items.map((item) => item.category))),
    indexSeed: fc.nat(),
  }),
);

type Mechanism = "next-button" | "arrow-right" | "previous-button" | "arrow-left";

type Property15Case = {
  items: LookbookItem[];
  selected: "all" | LookbookCategoryValue;
  start: "first" | "last" | number;
  mechanism: Mechanism;
  stepSeed: number;
};

/**
 * At least two records, and a selected filter whose visible list also has at
 * least two items ("all", or a category that occurs at least twice). The start
 * is the first item, the last item or any index, and the mechanism is any of
 * the four. Random generation makes each of those likely over 100 runs, but
 * does not guarantee any particular start or mechanism in a given execution;
 * the deterministic `EXAMPLES` below guarantee the combinations they list on
 * every execution. Built on `itemsArbitrary`, which is not changed.
 */
const navigationCaseArbitrary: Arbitrary<Property15Case> = itemsArbitrary
  .filter((items) => items.length >= 2)
  .chain((items) => {
    const counts = new Map<LookbookCategoryValue, number>();
    for (const item of items) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    const repeatedCategories = [...counts].filter(([, count]) => count >= 2).map(([category]) => category);
    return fc.record({
      items: fc.constant(items),
      selected: fc.constantFrom<"all" | LookbookCategoryValue>("all", ...repeatedCategories),
      start: fc.oneof(fc.constant<"first">("first"), fc.constant<"last">("last"), fc.nat()),
      mechanism: fc.constantFrom<Mechanism>("next-button", "arrow-right", "previous-button", "arrow-left"),
      stepSeed: fc.nat(),
    });
  });

/**
 * Deterministic cases for Property 15: a fixed list of three valid published
 * records, each with its own image `src`, shown with "all" selected, for every
 * combination of the four mechanisms and the start indices 0 (first), 1
 * (interior) and 2 (last, n - 1): 12 cases. `stepSeed` 0 gives n + 1 = 4
 * steps, so every case crosses the wrap in its direction of travel and the
 * property checks the position and the image after every step. Each entry is
 * the argument tuple of the property, as fast-check's `examples` expects.
 */
const EXAMPLE_ITEMS: LookbookItem[] = (["french", "chrome", "bridal"] as const).map(
  (category, index): LookbookItem => ({
    id: `look-example-${index}`,
    image: {
      kind: "content",
      src: `/images/lookbook/concept-example-${index}.svg`,
      width: 1000,
      height: 1000,
      alt: `Concept artwork: example look ${index + 1}`,
    },
    alt: `Concept artwork: example look ${index + 1}`,
    category,
    authenticity: "demonstration",
    published: true,
  }),
);

const EXAMPLES: [Property15Case][] = (
  ["next-button", "previous-button", "arrow-right", "arrow-left"] as const satisfies readonly Mechanism[]
).flatMap((mechanism) =>
  (["first", 1, "last"] as const).map(
    (start): [Property15Case] => [{ items: EXAMPLE_ITEMS, selected: "all", start, mechanism, stepSeed: 0 }],
  ),
);

/** True when some element with no children has exactly this text. */
function hasLeafText(root: HTMLElement, text: string): boolean {
  return Array.from(root.querySelectorAll("*")).some((element) => element.children.length === 0 && element.textContent === text);
}

describe("Lightbox properties", () => {
  // Feature: nail-up-public-pages, Property 14: Lightbox shows the activated item and announces its position
  // Validates: Requirements 5.1, 5.9
  it("Property 14: activating a trigger opens the Lightbox on that item and announces its position in the filtered list", () => {
    fc.assert(
      fc.property(caseArbitrary, ({ items, selected, indexSeed }) => {
        const { container, unmount } = render(<LookbookGallery items={items} />);
        try {
          if (selected !== "all") {
            const group = within(container).getByRole("group", { name: FILTER_GROUP_NAME });
            fireEvent.click(within(group).getByRole("button", { name: REFERENCE_CATEGORY_LABELS[selected] }));
          }

          // The filtered list and the activated index, from the reference predicate.
          const visible = items.filter((item) => selected === "all" || item.category === selected);
          const index = indexSeed % visible.length;
          const expected = visible[index];

          const listItem = container.querySelectorAll("li[data-item-id]")[index];
          expect(listItem.getAttribute("data-item-id")).toBe(expected.id);
          fireEvent.click(listItem.querySelector('button[aria-label^="Open image"]') as HTMLElement);

          const dialog = screen.getByRole("dialog", { name: DIALOG_NAME });

          // That item's image.
          const image = within(dialog).getByRole("img");
          expect(image.getAttribute("src")).toBe(expected.image.src);
          expect(image.getAttribute("alt")).toBe(expected.image.alt);

          // Its caption, when it has one, and its category.
          if (expected.caption) expect(hasLeafText(dialog, expected.caption)).toBe(true);
          expect(hasLeafText(dialog, REFERENCE_CATEGORY_LABELS[expected.category])).toBe(true);

          // The position in the filtered list, announced politely.
          const position = within(dialog).getByText(`${index + 1} of ${visible.length}`);
          expect(position.getAttribute("aria-live")).toBe("polite");
        } finally {
          unmount(); // also runs the Lightbox cleanup, which restores scroll and `inert`
        }
      }),
      { numRuns: 100 },
    );
  }, 15_000);

  // Feature: nail-up-public-pages, Property 15: Lightbox navigation wraps correctly in both directions
  // Validates: Requirements 5.8
  //
  // Each run opens the Lightbox on a start index of a filtered list of n >= 2
  // items, then repeats one navigation mechanism between n + 1 and 2n + 1 times,
  // so every run crosses the wrap at least once. After every single step the
  // shown item and the announced position must equal the reference index
  // ((start + direction * steps) mod n), computed here and not by the component.
  //
  // The same property is asserted twice: 100 randomized runs, where the start
  // index and the mechanism are likely but not guaranteed to cover every case,
  // and then the 12 deterministic `EXAMPLES`, which guarantee on every
  // execution all four mechanisms at the first, an interior and the last index.
  it("Property 15: next and previous, by control or arrow key, visit the reference indices and wrap at both ends", () => {
    const property = fc.property(navigationCaseArbitrary, ({ items, selected, start, mechanism, stepSeed }) => {
      const { container, unmount } = render(<LookbookGallery items={items} />);
      try {
        if (selected !== "all") {
          const group = within(container).getByRole("group", { name: FILTER_GROUP_NAME });
          fireEvent.click(within(group).getByRole("button", { name: REFERENCE_CATEGORY_LABELS[selected] }));
        }

        const visible = items.filter((item) => selected === "all" || item.category === selected);
        const n = visible.length;
        const startIndex = start === "first" ? 0 : start === "last" ? n - 1 : start % n;

        const listItem = container.querySelectorAll("li[data-item-id]")[startIndex];
        expect(listItem.getAttribute("data-item-id")).toBe(visible[startIndex].id);
        fireEvent.click(listItem.querySelector('button[aria-label^="Open image"]') as HTMLElement);

        const direction = mechanism === "next-button" || mechanism === "arrow-right" ? 1 : -1;
        const steps = n + 1 + (stepSeed % (n + 1)); // between n + 1 and 2n + 1

        const activate = () => {
          const dialog = screen.getByRole("dialog", { name: DIALOG_NAME });
          if (mechanism === "next-button") {
            fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
          } else if (mechanism === "previous-button") {
            fireEvent.click(within(dialog).getByRole("button", { name: "Previous" }));
          } else {
            fireEvent.keyDown(document.activeElement ?? document.body, {
              key: mechanism === "arrow-right" ? "ArrowRight" : "ArrowLeft",
            });
          }
        };

        for (let step = 1; step <= steps; step += 1) {
          activate();
          const expectedIndex = (((startIndex + direction * step) % n) + n) % n;
          const dialog = screen.getByRole("dialog", { name: DIALOG_NAME });
          expect(within(dialog).getByText(`${expectedIndex + 1} of ${n}`), `step ${step}`).toBeTruthy();
          expect(within(dialog).getByRole("img").getAttribute("src"), `step ${step}`).toBe(
            visible[expectedIndex].image.src,
          );
        }
      } finally {
        unmount();
      }
    });

    // 1. The randomized runs: exactly 100 generated cases.
    fc.assert(property, { numRuns: 100 });
    // 2. The deterministic examples only. fast-check counts examples inside `numRuns` (it
    //    runs them first and stops after `numRuns` values in total), so `numRuns` equal to
    //    the number of examples runs every example and no randomized case.
    fc.assert(property, { numRuns: EXAMPLES.length, examples: EXAMPLES });
    // 112 executions, each rendering the gallery and stepping through the Lightbox, take
    // several seconds when the whole suite runs in parallel, so the default 5 s limit is
    // too short for this one test.
  }, 30_000);

  // Feature: nail-up-public-pages, Property 16: Lightbox mounts only the current item's Enlarged_Image
  // Validates: Requirements 5.11, 5.12
  //
  // An Enlarged_Image is an image inside the Lightbox's root; the grid's own
  // images are the Gallery_Thumbnails. Before the Lightbox opens, after every
  // navigation step and after it closes, the set of mounted Enlarged_Images is
  // compared with the reference: empty when closed, and exactly the current
  // item's image (identified by its unique `src`) when open. The reference
  // index comes from the start index and the number of arrow presses, not from
  // the component. No image preload link may appear in the document head, so
  // no neighbour is loaded ahead either.
  it("Property 16: only the current item's Enlarged_Image is mounted while open, and none while closed", () => {
    fc.assert(
      fc.property(
        caseArbitrary,
        fc.nat(),
        fc.constantFrom("ArrowRight", "ArrowLeft"),
        fc.constantFrom("escape", "close-button", "backdrop"),
        ({ items, selected, indexSeed }, stepSeed, arrowKey, closeVia) => {
          const { container, unmount } = render(<LookbookGallery items={items} />);
          try {
            if (selected !== "all") {
              const group = within(container).getByRole("group", { name: FILTER_GROUP_NAME });
              fireEvent.click(within(group).getByRole("button", { name: REFERENCE_CATEGORY_LABELS[selected] }));
            }

            const visible = items.filter((item) => selected === "all" || item.category === selected);
            const n = visible.length;
            const startIndex = indexSeed % n;

            /** The sources of the images mounted inside the Lightbox root. */
            const enlargedSources = () =>
              Array.from(document.querySelectorAll("[data-lightbox-root] img")).map((image) => image.getAttribute("src"));
            const thumbnailCount = () => container.querySelectorAll("li[data-item-id] img").length;
            const expectNothingPreloaded = () =>
              expect(document.head.querySelectorAll('link[rel="preload"][as="image"]')).toHaveLength(0);

            // Closed, before the visitor opens it: no Enlarged_Image, only the thumbnails.
            expect(enlargedSources()).toEqual([]);
            expect(thumbnailCount()).toBe(n);

            const listItem = container.querySelectorAll("li[data-item-id]")[startIndex];
            fireEvent.click(listItem.querySelector('button[aria-label^="Open image"]') as HTMLElement);

            // Open: exactly the current item's image, at the start and after every step.
            const steps = stepSeed % (2 * n + 2); // 0 to 2n + 1 presses
            for (let step = 0; step <= steps; step += 1) {
              if (step > 0) fireEvent.keyDown(document.activeElement ?? document.body, { key: arrowKey });
              const direction = arrowKey === "ArrowRight" ? 1 : -1;
              const currentIndex = (((startIndex + direction * step) % n) + n) % n;
              expect(enlargedSources(), `step ${step}`).toEqual([visible[currentIndex].image.src]);
              expect(thumbnailCount(), `step ${step}`).toBe(n); // the grid is untouched
              expectNothingPreloaded();
            }

            // Closed again, by each kind of close path: no Enlarged_Image left.
            if (closeVia === "escape") {
              fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
            } else if (closeVia === "close-button") {
              fireEvent.click(within(screen.getByRole("dialog", { name: DIALOG_NAME })).getByRole("button", { name: "Close" }));
            } else {
              fireEvent.click(document.querySelector("[data-lightbox-root]") as HTMLElement);
            }
            expect(screen.queryByRole("dialog")).toBeNull();
            expect(enlargedSources()).toEqual([]);
            expect(thumbnailCount()).toBe(n);
            expectNothingPreloaded();
          } finally {
            unmount();
          }
        },
      ),
      { numRuns: 100 },
    );
    // Like Property 15, each run renders the gallery and steps through the Lightbox, which
    // takes several seconds when the whole suite runs in parallel.
  }, 30_000);

  // Feature: nail-up-public-pages, Property 17: Lightbox close returns focus to the opening thumbnail
  // Validates: Requirements 5.4, 5.5, 5.6
  //
  // The opener is the trigger of the item at the generated start index, captured
  // before the Lightbox opens. After a generated number of arrow presses (so the
  // displayed item may differ from the opener), the Lightbox is closed by one of
  // five paths:
  //  - Escape, the Close button, a click on the backdrop;
  //  - "filter keeps opener": a filter change that closes the Lightbox
  //    programmatically while the opener stays in the list;
  //  - "filter drops opener": a filter change that removes the opener from the
  //    list, so the trigger is no longer connected.
  // Focus must then be on that exact trigger in the first four cases, and on no
  // thumbnail trigger at all in the last. jsdom does not give a clicked button
  // focus, so every focus here comes from the component's own `focus()` call.
  it("Property 17: closing returns focus to the opening trigger, and moves it nowhere when the trigger is gone", () => {
    fc.assert(
      fc.property(
        caseArbitrary,
        fc.nat(),
        fc.constantFrom("ArrowRight", "ArrowLeft"),
        fc.constantFrom("escape", "close-button", "backdrop", "filter-keeps-opener", "filter-drops-opener"),
        ({ items, selected, indexSeed }, stepSeed, arrowKey, closePath) => {
          const { container, unmount } = render(<LookbookGallery items={items} />);
          try {
            const group = () => within(container).getByRole("group", { name: FILTER_GROUP_NAME });
            const chooseFilter = (label: string) =>
              fireEvent.click(within(group()).getByRole("button", { name: label }));

            if (selected !== "all") chooseFilter(REFERENCE_CATEGORY_LABELS[selected]);

            const visible = items.filter((item) => selected === "all" || item.category === selected);
            const n = visible.length;
            const openerItem = visible[indexSeed % n];

            // A different category present in the data, to move the filter away from the opener.
            const otherCategories = [...new Set(items.map((item) => item.category))].filter(
              (category) => category !== openerItem.category,
            );
            fc.pre(closePath !== "filter-drops-opener" || otherCategories.length > 0);

            const opener = container.querySelector(
              `li[data-item-id="${openerItem.id}"] button[aria-label^="Open image"]`,
            ) as HTMLButtonElement;
            fireEvent.click(opener);
            expect(screen.getByRole("dialog", { name: DIALOG_NAME })).toBeTruthy();

            // Navigate, so the displayed item may differ from the one that opened the Lightbox.
            const presses = stepSeed % (2 * n + 2);
            for (let press = 0; press < presses; press += 1) {
              fireEvent.keyDown(document.activeElement ?? document.body, { key: arrowKey });
            }

            if (closePath === "escape") {
              fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
            } else if (closePath === "close-button") {
              fireEvent.click(within(screen.getByRole("dialog", { name: DIALOG_NAME })).getByRole("button", { name: "Close" }));
            } else if (closePath === "backdrop") {
              fireEvent.click(document.querySelector("[data-lightbox-root]") as HTMLElement);
            } else if (closePath === "filter-keeps-opener") {
              // From "all" to the opener's own category, otherwise to "all": a real change either way,
              // and the opener is in both lists.
              chooseFilter(selected === "all" ? REFERENCE_CATEGORY_LABELS[openerItem.category] : "All");
            } else {
              chooseFilter(REFERENCE_CATEGORY_LABELS[otherCategories[0]]);
            }

            expect(screen.queryByRole("dialog")).toBeNull();
            if (closePath === "filter-drops-opener") {
              // The trigger is gone, and focus was not handed to any other thumbnail.
              expect(opener.isConnected).toBe(false);
              const triggers = Array.from(document.querySelectorAll('button[aria-label^="Open image"]'));
              expect(triggers.includes(document.activeElement as Element)).toBe(false);
            } else {
              expect(opener.isConnected).toBe(true);
              expect(document.activeElement).toBe(opener); // the exact trigger, not just any thumbnail
            }
          } finally {
            unmount();
          }
        },
      ),
      { numRuns: 100 },
    );
    // This test took 3.7 s in a full-suite run, close to the 5 s default limit, because each
    // run renders the gallery and drives the Lightbox; 15 s leaves room under parallel load.
  }, 15_000);

  // Feature: nail-up-public-pages, Property 31: Lightbox cleanup is complete on every close path
  // Validates: Requirements 5.4, 5.5, 5.7
  //
  // Before the Lightbox opens, the test records the body's `overflow` (a generated
  // value), which elements are `inert` (one is made inert on purpose, as an element
  // that was inert for another reason), and starts spying on the document's
  // `addEventListener` and `removeEventListener`. It then opens the Lightbox and
  // closes it by one of five paths: Escape, the Close button, the backdrop,
  // unmounting the whole gallery (route navigation), or a filter selection made
  // through the gallery's own handler. Afterwards the page must be exactly as it
  // was, and every document `keydown` listener added meanwhile must have been
  // removed with the same function and capture flag. The spy check is the formal
  // form of what lightbox-a11y.test.tsx probes by dispatching keys.
  it("Property 31: every close path restores overflow and inert, removes the dialog and removes every keydown listener it added", () => {
    fc.assert(
      fc.property(
        caseArbitrary,
        fc.constantFrom("", "scroll", "auto"),
        fc.constantFrom("escape", "close-button", "backdrop", "unmount-gallery", "filter-selection"),
        ({ items, selected, indexSeed }, overflowBefore, closePath) => {
          const alreadyInert = document.createElement("div");
          alreadyInert.setAttribute("inert", "");
          document.body.append(alreadyInert);
          document.body.style.overflow = overflowBefore;

          const { container, unmount } = render(<LookbookGallery items={items} />);
          const addSpy = vi.spyOn(document, "addEventListener");
          const removeSpy = vi.spyOn(document, "removeEventListener");
          try {
            if (selected !== "all") {
              const group = within(container).getByRole("group", { name: FILTER_GROUP_NAME });
              fireEvent.click(within(group).getByRole("button", { name: REFERENCE_CATEGORY_LABELS[selected] }));
            }

            const visible = items.filter((item) => selected === "all" || item.category === selected);
            const openerItem = visible[indexSeed % visible.length];
            const inertBefore = Array.from(document.querySelectorAll("[inert]"));
            addSpy.mockClear();
            removeSpy.mockClear();

            fireEvent.click(
              container.querySelector(`li[data-item-id="${openerItem.id}"] button[aria-label^="Open image"]`) as HTMLElement,
            );
            expect(screen.getByRole("dialog", { name: DIALOG_NAME })).toBeTruthy();
            expect(document.body.style.overflow).toBe("hidden"); // it really locked the page first

            if (closePath === "escape") {
              fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
            } else if (closePath === "close-button") {
              fireEvent.click(within(screen.getByRole("dialog", { name: DIALOG_NAME })).getByRole("button", { name: "Close" }));
            } else if (closePath === "backdrop") {
              fireEvent.click(document.querySelector("[data-lightbox-root]") as HTMLElement);
            } else if (closePath === "unmount-gallery") {
              unmount();
            } else {
              // Any real filter change closes it: another category, or "All" when one is selected.
              const group = within(container).getByRole("group", { name: FILTER_GROUP_NAME });
              fireEvent.click(
                within(group).getByRole("button", {
                  name: selected === "all" ? REFERENCE_CATEGORY_LABELS[openerItem.category] : "All",
                }),
              );
            }

            // The dialog and its portal root are gone.
            expect(screen.queryByRole("dialog")).toBeNull();
            expect(document.querySelector("[data-lightbox-root]")).toBeNull();

            // Scroll is as it was, and the inert elements are exactly the ones that were inert before.
            expect(document.body.style.overflow).toBe(overflowBefore);
            const inertAfter = Array.from(document.querySelectorAll("[inert]"));
            expect(inertAfter).toHaveLength(inertBefore.length);
            for (const element of inertBefore) expect(inertAfter.includes(element)).toBe(true);
            expect(alreadyInert.hasAttribute("inert")).toBe(true);

            // Every document keydown listener added since opening was removed with the same
            // function and the same capture flag.
            const captureOf = (options: unknown) =>
              options === true || (typeof options === "object" && options !== null && (options as { capture?: boolean }).capture === true);
            const added = addSpy.mock.calls.filter(([type]) => type === "keydown");
            const removed = removeSpy.mock.calls.filter(([type]) => type === "keydown");
            expect(added.length, "the Lightbox adds a document keydown listener").toBeGreaterThan(0);
            const remaining = added.filter(
              ([, listener, options]) =>
                !removed.some(([, removedListener, removedOptions]) => removedListener === listener && captureOf(removedOptions) === captureOf(options)),
            );
            expect(remaining).toHaveLength(0);
          } finally {
            addSpy.mockRestore();
            removeSpy.mockRestore();
            unmount();
            alreadyInert.remove();
            document.body.style.overflow = "";
          }
        },
      ),
      { numRuns: 100 },
    );
    // Each run renders the gallery and opens and closes the Lightbox, which takes several
    // seconds when the whole suite runs in parallel, so the 5 s default limit is too short.
  }, 15_000);
});
