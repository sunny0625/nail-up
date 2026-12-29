import Image from "next/image";
import type { HomepageImage } from "@/types/homepage";

type EditorialImageProps = Readonly<{
  image: HomepageImage;
  /**
   * "preload" for the single above-the-fold hero image (Next.js 16 `preload`,
   * the replacement for the deprecated `priority`); "lazy" for every other
   * image (the next/image default). Defaults to "lazy".
   */
  loading?: "preload" | "lazy";
}>;

/**
 * Homepage image: `next/image` with explicit intrinsic `width` and `height`, so
 * the browser reserves the image's space before it loads (no layout shift),
 * and `w-full h-auto`, so it scales to its container. Content images use their
 * registry alt text; decorative images render `alt=""`.
 *
 * `preload` is used on its own: Next.js rejects combining it with
 * `loading="lazy"` or `priority`, and advises against `fetchPriority`.
 */
export function EditorialImage({ image, loading = "lazy" }: EditorialImageProps) {
  return (
    <Image
      src={image.src}
      width={image.width}
      height={image.height}
      alt={image.kind === "content" ? image.alt : ""}
      preload={loading === "preload" ? true : undefined}
      className="block w-full h-auto"
    />
  );
}
