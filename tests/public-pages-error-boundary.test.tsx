import { fireEvent, render, screen, within } from "@testing-library/react";
import { Component, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import AboutPage from "@/app/(public)/about/page";
import ContactPage from "@/app/(public)/contact/page";
import PublicError from "@/app/(public)/error";
import PublicLayout from "@/app/(public)/layout";
import LookbookPage from "@/app/(public)/lookbook/page";
import LoveNotesPage from "@/app/(public)/love-notes/page";
import ServicesPage from "@/app/(public)/services/page";

/*
 * The public error fallback for the five Spec 03 pages (task 19.1; Requirement 11.6).
 *
 * What this proves: when a child of a page throws, the real
 * `app/(public)/error.tsx` component renders as the fallback inside the
 * shell's single <main>, the shell (announcement bar, header, navigation,
 * footer) stays in place, the page content is replaced, and its retry action
 * re-renders the page.
 *
 * What this does NOT prove: Next.js's own runtime wiring of `error.tsx` as the
 * segment's error boundary. jsdom has no Next.js router, so a small test-only
 * React error boundary below stands in for it, nested as Next.js documents
 * (layout -> error boundary -> page). Real runtime behaviour is checked in
 * Manual QA (task 21).
 */

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

const PAGES: readonly Readonly<{ path: string; h1: string; component: () => ReactNode | Promise<ReactNode> }>[] = [
  { path: "/services", h1: "The service menu", component: ServicesPage },
  { path: "/lookbook", h1: "Nails, but make them art.", component: LookbookPage },
  { path: "/love-notes", h1: "A little love, in every detail.", component: LoveNotesPage },
  { path: "/about", h1: "The heart behind Nail Up.", component: AboutPage },
  { path: "/contact", h1: "Let's make something lovely.", component: ContactPage },
];

/** Approved fallback copy (components/layout/error-state.tsx), as literals. */
const FALLBACK_HEADING = "Something went wrong.";
const RETRY_LABEL = "Try again";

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

/**
 * Test-only stand-in for Next.js's segment error boundary: it renders the real
 * `app/(public)/error.tsx` with the caught error and a `retry` that clears it.
 */
class TestSegmentBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state: { error: unknown } = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  retry = () => this.setState({ error: null });
  render() {
    if (this.state.error !== null) return <PublicError error={this.state.error} retry={this.retry} />;
    return this.props.children;
  }
}

/** A child that throws while `shouldThrow.value` is true. */
const shouldThrow = { value: true };
function ThrowingChild(): ReactNode {
  if (shouldThrow.value) throw new Error("Test failure inside the page.");
  return null;
}

let consoleError: MockInstance<typeof console.error>;
let onWindowError: (event: ErrorEvent) => void;

beforeEach(() => {
  shouldThrow.value = true;
  // React reports caught render errors through console.error and a window "error" event in
  // development; both are expected here and silenced, then restored.
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  onWindowError = (event: ErrorEvent) => event.preventDefault();
  window.addEventListener("error", onWindowError);
});

afterEach(() => {
  window.removeEventListener("error", onWindowError);
  consoleError.mockRestore();
});

async function renderFailingPage(path: string, component: () => ReactNode | Promise<ReactNode>) {
  nav.pathname = path;
  const tree = await resolveServerTree(await component());
  return render(
    <PublicLayout params={Promise.resolve({})}>
      <TestSegmentBoundary>
        {tree}
        <ThrowingChild />
      </TestSegmentBoundary>
    </PublicLayout>,
  );
}

describe.each(PAGES)("$path with a throwing child", ({ path, h1, component }) => {
  it("renders the public error fallback inside the shell's single main, in place of the page", async () => {
    const { container } = await renderFailingPage(path, component);
    const main = screen.getByRole("main");

    const alert = within(main).getByRole("alert");
    expect(within(alert).getByRole("heading", { level: 1 }).textContent).toBe(FALLBACK_HEADING);
    expect(within(alert).getByRole("button", { name: RETRY_LABEL }).getAttribute("type")).toBe("button");

    // The failed page is replaced; the fallback adds no second main or h1.
    expect(screen.queryByRole("heading", { level: 1, name: h1 })).toBeNull();
    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);

    // The error itself is never shown to visitors.
    expect(container.textContent).not.toContain("Test failure inside the page.");
  });

  it("keeps the shell in place: announcement bar, header, Primary navigation and footer", async () => {
    const { container } = await renderFailingPage(path, component);
    expect(Array.from(container.children).map((child) => child.tagName)).toEqual(["DIV", "HEADER", "MAIN", "FOOTER"]);
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeTruthy();
    expect(screen.getByRole("contentinfo")).toBeTruthy();
  });

  it("re-renders the page when the fallback's retry action is used and the child no longer throws", async () => {
    await renderFailingPage(path, component);
    shouldThrow.value = false;
    fireEvent.click(screen.getByRole("button", { name: RETRY_LABEL }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(h1);
  });
});
