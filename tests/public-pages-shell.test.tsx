import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import AboutPage, { metadata as aboutMetadata } from "@/app/(public)/about/page";
import ContactPage, { metadata as contactMetadata } from "@/app/(public)/contact/page";
import PublicLayout from "@/app/(public)/layout";
import LookbookPage, { metadata as lookbookMetadata } from "@/app/(public)/lookbook/page";
import LoveNotesPage, { metadata as loveNotesMetadata } from "@/app/(public)/love-notes/page";
import ServicesPage, { metadata as servicesMetadata } from "@/app/(public)/services/page";
import { placeholderMetadata } from "@/lib/config/page-metadata";

/*
 * The five Spec 03 pages inside the public shell (task 19.1; Requirements 1.1,
 * 1.3, 1.6, 1.7, 1.11 and 11.2).
 *
 * Each page is rendered inside the real `app/(public)/layout.tsx`
 * (AnnouncementBar, Header, <main>, Footer). Async Server Components in the
 * page tree are awaited first (see resolveServerTree), then the tree is
 * rendered with RTL, as the existing page tests do for a single component.
 * Content comes from the real Content_Sources. `usePathname` is mocked as in
 * tests/mobile-nav.test.tsx. This is jsdom, not Next.js's runtime.
 */

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

type Page = Readonly<{
  path: string;
  route: string;
  component: () => ReactNode | Promise<ReactNode>;
  title: string;
  h1: string;
}>;

/** Approved headings and route titles (literals, not read from the components). */
const PAGES: readonly Page[] = [
  { path: "/services", route: "services", component: ServicesPage, title: "Services", h1: "The service menu" },
  { path: "/lookbook", route: "lookbook", component: LookbookPage, title: "Lookbook", h1: "Nails, but make them art." },
  { path: "/love-notes", route: "love-notes", component: LoveNotesPage, title: "Love Notes", h1: "A little love, in every detail." },
  { path: "/about", route: "about", component: AboutPage, title: "About", h1: "The heart behind Nail Up." },
  { path: "/contact", route: "contact", component: ContactPage, title: "Contact", h1: "Let's make something lovely." },
];

const METADATA = {
  "/services": servicesMetadata,
  "/lookbook": lookbookMetadata,
  "/love-notes": loveNotesMetadata,
  "/about": aboutMetadata,
  "/contact": contactMetadata,
} as const;

/**
 * Awaits every async Server Component in a React element tree, so the result
 * can be rendered by the client renderer. Synchronous components (including
 * Client Components with hooks) are left as elements for React to render.
 */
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
  // Spread arrays as separate arguments so static children keep their no-key status.
  return Array.isArray(children) ? cloneElement(element, undefined, ...children) : cloneElement(element, undefined, children);
}

async function renderInShell(page: Page) {
  nav.pathname = page.path;
  const tree = await resolveServerTree(await page.component());
  return render(<PublicLayout params={Promise.resolve({})}>{tree}</PublicLayout>);
}

describe.each(PAGES)("$path in the public shell", (page) => {
  it("renders inside the shell: announcement bar, header, the single main and the footer", async () => {
    const { container } = await renderInShell(page);
    const main = screen.getByRole("main");
    // The site banner is the shell's <header>, outside main. (Testing Library's role lookup
    // also reports PageHeader's <header> inside main as "banner", although HTML-AAM maps a
    // header scoped to main to a generic element, so banner is checked structurally.)
    const bannerHeaders = Array.from(container.querySelectorAll("header")).filter((header) => !main.contains(header));
    expect(bannerHeaders).toHaveLength(1);
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeTruthy();
    expect(screen.getByRole("contentinfo")).toBeTruthy();
    // The shell order: announcement bar, header, main, footer.
    const order = Array.from(container.children).map((child) => child.tagName);
    expect(order).toEqual(["DIV", "HEADER", "MAIN", "FOOTER"]);
    // The page content sits inside the shell's main.
    expect(within(main).getByRole("heading", { level: 1 })).toBeTruthy();
  });

  it("has exactly one h1, the approved page heading, inside main", async () => {
    await renderInShell(page);
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0].textContent).toBe(page.h1);
    expect(screen.getByRole("main").contains(h1s[0])).toBe(true);
  });

  it("skips no heading level across the whole shell and page", async () => {
    const { container } = await renderInShell(page);
    const levels = Array.from(container.querySelectorAll("h1, h2, h3, h4, h5, h6")).map((heading) =>
      Number(heading.tagName.slice(1)),
    );
    expect(levels[0], "first heading level").toBe(1);
    for (let index = 1; index < levels.length; index += 1) {
      expect(levels[index], `heading ${index + 1} of ${levels.join(",")}`).toBeLessThanOrEqual(levels[index - 1] + 1);
    }
  });

  it("is not the Foundation PlaceholderPage", async () => {
    const { container } = await renderInShell(page);
    expect(container.textContent).not.toContain("This page is coming soon.");
    expect(screen.queryByText("Coming soon")).toBeNull();
    const source = readFileSync(resolve(process.cwd(), `app/(public)/${page.route}/page.tsx`), "utf8");
    expect(source).not.toContain("PlaceholderPage");
  });
});

describe("page metadata", () => {
  it.each(PAGES)("$path exports its approved title and a non-empty description", (page) => {
    const metadata = METADATA[page.path as keyof typeof METADATA];
    expect(metadata.title).toBe(page.title);
    expect(typeof metadata.description).toBe("string");
    expect((metadata.description as string).trim().length).toBeGreaterThan(0);
  });

  it("gives every page a unique title and a unique description", () => {
    const all = Object.values(METADATA);
    expect(new Set(all.map((metadata) => metadata.title)).size).toBe(all.length);
    expect(new Set(all.map((metadata) => metadata.description)).size).toBe(all.length);
  });

  it.each(PAGES)("$path no longer uses the placeholder metadata", (page) => {
    const placeholder = placeholderMetadata(page.path);
    expect(METADATA[page.path as keyof typeof METADATA].description).not.toBe(placeholder.description);
  });
});
