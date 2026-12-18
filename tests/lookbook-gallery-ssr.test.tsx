import { act } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi, type MockInstance } from "vitest";
import { LookbookGallery } from "@/components/lookbook/lookbook-gallery";
import { LOOKBOOK_CATEGORIES, LOOKBOOK_CATEGORY_LABELS } from "@/lib/content/lookbook-categories";
import { getLookbookItems } from "@/lib/content/lookbook";
import { LOOKBOOK_ITEM_RECORDS } from "@/lib/content/sources/lookbook-items";

/*
 * Server-rendered and hydrated Lookbook gallery (Feature Spec 03, task 12.5;
 * Requirements 4.3, 4.15, 4.16, 13.10).
 *
 * What these tests prove: the markup React renders on the server contains the
 * complete published gallery with no operable control, and React can hydrate
 * that markup without a mismatch or a remount.
 *
 * What they do NOT prove: this is jsdom, not a browser. Without JavaScript,
 * real layout, the `invisible` CSS, whether `inert` blocks focus and clicks,
 * and screen-reader output are checked by Manual QA 8, 9, 21.1 and 21.2.
 */

const FILTER_GROUP_NAME = "Filter the lookbook by category";

const items = await getLookbookItems();
const publishedIds = items.map((item) => item.id);
const unpublishedIds = LOOKBOOK_ITEM_RECORDS.filter((record) => !record.published).map((record) => record.id);

/** The server HTML of the gallery for `items`, parsed into a detached element. */
function serverMarkup(): { html: string; container: HTMLDivElement } {
  const html = renderToString(<LookbookGallery items={items} />);
  const container = document.createElement("div");
  container.innerHTML = html;
  return { html, container };
}

function filterWrapper(container: HTMLElement): HTMLElement {
  const group = container.querySelector<HTMLElement>(`[role="group"][aria-label="${FILTER_GROUP_NAME}"]`);
  if (!group?.parentElement) throw new Error("The filter group was not rendered.");
  return group.parentElement;
}

describe("Lookbook gallery server HTML (no JavaScript)", () => {
  it("has real published items and a real unpublished draft to check against", () => {
    expect(publishedIds.length).toBeGreaterThan(0);
    expect(unpublishedIds.length).toBeGreaterThan(0);
  });

  it("contains every published item, in Data_Access_Layer order, each with its image", () => {
    const { container } = serverMarkup();
    const rendered = Array.from(container.querySelectorAll("li[data-item-id]"));
    expect(rendered.map((li) => li.getAttribute("data-item-id"))).toEqual(publishedIds);
    for (const li of rendered) {
      const image = li.querySelector("img");
      expect(image, `item ${li.getAttribute("data-item-id")} has an image`).not.toBeNull();
      expect(image?.getAttribute("alt")).toBeTruthy();
    }
  });

  it("does not contain the unpublished draft", () => {
    const { html } = serverMarkup();
    for (const id of unpublishedIds) expect(html).not.toContain(id);
  });

  it("contains no thumbnail trigger and no Lightbox dialog", () => {
    const { container } = serverMarkup();
    expect(container.querySelectorAll('button[aria-label^="Open image"]')).toHaveLength(0);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector("[data-lightbox-root]")).toBeNull();
  });

  it("lists All and the nine categories, in the approved order, including categories with no items", () => {
    const { container } = serverMarkup();
    const group = container.querySelector(`[role="group"][aria-label="${FILTER_GROUP_NAME}"]`);
    const labels = Array.from(group?.querySelectorAll("button") ?? []).map((button) => button.textContent);
    expect(labels).toEqual(["All", ...LOOKBOOK_CATEGORIES.map((category) => LOOKBOOK_CATEGORY_LABELS[category])]);
    expect(labels).toHaveLength(10);
  });

  it("gates the filter: wrapper aria-hidden, inert and invisible, every button disabled", () => {
    const { container } = serverMarkup();
    const wrapper = filterWrapper(container);
    expect(wrapper.getAttribute("aria-hidden")).toBe("true");
    expect(wrapper.hasAttribute("inert")).toBe(true);
    expect(wrapper.classList.contains("invisible")).toBe(true);
    const buttons = Array.from(wrapper.querySelectorAll("button"));
    expect(buttons).toHaveLength(10);
    for (const button of buttons) expect(button.hasAttribute("disabled")).toBe(true);
  });

  it("renders the status live region empty", () => {
    const { container } = serverMarkup();
    const status = container.querySelector('[role="status"]');
    expect(status).not.toBeNull();
    expect(status?.getAttribute("aria-live")).toBe("polite");
    expect(status?.textContent).toBe("");
  });
});

describe("Lookbook gallery hydration (jsdom, React level only)", () => {
  it("hydrates the server markup without a mismatch, enables the controls and keeps the DOM nodes", async () => {
    const { container } = serverMarkup();
    document.body.append(container);

    // Everything below is created inside the try, and each cleanup step is
    // guarded, so a failure at any point (setup, an assertion or unmount)
    // still restores the spy, removes the listener and removes the container.
    let consoleErrors: MockInstance<typeof console.error> | undefined;
    let onWindowError: ((event: ErrorEvent) => void) | undefined;
    let root: Root | undefined;
    const recoverableErrors: unknown[] = [];
    const windowErrors: unknown[] = [];
    try {
      // Every channel React can report a hydration problem through is watched:
      // console.error (attribute mismatches), onRecoverableError (structural and
      // text mismatches) and the window "error" event (what reportError raises).
      consoleErrors = vi.spyOn(console, "error").mockImplementation(() => {});
      onWindowError = (event: ErrorEvent) => {
        windowErrors.push(event.error ?? event.message);
        event.preventDefault();
      };
      window.addEventListener("error", onWindowError);

      const serverItems = Array.from(container.querySelectorAll("li[data-item-id]"));
      const serverImages = Array.from(container.querySelectorAll("li[data-item-id] img"));
      const serverWrapper = filterWrapper(container);
      const serverButtons = Array.from(serverWrapper.querySelectorAll("button"));
      expect(serverWrapper.hasAttribute("inert")).toBe(true); // the starting point is the server state

      await act(async () => {
        root = hydrateRoot(container, <LookbookGallery items={items} />, {
          onRecoverableError: (error) => recoverableErrors.push(error),
        });
      });

      // Hydration diagnostics first, so a mismatch is reported before anything else.
      expect(consoleErrors.mock.calls, "console.error calls during hydration").toEqual([]);
      expect(recoverableErrors, "onRecoverableError calls during hydration").toEqual([]);
      expect(windowErrors, "window error events during hydration").toEqual([]);

      // The same DOM nodes are still there: nothing was remounted.
      const hydratedItems = Array.from(container.querySelectorAll("li[data-item-id]"));
      const hydratedImages = Array.from(container.querySelectorAll("li[data-item-id] img"));
      expect(hydratedItems).toHaveLength(serverItems.length);
      hydratedItems.forEach((li, index) => expect(li).toBe(serverItems[index]));
      expect(hydratedImages).toHaveLength(serverImages.length);
      hydratedImages.forEach((image, index) => expect(image).toBe(serverImages[index]));
      expect(filterWrapper(container)).toBe(serverWrapper);
      Array.from(serverWrapper.querySelectorAll("button")).forEach((button, index) =>
        expect(button).toBe(serverButtons[index]),
      );

      // The gating attributes are gone and the filter is enabled.
      expect(serverWrapper.hasAttribute("aria-hidden")).toBe(false);
      expect(serverWrapper.hasAttribute("inert")).toBe(false);
      expect(serverWrapper.classList.contains("invisible")).toBe(false);
      for (const button of serverButtons) expect(button.hasAttribute("disabled")).toBe(false);
      expect(serverButtons[0].getAttribute("aria-pressed")).toBe("true"); // "All" is selected

      // Thumbnail triggers now exist, with unique, position-numbered names.
      const triggers = Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-label^="Open image"]'));
      expect(triggers.map((trigger) => trigger.getAttribute("aria-label"))).toEqual(
        items.map((item, index) => `Open image ${index + 1}: ${item.alt}`),
      );

      // Hydration alone opens nothing.
      expect(container.querySelector('[role="dialog"]')).toBeNull();
    } finally {
      // Nested, so each step still runs if the one before it throws.
      try {
        await act(async () => {
          root?.unmount();
        });
      } finally {
        try {
          if (onWindowError) window.removeEventListener("error", onWindowError);
        } finally {
          try {
            consoleErrors?.mockRestore();
          } finally {
            container.remove();
          }
        }
      }
    }
  });
});
