import { fireEvent, render, screen, within } from "@testing-library/react";
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AboutPage from "@/app/(public)/about/page";
import ContactPage from "@/app/(public)/contact/page";
import LookbookPage from "@/app/(public)/lookbook/page";
import LoveNotesPage from "@/app/(public)/love-notes/page";
import ServicesPage from "@/app/(public)/services/page";
import { getLookbookItems } from "@/lib/content/lookbook";

/*
 * Image loading across the five Spec 03 pages (task 19.3; Requirements 4.9,
 * 4.11, 9.4, 9.10 to 9.13 and 13.11; design: Image Loading Decision Table).
 *
 * The pages are rendered without the public shell (the shell has no images),
 * with the real Content_Sources, using the real next/image. `preload` is
 * observed through its effect: next/image adds an image
 * `<link rel="preload" as="image">` to the document head. React keeps those
 * links between renders, so they are removed before and after every test.
 *
 * The `priority` prop itself is banned at source level by
 * tests/public-pages-tokens.test.ts (task 19.2). Here only its rendered
 * effects are checked: no `fetchpriority` attribute, and no image preload
 * except the About artist photograph.
 *
 * This is jsdom: it shows the attributes and head links React produces, not
 * real network priority or loading behaviour in a browser.
 */

/*
 * The artist profile source is replaced by a getter so one test can supply a
 * photograph. By default it returns the real record (no photograph today).
 */
const sources = vi.hoisted(() => ({ artistProfile: null as unknown }));
vi.mock("@/lib/content/sources/artist-profile", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/content/sources/artist-profile")>();
  return {
    get ARTIST_PROFILE_RECORD() {
      return sources.artistProfile ?? actual.ARTIST_PROFILE_RECORD;
    },
  };
});

/**
 * A synthetic, test-only artist photograph. It exists only in this file: it is
 * not a registered image, not a business fact and not shipped content. The SVG
 * extension keeps the rendered `src` and the preload `href` equal to the path,
 * because Next.js serves SVG sources unoptimised.
 */
const TEST_ONLY_ARTIST_PHOTO = {
  kind: "content",
  src: "/test-only/artist-photo-fixture.svg",
  width: 800,
  height: 1000,
  alt: "Test-only fixture: portrait used to check image loading",
} as const;

const IMAGE_PRELOAD = 'link[rel="preload"][as="image"]';
const FILTER_GROUP_NAME = "Filter the lookbook by category";

function imagePreloads(): HTMLLinkElement[] {
  return Array.from(document.head.querySelectorAll<HTMLLinkElement>(IMAGE_PRELOAD));
}

function removeImagePreloads() {
  for (const link of imagePreloads()) link.remove();
}

beforeEach(() => {
  sources.artistProfile = null;
  removeImagePreloads();
});

afterEach(() => {
  sources.artistProfile = null;
  removeImagePreloads();
});

/** Awaits every async Server Component in the tree; synchronous components are left for React (task 19.1). */
async function resolveServerTree(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolveServerTree));
  if (!isValidElement(node)) return node;
  const element = node as ReactElement<{ children?: ReactNode }>;
  const { type, props } = element;
  if (typeof type === "function" && type.constructor.name === "AsyncFunction") {
    return resolveServerTree(await (type as (p: unknown) => Promise<ReactNode>)(props));
  }
  if (props.children === undefined) return element;
  const children = await resolveServerTree(props.children);
  return Array.isArray(children) ? cloneElement(element, undefined, ...children) : cloneElement(element, undefined, children);
}

async function renderPage(component: () => ReactNode | Promise<ReactNode>) {
  return render(<>{await resolveServerTree(await component())}</>);
}

function images(container: HTMLElement): HTMLImageElement[] {
  return Array.from(container.querySelectorAll("img"));
}

function expectNoFetchPriority(container: HTMLElement) {
  for (const image of images(container)) {
    expect(image.hasAttribute("fetchpriority"), `fetchpriority on ${image.getAttribute("src")}`).toBe(false);
  }
}

/* ---------------------------------------------------------------------- */
/* /about                                                                 */
/* ---------------------------------------------------------------------- */

describe("/about", () => {
  it("without a photograph (the real profile): no image and no image preload", async () => {
    const { container } = await renderPage(AboutPage);
    expect(images(container)).toHaveLength(0);
    expect(imagePreloads()).toHaveLength(0);
  });

  it("with the test-only photograph: exactly one image, never lazy, and exactly one matching image preload", async () => {
    sources.artistProfile = { photo: TEST_ONLY_ARTIST_PHOTO };
    const { container } = await renderPage(AboutPage);

    const rendered = images(container);
    expect(rendered).toHaveLength(1);
    const [photo] = rendered;
    expect(photo.getAttribute("src")).toBe(TEST_ONLY_ARTIST_PHOTO.src);
    expect(photo.getAttribute("alt")).toBe(TEST_ONLY_ARTIST_PHOTO.alt);
    expect(photo.getAttribute("loading"), "never lazily loaded").not.toBe("lazy");

    const preloads = imagePreloads();
    expect(preloads).toHaveLength(1);
    expect(preloads[0].getAttribute("href")).toBe(TEST_ONLY_ARTIST_PHOTO.src);

    expectNoFetchPriority(container);
  });
});

/* ---------------------------------------------------------------------- */
/* /services                                                              */
/* ---------------------------------------------------------------------- */

describe("/services", () => {
  it("loads exactly the first service card image eagerly and every other image lazily, with no preload", async () => {
    const { container } = await renderPage(ServicesPage);
    const rendered = images(container);
    expect(rendered.length, "more than one service image").toBeGreaterThan(1);

    // Page order is card order: the first image belongs to the first rendered card.
    const [first, ...rest] = rendered;
    expect(first.getAttribute("loading")).toBe("eager");
    for (const image of rest) expect(image.getAttribute("loading"), image.getAttribute("src") ?? "").toBe("lazy");
    expect(rendered.filter((image) => image.getAttribute("loading") === "eager")).toHaveLength(1);

    expect(imagePreloads()).toHaveLength(0);
    expectNoFetchPriority(container);
  });
});

/* ---------------------------------------------------------------------- */
/* /lookbook                                                              */
/* ---------------------------------------------------------------------- */

describe("/lookbook", () => {
  it("keeps exactly the first published item eager through Chrome, French and All filtering, with the Lightbox closed", async () => {
    const items = await getLookbookItems();
    const firstPublishedId = items[0].id;
    const firstCategory = items[0].category;
    expect(items.length).toBeGreaterThan(1);
    // The Chrome filter must hide the first item for the filtered check to mean anything.
    expect(firstCategory).not.toBe("chrome");
    expect(items.some((item) => item.category === "chrome")).toBe(true);

    const { container } = await renderPage(LookbookPage);
    const group = screen.getByRole("group", { name: FILTER_GROUP_NAME });

    /** Each rendered thumbnail's item id and loading value, in page order. */
    const thumbnails = () =>
      Array.from(container.querySelectorAll<HTMLLIElement>("li[data-item-id]")).map((li) => ({
        id: li.getAttribute("data-item-id"),
        loading: li.querySelector("img")?.getAttribute("loading") ?? null,
      }));

    const expectLoadingByIdentity = (expectedIds: readonly string[]) => {
      const shown = thumbnails();
      expect(shown.map((thumbnail) => thumbnail.id)).toEqual(expectedIds);
      for (const thumbnail of shown) {
        expect(thumbnail.loading, `item ${thumbnail.id}`).toBe(thumbnail.id === firstPublishedId ? "eager" : "lazy");
      }
      expect(screen.queryByRole("dialog"), "Lightbox stays closed").toBeNull();
      expect(document.querySelector("[data-lightbox-root]")).toBeNull();
    };

    // Initial "All" view: every published item, exactly the first one eager.
    expectLoadingByIdentity(items.map((item) => item.id));
    expect(thumbnails().filter((thumbnail) => thumbnail.loading === "eager").map((t) => t.id)).toEqual([firstPublishedId]);

    // Chrome: the first item is filtered out, so no shown thumbnail is eager.
    fireEvent.click(within(group).getByRole("button", { name: "Chrome" }));
    expectLoadingByIdentity(items.filter((item) => item.category === "chrome").map((item) => item.id));
    expect(thumbnails().some((thumbnail) => thumbnail.loading === "eager")).toBe(false);

    // French: the first item is shown again, and is the eager one.
    fireEvent.click(within(group).getByRole("button", { name: "French" }));
    expectLoadingByIdentity(items.filter((item) => item.category === "french").map((item) => item.id));
    expect(thumbnails().filter((thumbnail) => thumbnail.loading === "eager").map((t) => t.id)).toEqual([firstPublishedId]);

    // All: back to every published item, exactly the first one eager.
    fireEvent.click(within(group).getByRole("button", { name: "All" }));
    expectLoadingByIdentity(items.map((item) => item.id));

    expect(imagePreloads()).toHaveLength(0);
    expectNoFetchPriority(container);
  });
});

/* ---------------------------------------------------------------------- */
/* /love-notes and /contact                                               */
/* ---------------------------------------------------------------------- */

/*
 * These checks are intentionally simple. The current Love Notes content has no
 * client photograph (all testimonials are demonstration records), and Contact
 * has no images, so the expected result is no image preload and no fetchpriority.
 */
describe.each([
  { path: "/love-notes", component: LoveNotesPage },
  { path: "/contact", component: ContactPage },
])("$path", ({ component }) => {
  it("adds no image preload and no fetchpriority", async () => {
    const { container } = await renderPage(component);
    expect(imagePreloads()).toHaveLength(0);
    expectNoFetchPriority(container);
  });
});
