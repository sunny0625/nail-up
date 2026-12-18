import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LookbookGallery } from "@/components/lookbook/lookbook-gallery";
import {
  LOOKBOOK_CATEGORIES,
  LOOKBOOK_CATEGORY_LABELS,
  type LookbookCategoryValue,
} from "@/lib/content/lookbook-categories";
import { getLookbookItems } from "@/lib/content/lookbook";
import type { LookbookItem } from "@/types/content";

/*
 * Lookbook filter interaction (Feature Spec 03, task 12.5; Requirements 4.3 to
 * 4.8, 4.12, 10.2, 10.8, 13.10).
 *
 * A plain RTL `render` has no hydration step, so `useHydrated()` is already
 * true and the controls are live. These are example tests.
 *
 * What they do NOT prove (jsdom is not a browser):
 * - Real mouse focus. A real click gives a button focus in Chrome and Firefox
 *   but not in Safari. Focus is set explicitly here, and the tests show only
 *   what the component does or does not do to focus.
 * - Real keyboard activation. jsdom does not turn Enter or Space into a click.
 *   That is Manual QA 21.2.
 * - The fade. They assert the class names on the list, not animation timing,
 *   reduced-motion behaviour or appearance.
 * Lightbox behaviour is covered by later subtasks, not here.
 */

const FILTER_GROUP_NAME = "Filter the lookbook by category";
const FADE_CLASSES = [
  "*:transition-opacity",
  "*:duration-(--motion-duration)",
  "*:ease-(--motion-ease)",
  "*:starting:opacity-0",
];

const items = await getLookbookItems();
const total = items.length;

/** The real items, with the first three moved into "french", so one filter keeps several items in order. */
const crowdedItems: readonly LookbookItem[] = items.map((item, index) =>
  index < 3 ? { ...item, category: "french" as const } : item,
);

/** Only French items, so every other category is guaranteed empty whatever the source data holds. */
const frenchOnly = items.filter((item) => item.category === "french");

function filterButton(name: string): HTMLButtonElement {
  const group = screen.getByRole("group", { name: FILTER_GROUP_NAME });
  return within(group).getByRole("button", { name }) as HTMLButtonElement;
}

function categoryButton(category: LookbookCategoryValue): HTMLButtonElement {
  return filterButton(LOOKBOOK_CATEGORY_LABELS[category]);
}

function renderedIds(container: HTMLElement): (string | null)[] {
  return Array.from(container.querySelectorAll("li[data-item-id]")).map((li) => li.getAttribute("data-item-id"));
}

function idsOf(list: readonly LookbookItem[], category: LookbookCategoryValue | "all"): string[] {
  return list.filter((item) => category === "all" || item.category === category).map((item) => item.id);
}

function liveText(): string {
  return screen.getByRole("status").textContent ?? "";
}

describe("fixtures", () => {
  it("are meaningful: the real data has items, and the crowded fixture has several in one category", () => {
    expect(total).toBeGreaterThan(3);
    expect(frenchOnly.length).toBeGreaterThan(0);
    expect(idsOf(crowdedItems, "french").length).toBeGreaterThanOrEqual(3);
  });
});

describe("initial state", () => {
  it("shows every published item with All selected, no message, no fade classes and no dialog", () => {
    const { container } = render(<LookbookGallery items={items} />);
    expect(renderedIds(container)).toEqual(items.map((item) => item.id));
    expect(filterButton("All").getAttribute("aria-pressed")).toBe("true");
    for (const category of LOOKBOOK_CATEGORIES) {
      expect(categoryButton(category).getAttribute("aria-pressed")).toBe("false");
      expect(categoryButton(category).disabled).toBe(false);
    }
    expect(liveText()).toBe("");
    expect(screen.getByRole("status").getAttribute("aria-live")).toBe("polite");
    const list = container.querySelector("ul");
    for (const fadeClass of FADE_CLASSES) expect(list?.className).not.toContain(fadeClass);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lists All then the nine categories in the approved order as the tab order", () => {
    render(<LookbookGallery items={items} />);
    const group = screen.getByRole("group", { name: FILTER_GROUP_NAME });
    const names = within(group)
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(names).toEqual(["All", ...LOOKBOOK_CATEGORIES.map((category) => LOOKBOOK_CATEGORY_LABELS[category])]);
  });

  it("treats re-selecting All as a no-op: no announcement and no fade classes", () => {
    const { container } = render(<LookbookGallery items={items} />);
    fireEvent.click(filterButton("All"));
    expect(liveText()).toBe("");
    for (const fadeClass of FADE_CLASSES) expect(container.querySelector("ul")?.className).not.toContain(fadeClass);
    expect(renderedIds(container)).toEqual(items.map((item) => item.id));
  });
});

describe("selecting each category", () => {
  it.each(LOOKBOOK_CATEGORIES.map((category) => [category] as const))(
    "%s: shows exactly its items, marks it pressed and announces the result",
    (category) => {
      const { container } = render(<LookbookGallery items={items} />);
      fireEvent.click(categoryButton(category));

      const expected = idsOf(items, category);
      expect(renderedIds(container)).toEqual(expected);
      expect(categoryButton(category).getAttribute("aria-pressed")).toBe("true");
      expect(filterButton("All").getAttribute("aria-pressed")).toBe("false");

      if (expected.length > 0) {
        expect(liveText()).toBe(`Showing ${expected.length} of ${total} looks.`);
      } else {
        const message = `There are no published ${LOOKBOOK_CATEGORY_LABELS[category]} looks yet.`;
        expect(liveText()).toBe(message);
        expect(screen.getByText(message, { selector: "p:not([role='status'])" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Show all looks" })).toBeTruthy();
        // The category stays selectable.
        expect(categoryButton(category).disabled).toBe(false);
      }
    },
  );

  it("keeps the source order of several matching items", () => {
    const { container } = render(<LookbookGallery items={crowdedItems} />);
    fireEvent.click(categoryButton("french"));
    const expected = idsOf(crowdedItems, "french");
    expect(expected.length).toBeGreaterThanOrEqual(3);
    expect(renderedIds(container)).toEqual(expected);
    // The same subsequence of the original order.
    const original = crowdedItems.map((item) => item.id);
    expect(expected).toEqual(original.filter((id) => expected.includes(id)));
    expect(liveText()).toBe(`Showing ${expected.length} of ${crowdedItems.length} looks.`);
  });

  it("returns to the complete list, in the original order, when All is selected again", () => {
    const { container } = render(<LookbookGallery items={items} />);
    fireEvent.click(categoryButton("bridal"));
    fireEvent.click(filterButton("All"));
    expect(renderedIds(container)).toEqual(items.map((item) => item.id));
    expect(filterButton("All").getAttribute("aria-pressed")).toBe("true");
    expect(liveText()).toBe(`Showing ${total} of ${total} looks.`);
  });

  it("shows the selected state with more than colour: aria-pressed, underline and heavier weight", () => {
    render(<LookbookGallery items={items} />);
    fireEvent.click(categoryButton("chrome"));
    const pressed = screen
      .getAllByRole("button")
      .filter((button) => button.getAttribute("aria-pressed") === "true");
    expect(pressed).toEqual([categoryButton("chrome")]);
    expect(categoryButton("chrome").className).toContain("underline");
    expect(categoryButton("chrome").className).toContain("font-semibold");
    expect(filterButton("All").className).not.toContain("underline");
    expect(filterButton("All").className).not.toContain("font-semibold");
  });
});

describe("an empty category", () => {
  it("shows the named message, a Show all looks button and no list, and stays selected", () => {
    const { container } = render(<LookbookGallery items={frenchOnly} />);
    fireEvent.click(categoryButton("aura"));
    const message = "There are no published Aura looks yet.";
    expect(screen.getByText(message, { selector: "p:not([role='status'])" })).toBeTruthy();
    expect(liveText()).toBe(message);
    expect(screen.getByRole("status").getAttribute("aria-live")).toBe("polite");
    expect(screen.getByRole("button", { name: "Show all looks" })).toBeTruthy();
    expect(container.querySelector("ul")).toBeNull();
    expect(categoryButton("aura").getAttribute("aria-pressed")).toBe("true");
  });

  it("leaves focus on the selected category's filter button", () => {
    render(<LookbookGallery items={frenchOnly} />);
    const aura = categoryButton("aura");
    // jsdom does not focus a button on click, so focus it as a user's click would in most browsers.
    aura.focus();
    expect(document.activeElement).toBe(aura);
    fireEvent.click(aura);
    expect(document.activeElement).toBe(aura);
    expect(aura.isConnected).toBe(true);
    expect(categoryButton("aura")).toBe(aura); // the same node, not a replacement
  });

  it("Show all looks restores the list, removes itself and moves focus to the All button", () => {
    const { container } = render(<LookbookGallery items={frenchOnly} />);
    fireEvent.click(categoryButton("aura"));
    const showAll = screen.getByRole("button", { name: "Show all looks" });
    showAll.focus();
    fireEvent.click(showAll);

    expect(renderedIds(container)).toEqual(frenchOnly.map((item) => item.id));
    expect(screen.queryByRole("button", { name: "Show all looks" })).toBeNull();
    expect(showAll.isConnected).toBe(false);
    expect(filterButton("All").getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(filterButton("All"));
    expect(liveText()).toBe(`Showing ${frenchOnly.length} of ${frenchOnly.length} looks.`);
  });

  it("does not use the reset-focus behaviour for a normal All selection", () => {
    render(<LookbookGallery items={items} />);
    const bridal = categoryButton("bridal");
    bridal.focus();
    fireEvent.click(bridal);
    fireEvent.click(filterButton("All")); // a normal All selection, not "Show all looks"
    expect(document.activeElement).toBe(bridal);
  });

  it("does not steal focus on a later normal All selection after Show all looks was used", () => {
    render(<LookbookGallery items={frenchOnly} />);
    fireEvent.click(categoryButton("aura"));
    fireEvent.click(screen.getByRole("button", { name: "Show all looks" })); // flag set, then cleared
    expect(document.activeElement).toBe(filterButton("All"));

    const bold = categoryButton("bold");
    fireEvent.click(bold);
    bold.focus();
    fireEvent.click(filterButton("All"));
    expect(document.activeElement).toBe(bold);
  });
});

describe("an empty gallery", () => {
  it("shows the neutral message, no list and no Show all looks button, with the filter still listed", () => {
    const { container } = render(<LookbookGallery items={[]} />);
    expect(screen.getByText("No looks are published yet.")).toBeTruthy();
    expect(container.querySelector("ul")).toBeNull();
    expect(screen.queryByRole("button", { name: "Show all looks" })).toBeNull();
    const group = screen.getByRole("group", { name: FILTER_GROUP_NAME });
    expect(within(group).getAllByRole("button")).toHaveLength(10);
  });
});

describe("thumbnail triggers while filtering", () => {
  it("names each trigger with its position in the unfiltered list", () => {
    render(<LookbookGallery items={items} />);
    const index = items.findIndex((item) => item.category === "bridal");
    expect(index).toBeGreaterThan(0); // not the first item, so the position differs from its place in the filtered list
    fireEvent.click(categoryButton("bridal"));
    const triggers = screen.getAllByRole("button", { name: /^Open image / });
    expect(triggers.map((trigger) => trigger.getAttribute("aria-label"))).toEqual([
      `Open image ${index + 1}: ${items[index].alt}`,
    ]);
  });
});

describe("fade classes", () => {
  it("are absent at first and applied to the list after the first genuine change", () => {
    const { container } = render(<LookbookGallery items={items} />);
    for (const fadeClass of FADE_CLASSES) expect(container.querySelector("ul")?.className).not.toContain(fadeClass);

    fireEvent.click(categoryButton("french"));
    const list = container.querySelector("ul");
    for (const fadeClass of FADE_CLASSES) expect(list?.className).toContain(fadeClass);

    // They remain once a change has happened.
    fireEvent.click(filterButton("All"));
    for (const fadeClass of FADE_CLASSES) expect(container.querySelector("ul")?.className).toContain(fadeClass);
  });
});

describe("keyboard semantics (jsdom proves only the native button contract)", () => {
  it("uses native buttons and does not cancel Enter or Space", () => {
    render(<LookbookGallery items={items} />);
    const chrome = categoryButton("chrome");
    expect(chrome.tagName).toBe("BUTTON");
    expect(chrome.getAttribute("type")).toBe("button");
    expect(chrome.hasAttribute("tabindex")).toBe(false);

    // fireEvent returns false when the event was default-prevented.
    expect(fireEvent.keyDown(chrome, { key: "Enter" })).toBe(true);
    expect(fireEvent.keyUp(chrome, { key: "Enter" })).toBe(true);
    expect(fireEvent.keyDown(chrome, { key: " " })).toBe(true);
    expect(fireEvent.keyUp(chrome, { key: " " })).toBe(true);

    // No custom handler reacted: nothing changed. Real Enter and Space activation is Manual QA 21.2.
    expect(chrome.getAttribute("aria-pressed")).toBe("false");
    expect(liveText()).toBe("");
  });
});
