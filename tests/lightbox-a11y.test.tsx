import { fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Lightbox } from "@/components/lookbook/lightbox";
import { LookbookGallery } from "@/components/lookbook/lookbook-gallery";
import { LOOKBOOK_CATEGORY_LABELS } from "@/lib/content/lookbook-categories";
import { getLookbookItems } from "@/lib/content/lookbook";
import type { LookbookItem } from "@/types/content";

/*
 * Lightbox accessibility and lifecycle (Feature Spec 03, task 12.6;
 * Requirements 5.2 to 5.10 and 13.4). Example tests only: the generated
 * Lightbox properties belong to later subtasks.
 *
 * What jsdom does NOT prove (Manual QA 5, task 21.2):
 * - That `inert` really blocks focus, clicks and assistive technology. jsdom
 *   does not implement `inert`; these tests check the attribute only.
 * - Real Tab order or the browser's focus ring. The Lightbox moves focus by
 *   code on Tab, and these tests dispatch the key and read `activeElement`.
 * - What a screen reader announces from the dialog or the live region. They
 *   check the attributes and text that would be announced.
 * - Scroll blocking on touch devices or iOS Safari. They check the `overflow`
 *   style value only.
 */

const DIALOG_NAME = "Enlarged lookbook image";
const FILTER_GROUP_NAME = "Filter the lookbook by category";
const SCROLL_VALUE_BEFORE_OPEN = "scroll";

const items = await getLookbookItems();
const total = items.length;

// Elements that share <body> with the app, added before every test.
let alreadyInert: HTMLElement;
let routeAnnouncer: HTMLElement;
let unknownWidget: HTMLElement;
let nonContentElements: HTMLElement[];
let addedToBody: HTMLElement[];

beforeEach(() => {
  addedToBody = [];
  const add = (tag: string, inert = false): HTMLElement => {
    const element = document.createElement(tag);
    if (inert) element.setAttribute("inert", "");
    document.body.append(element);
    addedToBody.push(element);
    return element;
  };
  alreadyInert = add("div", true);
  routeAnnouncer = add("next-route-announcer");
  unknownWidget = add("x-third-party-widget");
  nonContentElements = ["script", "style", "link", "noscript", "template"].map((tag) => add(tag));
  document.body.style.overflow = SCROLL_VALUE_BEFORE_OPEN;
});

afterEach(() => {
  for (const element of addedToBody) element.remove();
  document.body.style.overflow = "";
});

/**
 * A page with a stand-in opener and the Lightbox open from the start. The
 * Lightbox only ever closes through its own `onClose`, as in the gallery.
 */
function Harness({
  list,
  initialIndex = 0,
  getOpener,
  onClose,
}: Readonly<{
  list: readonly LookbookItem[];
  initialIndex?: number;
  getOpener?: () => HTMLElement | null;
  onClose?: () => void;
}>) {
  const [open, setOpen] = useState(true);
  const openerRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={openerRef} type="button">
        Opener
      </button>
      <main>
        <p>Page content behind the dialog</p>
      </main>
      {open ? (
        <Lightbox
          items={list}
          initialIndex={initialIndex}
          onClose={() => {
            onClose?.();
            setOpen(false);
          }}
          getOpenerElement={getOpener ?? (() => openerRef.current)}
        />
      ) : null}
    </>
  );
}

function dialog(): HTMLElement {
  return screen.getByRole("dialog", { name: DIALOG_NAME });
}

function control(name: string): HTMLButtonElement {
  return within(dialog()).getByRole("button", { name }) as HTMLButtonElement;
}

function position(): string {
  return within(dialog()).getByText(/^\d+ of \d+$/).textContent ?? "";
}

/** Dispatches a key on the focused element and returns false when the event was default-prevented. */
function press(key: string, init: KeyboardEventInit = {}): boolean {
  return fireEvent.keyDown(document.activeElement ?? document.body, { key, ...init });
}

/** Everything the Lightbox changed on the page is back as it was, and its key handling is gone. */
function expectPageRestored(container: HTMLElement) {
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.querySelector("[data-lightbox-root]")).toBeNull();
  expect(container.hasAttribute("inert")).toBe(false);
  expect(document.body.style.overflow).toBe(SCROLL_VALUE_BEFORE_OPEN);
  expect(alreadyInert.hasAttribute("inert")).toBe(true); // already inert for another reason: left alone
  // Its key listener is gone: Escape and the arrows are no longer intercepted or cancelled.
  const bubbling = vi.fn();
  document.addEventListener("keydown", bubbling);
  try {
    expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: "ArrowRight" })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: "Tab" })).toBe(true);
    expect(bubbling).toHaveBeenCalledTimes(3);
  } finally {
    document.removeEventListener("keydown", bubbling);
  }
}

describe("dialog semantics and initial focus (Requirements 5.2, 5.3)", () => {
  it("opens as a modal dialog with an accessible name", () => {
    render(<Harness list={items} />);
    const element = dialog();
    expect(element.getAttribute("role")).toBe("dialog");
    expect(element.getAttribute("aria-modal")).toBe("true");
    expect(element.getAttribute("aria-label")).toBe(DIALOG_NAME);
  });

  it("moves initial focus to the Close button", () => {
    render(<Harness list={items} />);
    expect(document.activeElement).toBe(control("Close"));
  });

  it("shows the opened item and announces its position as n of total in a polite live region", () => {
    render(<Harness list={items} initialIndex={2} />);
    expect(position()).toBe(`3 of ${total}`);
    const region = within(dialog()).getByText(`3 of ${total}`);
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(within(dialog()).getByRole("img").getAttribute("alt")).toBe(items[2].image.alt);
    expect(within(dialog()).getByText(LOOKBOOK_CATEGORY_LABELS[items[2].category])).toBeTruthy();
  });

  it("gives Close, Previous and Next the 44 px minimum target classes", () => {
    render(<Harness list={items} />);
    for (const name of ["Close", "Previous", "Next"]) {
      expect(control(name).className, name).toContain("min-h-11");
      expect(control(name).className, name).toContain("min-w-11");
    }
  });
});

describe("focus trapping (Requirement 5.3)", () => {
  it("wraps Tab and Shift+Tab around Close, Previous and Next, cancelling the browser's own Tab", () => {
    render(<Harness list={items} />);
    expect(document.activeElement).toBe(control("Close"));

    expect(press("Tab")).toBe(false);
    expect(document.activeElement).toBe(control("Previous"));
    press("Tab");
    expect(document.activeElement).toBe(control("Next"));
    press("Tab"); // last control: wraps to the first
    expect(document.activeElement).toBe(control("Close"));

    press("Tab", { shiftKey: true }); // first control: wraps to the last
    expect(document.activeElement).toBe(control("Next"));
    press("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(control("Previous"));
  });

  it("keeps focus on Close when it is the only control (a one-item list)", () => {
    render(<Harness list={items.slice(0, 1)} />);
    expect(screen.queryByRole("button", { name: "Previous" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(position()).toBe("1 of 1");

    expect(press("Tab")).toBe(false);
    expect(document.activeElement).toBe(control("Close"));
    expect(press("Tab", { shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(control("Close"));
  });

  it("brings focus back inside when it is somehow outside the dialog", () => {
    render(<Harness list={items} />);
    const opener = screen.getByRole("button", { name: "Opener" });

    opener.focus();
    expect(document.activeElement).toBe(opener);
    press("Tab");
    expect(document.activeElement).toBe(control("Close"));

    opener.focus();
    press("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(control("Next"));
  });
});

describe("closing (Requirements 5.4, 5.5)", () => {
  it("closes on Escape, cancelling the key and keeping it from other document listeners", () => {
    const onClose = vi.fn();
    render(<Harness list={items} onClose={onClose} />);
    // Stands in for the MobileNav document-level Escape handler (bubble phase).
    const otherDocumentListener = vi.fn();
    document.addEventListener("keydown", otherDocumentListener);
    try {
      expect(press("Escape")).toBe(false);
      expect(otherDocumentListener).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", otherDocumentListener);
    }
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes on the Close button", () => {
    const onClose = vi.fn();
    render(<Harness list={items} onClose={onClose} />);
    fireEvent.click(control("Close"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes on a click on the backdrop itself", () => {
    const onClose = vi.fn();
    render(<Harness list={items} onClose={onClose} />);
    const backdrop = document.querySelector("[data-lightbox-root]") as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not close on a click inside the dialog", () => {
    const onClose = vi.fn();
    render(<Harness list={items} onClose={onClose} />);
    fireEvent.click(dialog());
    fireEvent.click(within(dialog()).getByRole("img"));
    fireEvent.click(within(dialog()).getByText(`1 of ${total}`));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: DIALOG_NAME })).toBeTruthy();
  });
});

describe("navigation (Requirement 5.8)", () => {
  it("moves with the arrow keys and wraps at both ends", () => {
    render(<Harness list={items} />);
    expect(position()).toBe(`1 of ${total}`);

    expect(press("ArrowRight")).toBe(false);
    expect(position()).toBe(`2 of ${total}`);
    expect(within(dialog()).getByRole("img").getAttribute("alt")).toBe(items[1].image.alt);

    press("ArrowLeft");
    press("ArrowLeft"); // from the first item, wraps to the last
    expect(position()).toBe(`${total} of ${total}`);
    expect(within(dialog()).getByRole("img").getAttribute("alt")).toBe(items[total - 1].image.alt);

    press("ArrowRight"); // from the last item, wraps to the first
    expect(position()).toBe(`1 of ${total}`);
  });

  it("moves with the Next and Previous buttons and wraps at both ends", () => {
    render(<Harness list={items} />);
    fireEvent.click(control("Previous")); // from the first item
    expect(position()).toBe(`${total} of ${total}`);
    fireEvent.click(control("Next")); // from the last item
    expect(position()).toBe(`1 of ${total}`);
    fireEvent.click(control("Next"));
    expect(position()).toBe(`2 of ${total}`);
  });

  it("leaves the arrow keys alone when a modifier is held", () => {
    render(<Harness list={items} />);
    expect(press("ArrowRight", { altKey: true })).toBe(true);
    expect(position()).toBe(`1 of ${total}`);
  });

  it("does not move on the arrow keys when there is only one item", () => {
    render(<Harness list={items.slice(0, 1)} />);
    press("ArrowRight");
    press("ArrowLeft");
    expect(position()).toBe("1 of 1");
  });
});

describe("background isolation and scroll lock (Requirements 5.3, 5.7)", () => {
  it("sets inert on the other body children, and on nothing else", () => {
    const { container } = render(<Harness list={items} />);
    const portalRoot = document.querySelector("[data-lightbox-root]") as HTMLElement;
    expect(container.hasAttribute("inert")).toBe(true);
    expect(unknownWidget.hasAttribute("inert")).toBe(true); // unknown custom elements are isolated too
    expect(portalRoot.hasAttribute("inert")).toBe(false);
    expect(routeAnnouncer.hasAttribute("inert")).toBe(false);
    for (const element of nonContentElements) {
      expect(element.hasAttribute("inert"), element.localName).toBe(false);
    }
  });

  it("locks scroll while open", () => {
    render(<Harness list={items} />);
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("restores exactly what it changed, and leaves an element that was already inert alone", () => {
    const { container } = render(<Harness list={items} />);
    expect(alreadyInert.hasAttribute("inert")).toBe(true);
    fireEvent.click(control("Close"));
    expectPageRestored(container);
  });

  it("restores an empty overflow value to empty", () => {
    document.body.style.overflow = "";
    render(<Harness list={items} />);
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.click(control("Close"));
    expect(document.body.style.overflow).toBe("");
  });
});

describe("cleanup on every way the Lightbox can go away (Requirements 5.4, 5.5, 5.7)", () => {
  it("Escape", () => {
    const { container } = render(<Harness list={items} />);
    press("Escape");
    expectPageRestored(container);
  });

  it("the Close button", () => {
    const { container } = render(<Harness list={items} />);
    fireEvent.click(control("Close"));
    expectPageRestored(container);
  });

  it("the backdrop", () => {
    const { container } = render(<Harness list={items} />);
    fireEvent.click(document.querySelector("[data-lightbox-root]") as HTMLElement);
    expectPageRestored(container);
  });

  it("unmounting the whole tree (as on route navigation)", () => {
    const { container, unmount } = render(<Harness list={items} />);
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    // The RTL container itself stays in <body>; it must not be left inert.
    expectPageRestored(container);
  });

  it("selecting a filter in the gallery", () => {
    const { container } = render(<LookbookGallery items={items} />);
    fireEvent.click(screen.getByRole("button", { name: /^Open image 1:/ }));
    expect(dialog()).toBeTruthy();
    const group = screen.getByRole("group", { name: FILTER_GROUP_NAME });
    fireEvent.click(within(group).getByRole("button", { name: LOOKBOOK_CATEGORY_LABELS[items[1].category] }));
    expectPageRestored(container);
  });

  it("leaves the page consistent when React StrictMode runs the effect twice", () => {
    const { container } = render(
      <StrictMode>
        <Harness list={items} />
      </StrictMode>,
    );
    expect(dialog()).toBeTruthy();
    expect(document.activeElement).toBe(control("Close"));
    expect(container.hasAttribute("inert")).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");
    expect(alreadyInert.hasAttribute("inert")).toBe(true);
    fireEvent.click(control("Close"));
    expectPageRestored(container);
  });
});

describe("focus return (Requirement 5.6)", () => {
  it.each([
    ["Escape", () => press("Escape")],
    ["the Close button", () => fireEvent.click(control("Close"))],
    ["the backdrop", () => fireEvent.click(document.querySelector("[data-lightbox-root]") as HTMLElement)],
  ] as const)("returns focus to the opener after %s", (_path, close) => {
    render(<Harness list={items} />);
    const opener = screen.getByRole("button", { name: "Opener" });
    close();
    expect(document.activeElement).toBe(opener);
  });

  it("returns focus to the exact thumbnail that opened it, even after moving to other items", () => {
    render(<LookbookGallery items={items} />);
    const second = screen.getByRole("button", { name: new RegExp(`^Open image 2:`) });
    const third = screen.getByRole("button", { name: new RegExp(`^Open image 3:`) });

    fireEvent.click(second);
    expect(position()).toBe(`2 of ${total}`);
    expect(document.activeElement).toBe(control("Close"));

    press("ArrowRight"); // now showing the third item
    expect(position()).toBe(`3 of ${total}`);
    press("Escape");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(second);
    expect(document.activeElement).not.toBe(third);
  });

  it("does not move focus when the opener is no longer connected", () => {
    const detached = document.createElement("button");
    const detachedFocus = vi.spyOn(detached, "focus");
    render(<Harness list={items} getOpener={() => detached} />);
    const harnessOpener = screen.getByRole("button", { name: "Opener" });
    expect(detached.isConnected).toBe(false);

    press("Escape");

    expect(detachedFocus).not.toHaveBeenCalled();
    // Focus is not handed to any other control either.
    expect(document.activeElement).not.toBe(harnessOpener);
    expect(document.activeElement).toBe(document.body);
  });

  it("does not move focus when there is no opener at all", () => {
    render(<Harness list={items} getOpener={() => null} />);
    const harnessOpener = screen.getByRole("button", { name: "Opener" });
    press("Escape");
    expect(document.activeElement).not.toBe(harnessOpener);
  });
});
