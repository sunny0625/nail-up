import Image from "next/image";
import type { HomepageImage } from "@/types/homepage";

/**
 * How the image is loaded (design: Image Loading Decision Table).
 * - "lazy": the default, for every image below the initial viewport.
 * - "eager": the single non-hero image a page chooses to load immediately.
 * - "preload": only a genuine Hero_Image. It is passed on its own, because
 *   Next.js 16 rejects combining `preload` with `loading="lazy"` or `priority`.
 */
export type AspectFrameLoading = "lazy" | "eager" | "preload";

type AspectFrameProps = Readonly<{
  image: HomepageImage;
  /** Required `sizes` attribute (Requirement 9.3). */
  sizes: string;
  /** Defaults to "lazy". The deprecated `priority` prop is never used. */
  loading?: AspectFrameLoading;
  /**
   * Set to `true` only for concept or demonstration artwork. It renders the
   * visible caption "Concept artwork" (Requirement 9.5). Defaults to `false`,
   * so no image is assumed to be concept artwork.
   */
  concept?: boolean;
}>;

/** The exact visible caption for concept artwork. */
export const CONCEPT_ARTWORK_CAPTION = "Concept artwork";

/**
 * Image frame shared by the Services, Lookbook, Love Notes and About pages.
 *
 * Layout space is reserved by passing the image's intrinsic `width` and
 * `height` to `next/image` with `w-full h-auto`, so the browser knows the
 * aspect ratio before the image loads. There is no inline aspect-ratio style,
 * no arbitrary aspect class and no hard-coded size. This follows the homepage
 * `EditorialImage` pattern.
 *
 * Content images use their alt text, and decorative images render `alt=""`
 * (Requirement 10.5). If the file fails to load, the reserved box and the alt
 * text remain (Requirement 9.8).
 */
export function AspectFrame({ image, sizes, loading = "lazy", concept = false }: AspectFrameProps) {
  return (
    <div>
      <Image
        src={image.src}
        width={image.width}
        height={image.height}
        alt={image.kind === "content" ? image.alt : ""}
        sizes={sizes}
        preload={loading === "preload" ? true : undefined}
        loading={loading === "preload" ? undefined : loading}
        className="block w-full h-auto"
      />
      {concept ? <p className="mt-xs editorial-label text-xs text-plum">{CONCEPT_ARTWORK_CAPTION}</p> : null}
    </div>
  );
}
