import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import type React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AspectFrame } from "@/components/public-pages/aspect-frame";
import { AwaitingConfirmation } from "@/components/public-pages/awaiting-confirmation";
import { DemonstrationLabel } from "@/components/public-pages/demonstration-label";
import { PageHeader } from "@/components/public-pages/page-header";
import { useHydrated } from "@/components/public-pages/use-hydrated";
import { AWAITING_CONFIRMATION_TEXT } from "@/lib/formatting/awaiting-confirmation";
import type { ContentImage, DecorativeImage } from "@/types/homepage";

/*
 * Example tests for the Feature Spec 03 shared primitives (task 5.3;
 * Requirements 1.1, 1.3, 1.6, 3.6, 7.3, 9.5, 10.5 and 10.8). jsdom does not
 * load the Tailwind stylesheet, so layout is checked through attributes and
 * classes, not computed sizes.
 */

const root = process.cwd(); // Vitest runs from the project root.

/*
 * A raster path, so next/image treats the image as optimised and emits
 * `sizes`. For `.svg` sources Next.js 16 sets `unoptimized` automatically and
 * omits `sizes` and `srcSet` (node_modules/next/dist/shared/lib/get-img-props.js),
 * so an SVG fixture could not show that the prop is passed through.
 */
const contentImage: ContentImage = {
  kind: "content",
  src: "/images/test/concept-example.jpg",
  width: 800,
  height: 1000,
  alt: "Concept artwork: example nail set",
};

/** Source text with block and line comments removed, so scans only see code. */
function codeOf(file: string): string {
  return readFileSync(resolve(root, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const decorativeImage: DecorativeImage = {
  kind: "decorative",
  src: "/images/test/ornament.svg",
  width: 400,
  height: 200,
};

describe("PageHeader", () => {
  it("renders exactly one h1 with the heading, plus the eyebrow and intro", () => {
    render(<PageHeader eyebrow="Services" heading="The service menu" intro={<p>Intro text.</p>} />);
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toBe("The service menu");
    expect(screen.getByText("Services").className).toContain("editorial-label");
    expect(screen.getByText("Intro text.")).toBeTruthy();
  });

  it("renders no intro wrapper when no intro is given", () => {
    const { container } = render(<PageHeader eyebrow="About" heading="About Nail Up" />);
    expect(container.querySelectorAll("p")).toHaveLength(1); // the eyebrow only
  });

  it("adds no main landmark of its own", () => {
    const { container } = render(<PageHeader eyebrow="About" heading="About Nail Up" />);
    expect(container.querySelector("main")).toBeNull();
  });
});

describe("AwaitingConfirmation", () => {
  it("renders the exact shared wording", () => {
    render(<AwaitingConfirmation />);
    const element = screen.getByText("Awaiting business confirmation");
    expect(element.textContent).toBe(AWAITING_CONFIRMATION_TEXT);
    expect(element.tagName).toBe("P");
  });

  it("can render inline as a span", () => {
    render(<AwaitingConfirmation as="span" />);
    expect(screen.getByText("Awaiting business confirmation").tagName).toBe("SPAN");
  });

  it("reuses the shared constant instead of defining its own copy of the text", () => {
    const source = codeOf("components/public-pages/awaiting-confirmation.tsx");
    expect(source).toContain("AWAITING_CONFIRMATION_TEXT");
    expect(source).not.toContain('"Awaiting business confirmation"');
  });
});

describe("DemonstrationLabel", () => {
  it("renders the visible text Demonstration with the editorial label style", () => {
    render(<DemonstrationLabel />);
    const label = screen.getByText("Demonstration");
    expect(label.className).toContain("editorial-label");
  });
});

describe("AspectFrame", () => {
  it("passes the intrinsic width and height and scales with w-full h-auto", () => {
    render(<AspectFrame image={contentImage} sizes="100vw" />);
    const img = screen.getByRole("img");
    expect(img.getAttribute("width")).toBe("800");
    expect(img.getAttribute("height")).toBe("1000");
    expect(img.getAttribute("sizes")).toBe("100vw");
    expect(img.className).toContain("w-full");
    expect(img.className).toContain("h-auto");
  });

  it("uses no inline aspect-ratio style and no arbitrary aspect class", () => {
    const { container } = render(<AspectFrame image={contentImage} sizes="100vw" />);
    const img = screen.getByRole("img");
    expect(img.getAttribute("style") ?? "").not.toMatch(/aspect-ratio/i);
    expect(container.innerHTML).not.toMatch(/aspect-\[/);
  });

  it("uses the alt text of a content image and an empty alt for a decorative image", () => {
    const { rerender, container } = render(<AspectFrame image={contentImage} sizes="100vw" />);
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("Concept artwork: example nail set");
    rerender(<AspectFrame image={decorativeImage} sizes="100vw" />);
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("");
  });

  it("renders the caption Concept artwork only when concept is true", () => {
    const { rerender } = render(<AspectFrame image={contentImage} sizes="100vw" concept />);
    expect(screen.getByText("Concept artwork")).toBeTruthy();

    rerender(<AspectFrame image={contentImage} sizes="100vw" concept={false} />);
    expect(screen.queryByText("Concept artwork")).toBeNull();

    rerender(<AspectFrame image={contentImage} sizes="100vw" />);
    expect(screen.queryByText("Concept artwork")).toBeNull();
  });

  it("for an SVG source, Next.js omits the rendered sizes and srcSet attributes but keeps width and height", () => {
    render(<AspectFrame image={{ ...contentImage, src: "/images/test/concept-example.svg" }} sizes="100vw" />);
    const img = screen.getByRole("img");
    expect(img.getAttribute("width")).toBe("800");
    expect(img.getAttribute("height")).toBe("1000");
    expect(img.getAttribute("sizes")).toBeNull();
    expect(img.getAttribute("srcset")).toBeNull();
  });

  it("loads lazily by default and eagerly when asked", () => {
    const { rerender } = render(<AspectFrame image={contentImage} sizes="100vw" />);
    expect(screen.getByRole("img").getAttribute("loading")).toBe("lazy");
    rerender(<AspectFrame image={contentImage} sizes="100vw" loading="eager" />);
    expect(screen.getByRole("img").getAttribute("loading")).toBe("eager");
  });

  it("renders in preload mode without error and without lazy loading", () => {
    expect(() => render(<AspectFrame image={contentImage} sizes="100vw" loading="preload" />)).not.toThrow();
    expect(screen.getByRole("img").getAttribute("loading")).not.toBe("lazy");
  });
});

/*
 * Prop-level checks. The rendered HTML cannot show the `sizes` prop for SVG
 * sources, because Next.js drops it, so these tests replace `next/image` with
 * a stub that records its props. The mock is applied with `vi.doMock` inside
 * this block only and removed afterwards, so the real-rendering tests above
 * still use the real `next/image`.
 */
describe("AspectFrame props passed to next/image", () => {
  type ImageCall = Record<string, unknown>;

  async function renderWithImageStub(element: (Frame: typeof AspectFrame) => React.ReactElement) {
    const calls: ImageCall[] = [];
    vi.resetModules();
    vi.doMock("next/image", () => ({
      default: (props: ImageCall) => {
        calls.push(props);
        return null;
      },
    }));
    const { AspectFrame: StubbedFrame } = await import("@/components/public-pages/aspect-frame");
    render(element(StubbedFrame));
    return calls;
  }

  afterEach(() => {
    vi.doUnmock("next/image");
    vi.resetModules();
  });

  it.each([
    ["SVG", "/images/test/concept-example.svg"],
    ["raster", "/images/test/concept-example.jpg"],
  ])("passes the required sizes prop for a %s source", async (_kind, src) => {
    const calls = await renderWithImageStub((Frame) => (
      <Frame image={{ ...contentImage, src }} sizes="(min-width: 768px) 50vw, 100vw" />
    ));
    expect(calls).toHaveLength(1);
    expect(calls[0].sizes).toBe("(min-width: 768px) 50vw, 100vw");
    expect(calls[0].width).toBe(800);
    expect(calls[0].height).toBe(1000);
  });

  it("maps preload mode to the separate preload prop and never passes loading or priority", async () => {
    const calls = await renderWithImageStub((Frame) => (
      <Frame image={contentImage} sizes="100vw" loading="preload" />
    ));
    expect(calls[0].preload).toBe(true);
    expect(calls[0].loading).toBeUndefined();
    expect("priority" in calls[0]).toBe(false);
  });

  it.each(["lazy", "eager"] as const)("maps %s mode to the loading prop without preload", async (mode) => {
    const calls = await renderWithImageStub((Frame) => (
      <Frame image={contentImage} sizes="100vw" loading={mode} />
    ));
    expect(calls[0].loading).toBe(mode);
    expect(calls[0].preload).toBeUndefined();
  });
});

function HydrationProbe() {
  return <span>{useHydrated() ? "hydrated" : "not hydrated"}</span>;
}

describe("useHydrated", () => {
  it("returns false during server rendering", () => {
    expect(renderToString(<HydrationProbe />)).toContain("not hydrated");
  });

  it("returns true in a plain client render", () => {
    render(<HydrationProbe />);
    expect(screen.getByText("hydrated")).toBeTruthy();
  });

  it("uses useSyncExternalStore without useEffect or browser globals", () => {
    const source = codeOf("components/public-pages/use-hydrated.ts");
    expect(source).toContain("useSyncExternalStore");
    expect(source).not.toMatch(/useEffect\(/);
    expect(source).not.toMatch(/window\.|matchMedia\(|Math\.random|Date\.now|new Date/);
  });
});

describe("Server primitives", () => {
  it.each([
    "components/public-pages/page-header.tsx",
    "components/public-pages/awaiting-confirmation.tsx",
    "components/public-pages/demonstration-label.tsx",
    "components/public-pages/aspect-frame.tsx",
    "components/public-pages/use-hydrated.ts",
  ])("%s has no client directive and imports no Zod or validation module", (file) => {
    const source = codeOf(file);
    expect(source).not.toMatch(/["']use client["']/);
    expect(source).not.toMatch(/from\s+["']zod["']/);
    expect(source).not.toMatch(/lib\/validation\/|types\/content/);
  });
});
