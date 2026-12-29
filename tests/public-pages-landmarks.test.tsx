import { render, screen, within } from "@testing-library/react";
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import AboutPage from "@/app/(public)/about/page";
import ContactPage from "@/app/(public)/contact/page";
import PublicLayout from "@/app/(public)/layout";
import LookbookPage from "@/app/(public)/lookbook/page";
import LoveNotesPage from "@/app/(public)/love-notes/page";
import ServicesPage from "@/app/(public)/services/page";

/*
 * Landmarks and active navigation for the five Spec 03 pages (task 19.1;
 * Requirements 10.3 and 11.1).
 *
 * Each page is rendered inside the real public layout with `usePathname`
 * mocked to that page's path (the tests/mobile-nav.test.tsx pattern). Async
 * Server Components are awaited before rendering.
 *
 * Banner: Testing Library's role lookup reports any <header> as "banner",
 * including PageHeader's <header> inside main, which HTML-AAM maps to a
 * generic element. The banner is therefore checked structurally: exactly one
 * <header> outside main. Real assistive-technology landmark lists are checked
 * in Manual QA (task 21).
 */

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

const PAGES: readonly Readonly<{ path: string; label: string; component: () => ReactNode | Promise<ReactNode> }>[] = [
  { path: "/services", label: "Services", component: ServicesPage },
  { path: "/lookbook", label: "Lookbook", component: LookbookPage },
  { path: "/love-notes", label: "The Love Notes", component: LoveNotesPage },
  { path: "/about", label: "About", component: AboutPage },
  { path: "/contact", label: "Contact", component: ContactPage },
];

/** Awaits every async Server Component in the tree; synchronous components are left for React. */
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

async function renderInShell(path: string, component: () => ReactNode | Promise<ReactNode>) {
  nav.pathname = path;
  const tree = await resolveServerTree(await component());
  return render(<PublicLayout params={Promise.resolve({})}>{tree}</PublicLayout>);
}

describe.each(PAGES)("$path landmarks", ({ path, component }) => {
  it("has exactly one main landmark, and the page adds no main of its own", async () => {
    const { container } = await renderInShell(path, component);
    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(container.querySelectorAll('[role="main"]')).toHaveLength(0);
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });

  it("has one site banner, one footer and one Primary navigation, none of them inside main", async () => {
    const { container } = await renderInShell(path, component);
    const main = screen.getByRole("main");

    const bannerHeaders = Array.from(container.querySelectorAll("header")).filter((header) => !main.contains(header));
    expect(bannerHeaders, "site <header> outside main").toHaveLength(1);
    expect(container.querySelectorAll('[role="banner"]')).toHaveLength(0);

    expect(screen.getAllByRole("contentinfo")).toHaveLength(1);
    expect(main.contains(screen.getByRole("contentinfo"))).toBe(false);

    const navigations = screen.getAllByRole("navigation");
    expect(navigations).toHaveLength(1);
    expect(navigations[0].getAttribute("aria-label")).toBe("Primary");
    expect(main.contains(navigations[0])).toBe(false);
  });

  it("adds no navigation, footer, aside or complementary landmark inside main", async () => {
    await renderInShell(path, component);
    const main = screen.getByRole("main");
    expect(main.querySelector('nav, footer, aside, [role="navigation"], [role="contentinfo"], [role="complementary"]')).toBeNull();
  });
});

describe.each(PAGES)("$path active navigation", ({ path, label, component }) => {
  it("marks exactly the matching links as the current page", async () => {
    await renderInShell(path, component);
    const primary = screen.getByRole("navigation", { name: "Primary" });

    // Every link marked current points at this route (desktop list and mobile panel).
    const current = Array.from(primary.querySelectorAll('a[aria-current="page"]'));
    expect(current.length).toBeGreaterThanOrEqual(1);
    for (const link of current) expect(link.getAttribute("href")).toBe(path);

    // Every link to this route in the Primary nav is marked current, with the route's label.
    const toRoute = Array.from(primary.querySelectorAll(`a[href="${path}"]`));
    expect(toRoute.length).toBeGreaterThanOrEqual(1);
    for (const link of toRoute) {
      expect(link.getAttribute("aria-current")).toBe("page");
      expect(link.textContent).toBe(label);
    }

    // No other route is marked current.
    const others = Array.from(primary.querySelectorAll("a[aria-current]")).filter((link) => link.getAttribute("href") !== path);
    expect(others).toEqual([]);
    expect(within(primary).getAllByRole("link", { current: "page" }).length).toBe(current.length);
  });
});
