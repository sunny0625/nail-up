import { AspectFrame } from "@/components/public-pages/aspect-frame";
import { DemonstrationLabel } from "@/components/public-pages/demonstration-label";
import type { LookbookItem } from "@/types/content";

/**
 * Responsive `sizes` for a Gallery_Thumbnail in the 1 / 2 / 3-column masonry
 * (Requirements 4.10 and 9.3). Always passed as a prop; Next.js does not
 * render it for SVG sources.
 */
export const LOOKBOOK_THUMBNAIL_SIZES = "(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw";

/** Alt-text prefix that marks concept or demonstration artwork (Requirement 9.5). */
const CONCEPT_ALT_PREFIX = "Concept artwork:";

/**
 * Whether an item's image is concept artwork. The content model has no concept
 * flag, so, as on the Services page, the rendered image's alt text decides.
 * It reads `image.alt` (the alt that `AspectFrame` renders), not the
 * independent `item.alt`.
 */
export function isConceptArtwork(item: LookbookItem): boolean {
  return item.image.alt.startsWith(CONCEPT_ALT_PREFIX);
}

type LookbookThumbnailProps = Readonly<{
  item: LookbookItem;
  /** 1-based position of the item in the unfiltered list; makes trigger names unique. */
  position: number;
  /** Id of the first item of the unfiltered list: the only thumbnail loaded eagerly. */
  firstItemId: string;
  /** `false` on the server, during hydration and with JavaScript off. */
  hydrated: boolean;
  /** Called with the item id when its trigger is activated. */
  onOpen: (itemId: string) => void;
  /** Registers or clears the trigger element so the gallery can restore focus. */
  registerTrigger: (itemId: string, element: HTMLButtonElement | null) => void;
}>;

/**
 * One Gallery_Thumbnail list item (Requirements 4.6, 4.9, 4.10, 4.11, 4.13).
 *
 * Loading follows the item's identity, not its position in the visible list:
 * `eager` only for the first item of the unfiltered list, `lazy` for every
 * other item. No `priority`, `preload` or `fetchPriority` is ever set, because
 * the Lookbook has no Hero_Image.
 *
 * The trigger button is a sibling of the `<figure>`, rendered only once
 * hydrated, so the image is never wrapped or re-parented and does not remount.
 * Its accessible name is `Open image ${position}: ${alt}`.
 */
export function LookbookThumbnail({
  item,
  position,
  firstItemId,
  hydrated,
  onOpen,
  registerTrigger,
}: LookbookThumbnailProps) {
  const eager = item.id === firstItemId;
  const caption = item.caption;
  const showDemonstrationLabel = item.authenticity === "demonstration";

  return (
    <li data-item-id={item.id} className="relative mb-md break-inside-avoid">
      <figure>
        <AspectFrame
          image={item.image}
          sizes={LOOKBOOK_THUMBNAIL_SIZES}
          loading={eager ? "eager" : "lazy"}
          concept={isConceptArtwork(item)}
        />
        {showDemonstrationLabel || caption ? (
          <figcaption className="mt-xs flex flex-wrap items-baseline gap-xs">
            {showDemonstrationLabel ? <DemonstrationLabel /> : null}
            {caption ? <span>{caption}</span> : null}
          </figcaption>
        ) : null}
      </figure>
      {hydrated ? (
        <button
          type="button"
          ref={(element) => registerTrigger(item.id, element)}
          onClick={() => onOpen(item.id)}
          aria-label={`Open image ${position}: ${item.alt}`}
          className="absolute inset-0 block h-full w-full min-h-11 min-w-11"
        />
      ) : null}
    </li>
  );
}
