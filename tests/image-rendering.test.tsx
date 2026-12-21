import { cleanup, render } from "@testing-library/react";
import fc, { type Arbitrary } from "fast-check";
import type { ReactElement, ReactNode } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AboutPageContent } from "@/components/about/about-page-content";
import { Lightbox } from "@/components/lookbook/lightbox";
import { LookbookThumbnail } from "@/components/lookbook/lookbook-thumbnail";
import { TestimonialQuote } from "@/components/love-notes/testimonial-quote";
import { AspectFrame } from "@/components/public-pages/aspect-frame";
import { ServiceCard } from "@/components/services/service-card";
import { ArtistProfileSchema } from "@/lib/validation/artist-profile";
import { LookbookItemSchema } from "@/lib/validation/lookbook-item";
import { ServiceSchema } from "@/lib/validation/service";
import { TestimonialSchema } from "@/lib/validation/testimonial";
import type { ArtistProfile, LookbookItem, Service, Testimonial } from "@/types/content";

/*
 * Content-image rendering properties (Feature Spec 03; design: Correctness
 * Properties). Task 19.4 adds Property 9. Tasks 19.5 and 19.6 add Properties
 * 28 and 30 to this file.
 *
 * Every content image reaches `next/image` through one of five rendering
 * paths: ServiceCard (Service.image), LookbookThumbnail and the Lightbox
 * (LookbookItem.image), TestimonialQuote (Testimonial.clientPhoto) and
 * AboutPageContent (ArtistProfile.photo).
 *
 * `sizes` is checked at two levels, as the design specifies:
 * - prop level: a narrowly scoped stub of `next/image` (the
 *   tests/public-pages-primitives.test.tsx pattern) records the props every
 *   rendering path passes, for SVG and raster sources alike;
 * - rendered level: the real `next/image` renders the <img>. Raster sources
 *   carry `sizes` and a non-empty `srcset`; `.svg` sources are served
 *   unoptimised by Next.js 16, so `sizes` and `srcset` are absent there
 *   (node_modules/next/dist/shared/lib/get-img-props.js).
 *
 * All image paths are test-only (`/test-only/...`): no registered image,
 * source record or fixture is used or changed.
 */

/* ---------------------------------------------------------------------- */
/* Artist profile source (the Task 19.3 pattern)                          */
/* ---------------------------------------------------------------------- */

const sources = vi.hoisted(() => ({ artistProfile: null as unknown }));
vi.mock("@/lib/content/sources/artist-profile", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/content/sources/artist-profile")>();
  return {
    get ARTIST_PROFILE_RECORD() {
      return sources.artistProfile ?? actual.ARTIST_PROFILE_RECORD;
    },
  };
});

/** Removes image preload hints from <head> (the About photo adds one; React keeps them). */
function removeImagePreloads() {
  for (const link of Array.from(document.head.querySelectorAll('link[rel="preload"][as="image"]'))) link.remove();
}

afterEach(() => {
  sources.artistProfile = null;
  removeImagePreloads();
});

/* ---------------------------------------------------------------------- */
/* Expected sizes (approved values, written independently of the code)    */
/* ---------------------------------------------------------------------- */

type RenderPath = "service" | "lookbook-thumbnail" | "lightbox" | "testimonial" | "about";
const RENDER_PATHS: readonly RenderPath[] = ["service", "lookbook-thumbnail", "lightbox", "testimonial", "about"];

const EXPECTED_SIZES: Record<RenderPath, string> = {
  service: "(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw",
  "lookbook-thumbnail": "(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw",
  lightbox: "(min-width: 768px) 48rem, 100vw",
  testimonial: "(min-width: 768px) 43rem, calc(100vw - 3rem)",
  about: "(min-width: 768px) 43rem, calc(100vw - 3rem)",
};

/* ---------------------------------------------------------------------- */
/* Generators: schema-valid records by construction                       */
/* ---------------------------------------------------------------------- */

type TestImage = Readonly<{ kind: "content"; src: string; width: number; height: number; alt: string }>;

const EXTENSIONS = ["svg", "jpg", "png", "webp"] as const;
type Extension = (typeof EXTENSIONS)[number];

const nameArb = fc.string({ unit: fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz0123456789-".split("")), minLength: 1, maxLength: 12 });
/** Non-blank alt text: words of letters joined by single spaces, so it is already trimmed. */
const altArb = fc
  .array(fc.string({ unit: fc.constantFrom(..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJ".split("")), minLength: 1, maxLength: 8 }), {
    minLength: 1,
    maxLength: 6,
  })
  .map((words) => words.join(" "));

function imageArb(extension: Arbitrary<Extension>): Arbitrary<TestImage> {
  return fc
    .record({
      name: nameArb,
      extension,
      width: fc.integer({ min: 1, max: 4000 }),
      height: fc.integer({ min: 1, max: 4000 }),
      alt: altArb,
    })
    .map(({ name, extension: ext, width, height, alt }) => ({
      kind: "content" as const,
      src: `/test-only/${name}.${ext}`,
      width,
      height,
      alt,
    }));
}

function isSvg(image: TestImage): boolean {
  return image.src.endsWith(".svg");
}

/* Each record wraps the generated image in otherwise fixed, valid test-only fields. */

function serviceFor(image: TestImage): Service {
  return {
    id: "test-only-service",
    title: "Test-only service",
    description: "Test-only service description.",
    image,
    category: "nail-extensions",
    bookingHref: "/book",
    authenticity: "demonstration",
    published: true,
  };
}

function lookbookItemFor(image: TestImage): LookbookItem {
  return {
    id: "test-only-look",
    image,
    alt: image.alt,
    category: "french",
    authenticity: "demonstration",
    published: true,
  };
}

/** A genuine record: only genuine testimonials may carry a client photograph, with text and photograph coverage. */
function testimonialFor(image: TestImage): Testimonial {
  return {
    id: "test-only-testimonial",
    quote: "Test-only quote.",
    attribution: "Test-only Client",
    clientPhoto: image,
    featured: true,
    published: true,
    authenticity: "genuine",
    permission: { permissionRecordId: "test-only-permission", coversText: true, coversPhotograph: true },
  };
}

function artistProfileFor(image: TestImage): ArtistProfile {
  return { photo: image };
}

/** The real Content_Schema must accept every generated record (no case is discarded). */
function expectSchemaValid(path: RenderPath, image: TestImage) {
  const result =
    path === "service"
      ? ServiceSchema.safeParse(serviceFor(image))
      : path === "lookbook-thumbnail" || path === "lightbox"
        ? LookbookItemSchema.safeParse(lookbookItemFor(image))
        : path === "testimonial"
          ? TestimonialSchema.safeParse(testimonialFor(image))
          : ArtistProfileSchema.safeParse(artistProfileFor(image));
  expect(result.success, `${path} record is schema-valid`).toBe(true);
}

/* ---------------------------------------------------------------------- */
/* Rendering one path (with either the stubbed or the real modules)        */
/* ---------------------------------------------------------------------- */

type Components = Readonly<{
  ServiceCard: typeof ServiceCard;
  LookbookThumbnail: typeof LookbookThumbnail;
  Lightbox: typeof Lightbox;
  TestimonialQuote: typeof TestimonialQuote;
  AboutPageContent: typeof AboutPageContent;
}>;

const REAL: Components = { ServiceCard, LookbookThumbnail, Lightbox, TestimonialQuote, AboutPageContent };

async function elementFor(path: RenderPath, image: TestImage, components: Components): Promise<ReactElement> {
  switch (path) {
    case "service":
      return <components.ServiceCard service={serviceFor(image)} eager={false} />;
    case "lookbook-thumbnail":
      return (
        <ul>
          <components.LookbookThumbnail
            item={lookbookItemFor(image)}
            position={1}
            firstItemId="another-item"
            hydrated={false}
            onOpen={() => {}}
            registerTrigger={() => {}}
          />
        </ul>
      );
    case "lightbox":
      // The Lightbox's own Enlarged_Image path, for a one-item list opened at that item.
      return (
        <components.Lightbox items={[lookbookItemFor(image)]} initialIndex={0} onClose={() => {}} getOpenerElement={() => null} />
      );
    case "testimonial":
      return <components.TestimonialQuote testimonial={testimonialFor(image)} />;
    case "about": {
      sources.artistProfile = artistProfileFor(image);
      return (await components.AboutPageContent()) as ReactElement;
    }
  }
}

/* ---------------------------------------------------------------------- */
/* Prop level: a narrowly scoped next/image stub                          */
/* ---------------------------------------------------------------------- */

type ImageCall = Record<string, unknown>;
const imageCalls: ImageCall[] = [];
let STUBBED: Components | null = null;

/**
 * Loads the five components in a fresh module graph in which `next/image` is
 * a recorder. Called once; `unloadStubbedComponents` removes the stub so the
 * rest of this file (and Tasks 19.5 and 19.6) use the real `next/image`.
 */
async function loadStubbedComponents(): Promise<Components> {
  vi.resetModules();
  vi.doMock("next/image", () => ({
    default: (props: ImageCall): ReactNode => {
      imageCalls.push(props);
      return null;
    },
  }));
  return {
    ServiceCard: (await import("@/components/services/service-card")).ServiceCard,
    LookbookThumbnail: (await import("@/components/lookbook/lookbook-thumbnail")).LookbookThumbnail,
    Lightbox: (await import("@/components/lookbook/lightbox")).Lightbox,
    TestimonialQuote: (await import("@/components/love-notes/testimonial-quote")).TestimonialQuote,
    AboutPageContent: (await import("@/components/about/about-page-content")).AboutPageContent,
  };
}

function unloadStubbedComponents() {
  vi.doUnmock("next/image");
  vi.resetModules();
}

async function checkPropLevel(path: RenderPath, image: TestImage) {
  if (!STUBBED) throw new Error("stubbed components are not loaded");
  imageCalls.length = 0;
  render(await elementFor(path, image, STUBBED));
  try {
    expect(imageCalls, `${path}: one next/image call`).toHaveLength(1);
    const [props] = imageCalls;
    expect(props.src, `${path}: src`).toBe(image.src);
    expect(props.width, `${path}: width`).toBe(image.width);
    expect(props.height, `${path}: height`).toBe(image.height);
    expect(typeof props.alt === "string" && props.alt.trim().length > 0, `${path}: non-empty alt`).toBe(true);
    expect(props.sizes, `${path}: sizes prop`).toBe(EXPECTED_SIZES[path]);
  } finally {
    cleanup();
    sources.artistProfile = null;
    removeImagePreloads();
  }
}

/* ---------------------------------------------------------------------- */
/* Rendered level: the real next/image                                    */
/* ---------------------------------------------------------------------- */

async function checkRenderedLevel(path: RenderPath, image: TestImage) {
  render(await elementFor(path, image, REAL));
  try {
    // The Lightbox renders through a portal into document.body.
    const images = Array.from(document.body.querySelectorAll("img"));
    expect(images, `${path}: one rendered <img>`).toHaveLength(1);
    const [img] = images;

    expect(img.getAttribute("width"), `${path}: width`).toBe(String(image.width));
    expect(img.getAttribute("height"), `${path}: height`).toBe(String(image.height));
    expect((img.getAttribute("alt") ?? "").trim().length, `${path}: non-empty alt`).toBeGreaterThan(0);
    expect(img.getAttribute("data-nimg"), `${path}: rendered by next/image`).not.toBeNull();

    if (isSvg(image)) {
      // Next.js 16 serves SVGs unoptimised: the src is the path, with no sizes or srcset.
      expect(img.getAttribute("src"), `${path}: svg src`).toBe(image.src);
      expect(img.getAttribute("sizes"), `${path}: svg sizes absent`).toBeNull();
      expect(img.getAttribute("srcset"), `${path}: svg srcset absent`).toBeNull();
    } else {
      // Raster: optimised through the image endpoint, with the expected sizes and a non-empty srcset.
      const src = img.getAttribute("src") ?? "";
      expect(src.startsWith("/_next/image?"), `${path}: optimised src ${src}`).toBe(true);
      expect(src, `${path}: src names the image`).toContain(`url=${encodeURIComponent(image.src)}`);
      expect(img.getAttribute("sizes"), `${path}: raster sizes`).toBe(EXPECTED_SIZES[path]);
      expect((img.getAttribute("srcset") ?? "").trim().length, `${path}: raster srcset non-empty`).toBeGreaterThan(0);
    }
  } finally {
    cleanup();
    sources.artistProfile = null;
    removeImagePreloads();
  }
}

/** Property 9 for one rendering path and one image: schema-valid record, both levels. */
async function checkImageRendering(path: RenderPath, image: TestImage) {
  expectSchemaValid(path, image);
  await checkPropLevel(path, image);
  await checkRenderedLevel(path, image);
}

/* ---------------------------------------------------------------------- */
/* Property 9                                                             */
/* ---------------------------------------------------------------------- */

describe("Content image rendering", () => {
  beforeAll(async () => {
    STUBBED = await loadStubbedComponents();
  });

  afterAll(() => {
    unloadStubbedComponents();
    STUBBED = null;
  });

  // Feature: nail-up-public-pages, Property 9: Content image rendering is complete for every valid image
  it("Property 9: every rendering path passes the required props to next/image and renders a complete <img>, SVG and raster", async () => {
    const caseArb = fc.record({
      path: fc.constantFrom(...RENDER_PATHS),
      image: imageArb(fc.constantFrom(...EXTENSIONS)),
    });
    await fc.assert(
      fc.asyncProperty(caseArb, ({ path, image }) => checkImageRendering(path, image)),
      { numRuns: 100 },
    );
  });

  /* Deterministic coverage: every rendering path with an SVG and a raster source. */
  const FIXED_CASES = RENDER_PATHS.flatMap((path) =>
    (["svg", "jpg"] as const).map((extension) => ({
      path,
      extension,
      image: {
        kind: "content" as const,
        src: `/test-only/fixed-${path}.${extension}`,
        width: 800,
        height: 1000,
        alt: `Test-only ${path} image`,
      },
    })),
  );

  it("covers all 5 rendering paths with an SVG and a raster source", () => {
    expect(FIXED_CASES).toHaveLength(10);
  });

  it.each(FIXED_CASES.map((c) => [c.path, c.extension, c.image] as const))("%s, %s source", async (path, _extension, image) => {
    await checkImageRendering(path, image);
  });
});

/* ====================================================================== */
/* Property 28: concept-artwork alt prefix and caption                    */
/* ====================================================================== */

/*
 * The content model has no concept flag: an image is concept artwork when its
 * alt text begins exactly with "Concept artwork:" (the rule ServiceCard,
 * LookbookThumbnail, the Lightbox and AboutPageContent all apply). Real Service
 * and Lookbook records carry that prefix (tests/public-pages-assets.test.ts).
 *
 * Testimonial.clientPhoto is excluded: the schema allows a client photograph
 * only on a genuine, permission-covered testimonial, so it is real client
 * photography by design, never concept artwork.
 *
 * These cases use the real, statically imported components (not the stubbed
 * next/image graph of Property 9). The checks are DOM order and visibility
 * attributes in jsdom, not real visual adjacency or assistive-technology output.
 */

type ConceptPath = Exclude<RenderPath, "testimonial">;
const CONCEPT_PATHS: readonly ConceptPath[] = ["service", "lookbook-thumbnail", "lightbox", "about"];

/** The literal alt prefix and visible caption (Requirement 9.5), written independently of the code. */
const CONCEPT_ALT_PREFIX = "Concept artwork:";
const CONCEPT_CAPTION = "Concept artwork";

/** The prefix alone, the prefix then a space and words, or the prefix then words with no space. */
const conceptAltArb = fc
  .oneof(fc.constant(""), altArb.map((words) => ` ${words}`), altArb)
  .map((suffix) => `${CONCEPT_ALT_PREFIX}${suffix}`);

const conceptImageArb: Arbitrary<TestImage> = fc
  .record({
    name: nameArb,
    extension: fc.constantFrom(...EXTENSIONS),
    width: fc.integer({ min: 1, max: 4000 }),
    height: fc.integer({ min: 1, max: 4000 }),
    alt: conceptAltArb,
  })
  .map(({ name, extension, width, height, alt }) => ({
    kind: "content" as const,
    src: `/test-only/${name}.${extension}`,
    width,
    height,
    alt,
  }));

/** Renders the real component for one path and checks the alt prefix and the adjacent visible caption. */
async function checkConceptArtwork(path: ConceptPath, image: TestImage) {
  expectSchemaValid(path, image);
  render(await elementFor(path, image, REAL));
  try {
    // The Lightbox renders through a portal into document.body.
    const images = Array.from(document.body.querySelectorAll("img"));
    expect(images, `${path}: one rendered <img>`).toHaveLength(1);
    const [img] = images;

    const alt = img.getAttribute("alt") ?? "";
    expect(alt, `${path}: alt`).toBe(image.alt);
    expect(alt.startsWith(CONCEPT_ALT_PREFIX), `${path}: alt begins with the prefix`).toBe(true);

    // The caption is the image's adjacent element, with the exact visible text.
    const caption = img.nextElementSibling;
    expect(caption?.tagName, `${path}: adjacent caption element`).toBe("P");
    expect(caption?.textContent, `${path}: caption text`).toBe(CONCEPT_CAPTION);

    // Visible in the DOM: neither the caption nor any ancestor is hidden.
    for (let element: Element | null = caption; element && element !== document.body; element = element.parentElement) {
      expect(element.hasAttribute("hidden"), `${path}: ${element.tagName} has hidden`).toBe(false);
      expect(element.getAttribute("aria-hidden"), `${path}: ${element.tagName} has aria-hidden`).not.toBe("true");
    }

    // Exactly one concept-artwork caption.
    const captions = Array.from(document.body.querySelectorAll("p")).filter((p) => p.textContent === CONCEPT_CAPTION);
    expect(captions, `${path}: one caption`).toHaveLength(1);
  } finally {
    cleanup();
    sources.artistProfile = null;
    removeImagePreloads();
  }
}

describe("Concept-artwork alt prefix and caption", () => {
  // Feature: nail-up-public-pages, Property 28: Concept-artwork alt prefix and caption
  it("Property 28: every flagged concept image keeps its Concept artwork: alt and shows the adjacent visible caption", async () => {
    const caseArb = fc.record({ path: fc.constantFrom(...CONCEPT_PATHS), image: conceptImageArb });
    await fc.assert(
      fc.asyncProperty(caseArb, ({ path, image }) => checkConceptArtwork(path, image)),
      { numRuns: 100 },
    );
  });

  /* Deterministic coverage: each path with the bare prefix (SVG) and with descriptive text (raster). */
  const CONCEPT_FIXED_CASES = CONCEPT_PATHS.flatMap((path) => [
    {
      path,
      label: "bare prefix, svg",
      image: { kind: "content" as const, src: `/test-only/concept-${path}.svg`, width: 800, height: 1000, alt: "Concept artwork:" },
    },
    {
      path,
      label: "descriptive text, jpg",
      image: {
        kind: "content" as const,
        src: `/test-only/concept-${path}.jpg`,
        width: 800,
        height: 1000,
        alt: "Concept artwork: descriptive test content",
      },
    },
  ]);

  it("covers all 4 concept rendering paths with two alt forms", () => {
    expect(CONCEPT_FIXED_CASES).toHaveLength(8);
  });

  it.each(CONCEPT_FIXED_CASES.map((c) => [c.path, c.label, c.image] as const))("%s, %s", async (path, _label, image) => {
    await checkConceptArtwork(path, image);
  });
});

/* ====================================================================== */
/* Property 30: alt text follows the ContentImage/DecorativeImage kind    */
/* ====================================================================== */

/*
 * AspectFrame is the one place the kind discriminant is applied: a content
 * image renders its own alt text, a decorative image renders alt="". Spec 03
 * records accept only content images (their schemas reject decorative ones,
 * as the schema tests show), so the decorative case is rendered through
 * AspectFrame directly, and the content case through AspectFrame and the four
 * record renderers that pass the alt text through unchanged.
 *
 * TestimonialQuote is excluded: it deliberately prefixes the client
 * photograph's alt with the attribution, which Property 19
 * (tests/love-notes-page.test.tsx) covers.
 *
 * These cases use the real, statically imported components, as Property 28 does.
 */

type DecorativeTestImage = Readonly<{ kind: "decorative"; src: string; width: number; height: number }>;
type KindTarget = "aspect-frame" | Exclude<RenderPath, "testimonial">;
type KindCase =
  | Readonly<{ target: KindTarget; image: TestImage }>
  | Readonly<{ target: "aspect-frame"; image: DecorativeTestImage }>;

const CONTENT_KIND_TARGETS: readonly KindTarget[] = ["aspect-frame", "service", "lookbook-thumbnail", "lightbox", "about"];

/** Non-whitespace characters: letters, digits, punctuation, quotes and accented letters. */
const ALT_CHARS = [..."abcXYZ019", ..."!?.,;:-_()[]/&@#%*+=", '"', "'", "<", ">", ..."éèàçüñøÅÉ"];

/**
 * Non-empty alt text with no leading or trailing whitespace, valid by
 * construction: a first and last non-whitespace character around any mix of
 * those characters and spaces. Keeping the edges non-blank means the alt is
 * the same before and after the schema's trim (AboutPageContent renders the
 * parsed profile).
 */
const broadAltArb: Arbitrary<string> = fc.oneof(
  fc.constantFrom(...ALT_CHARS),
  fc
    .tuple(
      fc.constantFrom(...ALT_CHARS),
      fc.string({ unit: fc.constantFrom(...ALT_CHARS, " "), maxLength: 30 }),
      fc.constantFrom(...ALT_CHARS),
    )
    .map(([first, middle, last]) => `${first}${middle}${last}`),
);

const sizedPathArb = fc.record({
  name: nameArb,
  extension: fc.constantFrom(...EXTENSIONS),
  width: fc.integer({ min: 1, max: 4000 }),
  height: fc.integer({ min: 1, max: 4000 }),
});

const contentKindImageArb: Arbitrary<TestImage> = fc
  .record({ path: sizedPathArb, alt: broadAltArb })
  .map(({ path, alt }) => ({
    kind: "content" as const,
    src: `/test-only/${path.name}.${path.extension}`,
    width: path.width,
    height: path.height,
    alt,
  }));

/** A decorative image has no alt field. */
const decorativeImageArb: Arbitrary<DecorativeTestImage> = sizedPathArb.map((path) => ({
  kind: "decorative" as const,
  src: `/test-only/${path.name}.${path.extension}`,
  width: path.width,
  height: path.height,
}));

const kindCaseArb: Arbitrary<KindCase> = fc.oneof(
  fc.record({ target: fc.constantFrom(...CONTENT_KIND_TARGETS), image: contentKindImageArb }),
  fc.record({ target: fc.constant("aspect-frame" as const), image: decorativeImageArb }),
);

/** The real ContentImageSchema (content and decorative branches), loaded without a new static import. */
async function contentImageSchema() {
  return (await import("@/lib/validation/shared")).ContentImageSchema;
}

/** Renders one case with the real components and checks the rendered alt against the generated kind. */
async function checkAltKind({ target, image }: KindCase) {
  // Every generated value must be accepted by the real schemas (no case is discarded).
  const schema = await contentImageSchema();
  expect(schema.safeParse(image).success, `${target}: ${image.kind} image is schema-valid`).toBe(true);
  if (target !== "aspect-frame") {
    if (image.kind !== "content") throw new Error("Record renderers only take content images.");
    expectSchemaValid(target, image);
  }

  const element =
    target === "aspect-frame" ? <AspectFrame image={image} sizes="100vw" /> : await elementFor(target, image as TestImage, REAL);
  render(element);
  try {
    // The Lightbox renders through a portal into document.body.
    const images = Array.from(document.body.querySelectorAll("img"));
    expect(images, `${target}: one rendered <img>`).toHaveLength(1);
    const [img] = images;
    if (image.kind === "content") {
      expect(img.getAttribute("alt"), `${target}: content alt`).toBe(image.alt);
    } else {
      // Present and exactly empty: a missing alt attribute (null) fails.
      expect(img.hasAttribute("alt"), `${target}: decorative alt attribute present`).toBe(true);
      expect(img.getAttribute("alt"), `${target}: decorative alt`).toBe("");
    }
  } finally {
    cleanup();
    sources.artistProfile = null;
    removeImagePreloads();
  }
}

describe("Alt text follows the image kind", () => {
  // Feature: nail-up-public-pages, Property 30: Content-image alt text follows the ContentImage/DecorativeImage kind discriminant
  it("Property 30: content images render their own alt text and decorative images render alt=\"\"", async () => {
    await fc.assert(
      fc.asyncProperty(kindCaseArb, (kindCase) => checkAltKind(kindCase)),
      { numRuns: 100 },
    );
  });

  /* Deterministic coverage: AspectFrame with both kinds and both source types, and each record renderer. */
  const fixedImage = (kind: "content" | "decorative", extension: "svg" | "jpg", name: string): TestImage | DecorativeTestImage =>
    kind === "content"
      ? { kind, src: `/test-only/${name}.${extension}`, width: 800, height: 1000, alt: `Test-only "${name}" image, café` }
      : { kind, src: `/test-only/${name}.${extension}`, width: 800, height: 1000 };

  const KIND_FIXED_CASES: KindCase[] = [
    { target: "aspect-frame", image: fixedImage("content", "svg", "frame-content") as TestImage },
    { target: "aspect-frame", image: fixedImage("content", "jpg", "frame-content") as TestImage },
    { target: "aspect-frame", image: fixedImage("decorative", "svg", "frame-decorative") as DecorativeTestImage },
    { target: "aspect-frame", image: fixedImage("decorative", "jpg", "frame-decorative") as DecorativeTestImage },
    { target: "service", image: fixedImage("content", "jpg", "kind-service") as TestImage },
    { target: "lookbook-thumbnail", image: fixedImage("content", "jpg", "kind-lookbook") as TestImage },
    { target: "lightbox", image: fixedImage("content", "jpg", "kind-lightbox") as TestImage },
    { target: "about", image: fixedImage("content", "jpg", "kind-about") as TestImage },
  ];

  it("covers AspectFrame with both kinds and source types, and each record renderer", () => {
    expect(KIND_FIXED_CASES).toHaveLength(8);
  });

  it.each(KIND_FIXED_CASES.map((c) => [c.target, c.image.kind, c.image.src.split(".").pop(), c] as const))(
    "%s, %s, %s source",
    async (_target, _kind, _extension, kindCase) => {
      await checkAltKind(kindCase);
    },
  );
});
