import type { ContentImage } from "@/types/homepage";

/**
 * Homepage image registry: the only place that holds homepage image paths,
 * intrinsic sizes and alt text.
 *
 * Every image is original concept artwork, a temporary stand-in until genuine
 * Nail Up photography is available (decision A in
 * `.kiro/specs/nail-up-homepage/design.md`; Requirements 2.5 and 3.2 remain
 * unmet). Alt text describes what each artwork actually shows and begins
 * "Concept artwork:". It must match the "Homepage concept artwork" table in
 * `docs/IMAGE_MANIFEST.md`, and it never describes a photograph or real
 * client work.
 */

/* ── Hero ───────────────────────────────────────────────────────────────────── */

export const heroMainImage: ContentImage = {
  kind: "content",
  src: "/images/hero/concept-hero-main.svg",
  width: 1200,
  height: 1600,
  alt: "Concept artwork: a stylised hand with four long almond nails in plum, chrome, espresso and blush, set against a blush arch",
};

export const heroAccentImage: ContentImage = {
  kind: "content",
  src: "/images/hero/concept-hero-accent.svg",
  width: 1000,
  height: 1000,
  alt: "Concept artwork: a fingertip with an oversized mirror-chrome almond nail on a champagne circle",
};

/* ── Signature Nail Artistry ────────────────────────────────────────────────── */

export const artistryImage01: ContentImage = {
  kind: "content",
  src: "/images/lookbook/concept-artistry-01.svg",
  width: 1000,
  height: 1250,
  alt: "Concept artwork: five almond nails fanned in an arc, each with a different design: French tip, chrome, aura, minimal line and dot, and plum with a champagne stripe",
};

export const artistryImage02: ContentImage = {
  kind: "content",
  src: "/images/lookbook/concept-artistry-02.svg",
  width: 1000,
  height: 1000,
  alt: "Concept artwork: sweeping polish-stroke swatches in muted blush, dusty rose, plum and champagne, with a small espresso nail and a chrome swatch",
};

export const artistryImage03: ContentImage = {
  kind: "content",
  src: "/images/lookbook/concept-artistry-03.svg",
  width: 1200,
  height: 1600,
  alt: "Concept artwork: a tall coffin nail with sculpted cream flowers and chrome pearl accents on deep espresso",
};

/* ── Client Canvas ──────────────────────────────────────────────────────────── */

export const canvasImage01: ContentImage = {
  kind: "content",
  src: "/images/clients/concept-canvas-01.svg",
  width: 1000,
  height: 1250,
  alt: "Concept artwork: a line sketch of an almond nail above five colour swatches on a tilted cream card",
};

export const canvasImage02: ContentImage = {
  kind: "content",
  src: "/images/clients/concept-canvas-02.svg",
  width: 1000,
  height: 1250,
  alt: "Concept artwork: three stiletto nails with soft aura gradients in plum, dusty rose and champagne on muted blush",
};

export const canvasImage03: ContentImage = {
  kind: "content",
  src: "/images/clients/concept-canvas-03.svg",
  width: 1000,
  height: 1250,
  alt: "Concept artwork: four squoval nails in milky cream joined by flowing espresso line art on champagne",
};

/* ── Instagram-Inspired Showcase ────────────────────────────────────────────── */

export const feedImage01: ContentImage = {
  kind: "content",
  src: "/images/lookbook/concept-feed-01.svg",
  width: 1000,
  height: 1000,
  alt: "Concept artwork: two almond nails with ivory French tips on dusty rose",
};

export const feedImage02: ContentImage = {
  kind: "content",
  src: "/images/lookbook/concept-feed-02.svg",
  width: 1000,
  height: 1000,
  alt: "Concept artwork: a mirror-chrome coffin nail inside fine chrome rings on deep espresso",
};

export const feedImage03: ContentImage = {
  kind: "content",
  src: "/images/lookbook/concept-feed-03.svg",
  width: 1000,
  height: 1000,
  alt: "Concept artwork: a muted blush almond nail with a single plum dot over a grid of small plum dots",
};

export const feedImage04: ContentImage = {
  kind: "content",
  src: "/images/lookbook/concept-feed-04.svg",
  width: 1000,
  height: 1000,
  alt: "Concept artwork: a champagne almond nail with a curved row of pearls inside an ivory arch on muted blush",
};
