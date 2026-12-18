import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AspectFrame } from "@/components/public-pages/aspect-frame";
import { DemonstrationLabel } from "@/components/public-pages/demonstration-label";
import { LOOKBOOK_CATEGORY_LABELS } from "@/lib/content/lookbook-categories";
import type { LookbookItem } from "@/types/content";
import { isConceptArtwork } from "./lookbook-thumbnail";

/** Accessible name of the dialog (Requirement 5.2). */
export const LIGHTBOX_DIALOG_LABEL = "Enlarged lookbook image";

/**
 * Responsive `sizes` for the Enlarged_Image: the panel is at most `max-w-narrow`
 * (48rem) wide and fills the viewport below 768px (Requirement 9.3). Always
 * passed as a prop; Next.js does not render it for SVG sources.
 */
export const LIGHTBOX_IMAGE_SIZES = "(min-width: 768px) 48rem, 100vw";

/**
 * Body children that are never made `inert`: non-content elements, and the
 * Next.js route announcer, which must keep announcing and has nothing focusable.
 * Every other body child, including unknown custom elements, is made `inert`.
 */
const NOT_ISOLATED_TAGS: ReadonlySet<string> = new Set([
  "script",
  "style",
  "link",
  "noscript",
  "template",
  "next-route-announcer",
]);

const FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type LightboxProps = Readonly<{
  /** The currently filtered, visible items. Navigation wraps within this list. */
  items: readonly LookbookItem[];
  /** Index, within `items`, of the item that opened the Lightbox. */
  initialIndex: number;
  /** Called when the visitor asks to close (Escape, Close, backdrop). */
  onClose: () => void;
  /**
   * Returns the element that opened the Lightbox, or null. It is read when the
   * Lightbox closes, so focus returns to the exact opener even after the
   * visitor navigated to other items (Requirement 5.6).
   */
  getOpenerElement: () => HTMLElement | null;
}>;

/**
 * Lookbook Lightbox (Requirements 5.1 to 5.13, 10.2, 10.6).
 *
 * A custom modal rendered through a portal into `document.body`. It must only
 * be rendered after a visitor activates a thumbnail, so it never runs on the
 * server and never loads an Enlarged_Image before then (Requirement 5.12).
 *
 * `role="dialog"` and `aria-modal` only declare semantics. Everything else is
 * done explicitly in the single effect below: initial focus, Tab trapping,
 * `inert` on the page behind, scroll lock and focus restoration.
 *
 * Only the current item's Enlarged_Image is mounted, as a separate
 * `AspectFrame` that is never the thumbnail. Neighbouring images are not
 * preloaded (Requirement 5.11 allows it; the design does not do it).
 *
 * There is deliberately no opening or item-change animation, so the Lightbox
 * trivially satisfies Requirement 5.13 (no animation under reduced motion).
 */
export function Lightbox({ items, initialIndex, onClose, getOpenerElement }: LightboxProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const rootRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const total = items.length;
  const item = items[currentIndex];

  // Effect Events read the latest props without making the effect below
  // re-run when the parent passes new callback identities.
  const requestClose = useEffectEvent(() => onClose());
  const readOpener = useEffectEvent(() => getOpenerElement());
  const step = useEffectEvent((delta: 1 | -1) => {
    if (total < 2) return;
    setCurrentIndex((index) => (index + delta + total) % total);
  });

  useEffect(() => {
    const root = rootRef.current;
    const dialog = dialogRef.current;
    const closeButton = closeButtonRef.current;
    if (!root || !dialog || !closeButton) return;

    // Everything is recorded here, inside the effect, so a repeated setup (React
    // StrictMode runs setup, cleanup, setup) starts from a clean page every time.
    const previousOverflow = document.body.style.overflow;
    const isolated: Element[] = [];
    for (const child of Array.from(document.body.children)) {
      if (child === root) continue;
      if (NOT_ISOLATED_TAGS.has(child.localName)) continue;
      if (child.hasAttribute("inert")) continue; // already inert for another reason: not ours to restore
      child.setAttribute("inert", "");
      isolated.push(child);
    }
    document.body.style.overflow = "hidden";
    closeButton.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        // Capture phase plus stopImmediatePropagation: the event never reaches
        // the MobileNav document-level Escape handler or React's own listener.
        event.preventDefault();
        event.stopImmediatePropagation();
        requestClose();
        return;
      }

      if (event.key === "Tab") {
        const controls = Array.from(dialog!.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
        event.preventDefault();
        if (controls.length === 0) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        const active = document.activeElement;
        if (!(active instanceof Node) || !dialog!.contains(active)) {
          // Focus is somehow outside the dialog: bring it back in.
          (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey) {
          (active === first ? last : controls[controls.indexOf(active as HTMLElement) - 1] ?? last).focus();
        } else {
          (active === last ? first : controls[controls.indexOf(active as HTMLElement) + 1] ?? first).focus();
        }
        return;
      }

      if ((event.key === "ArrowRight" || event.key === "ArrowLeft") && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        step(event.key === "ArrowRight" ? 1 : -1);
      }
    }

    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      // Order matters: listener, then inert, then scroll, then focus last
      // (an inert element cannot take focus).
      document.removeEventListener("keydown", handleKeyDown, true);
      for (const element of isolated) element.removeAttribute("inert");
      document.body.style.overflow = previousOverflow;
      const opener = readOpener();
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  // Defensive: the gallery only renders the Lightbox for an item in `items`.
  if (!item) return null;

  const caption = item.caption;

  return createPortal(
    <div
      ref={rootRef}
      data-lightbox-root
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-10 flex items-center justify-center bg-espresso text-ivory"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={LIGHTBOX_DIALOG_LABEL}
        className="max-h-screen w-full max-w-narrow overflow-y-auto bg-ivory p-md text-espresso"
      >
        <div className="mb-sm flex justify-end">
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="editorial-label border-hairline min-h-11 min-w-11 px-sm text-xs"
          >
            Close
          </button>
        </div>
        <AspectFrame
          key={item.id}
          image={item.image}
          sizes={LIGHTBOX_IMAGE_SIZES}
          loading="eager"
          concept={isConceptArtwork(item)}
        />
        <div className="mt-sm flex flex-wrap items-baseline gap-xs">
          {item.authenticity === "demonstration" ? <DemonstrationLabel /> : null}
          <span className="editorial-label text-xs">{LOOKBOOK_CATEGORY_LABELS[item.category]}</span>
          {caption ? <span>{caption}</span> : null}
        </div>
        <p aria-live="polite" aria-atomic="true" className="editorial-label mt-sm text-xs">
          {`${currentIndex + 1} of ${total}`}
        </p>
        {total >= 2 ? (
          <div className="mt-sm flex gap-xs">
            <button
              type="button"
              onClick={() => setCurrentIndex((index) => (index - 1 + total) % total)}
              className="editorial-label border-hairline min-h-11 min-w-11 px-sm text-xs"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setCurrentIndex((index) => (index + 1) % total)}
              className="editorial-label border-hairline min-h-11 min-w-11 px-sm text-xs"
            >
              Next
            </button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
