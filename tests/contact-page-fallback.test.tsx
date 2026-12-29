import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ContactPage from "@/app/(public)/contact/page";

/*
 * The server-rendered, no-JavaScript Contact page (Feature Spec 03, task
 * 17.10; Requirements 8.1 to 8.6, 8.20 and 8.25).
 *
 * Scope: the Contact route component (`app/(public)/contact/page.tsx`: the
 * PageHeader and the Contact page content), rendered with `renderToString`.
 * The shared site header and footer come from the layout and are outside this
 * test, so it does not verify the complete rendered document.
 *
 * Expected values are literals from Requirements 8.1 to 8.4 and the approved
 * copy, not values read from Business_Config.
 *
 * This is jsdom HTML parsing, not a browser with JavaScript disabled; that is
 * checked in Manual QA 7(a) (task 21.3).
 */

const WHATSAPP_URL = "https://wa.me/16473347600";
const MAILTO = "mailto:prabhvirdi3011@gmail.com";
const INSTAGRAM_URL = "https://www.instagram.com/nailup_/";
const PRIVACY_PATH = "/privacy";
const STATIC_STATEMENT = "This demonstration needs JavaScript, and nothing typed into it is ever sent or stored.";

function serverPage(): HTMLDivElement {
  const container = document.createElement("div");
  container.innerHTML = renderToString(<ContactPage />);
  return container;
}

function links(container: HTMLElement, href: string): HTMLAnchorElement[] {
  return Array.from(container.querySelectorAll<HTMLAnchorElement>(`a[href="${href}"]`));
}

describe("Contact page server HTML (no JavaScript)", () => {
  it("shows the visible statement that the demonstration needs JavaScript and sends nothing", () => {
    const container = serverPage();
    const statement = Array.from(container.querySelectorAll("p")).find((paragraph) =>
      (paragraph.textContent ?? "").includes(STATIC_STATEMENT),
    );
    expect(statement, "static statement paragraph").toBeDefined();
  });

  it("renders the WhatsApp link twice (channels and fallback), each opening a new tab safely", () => {
    const whatsapp = links(serverPage(), WHATSAPP_URL);
    expect(whatsapp).toHaveLength(2);
    for (const link of whatsapp) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
      expect(link.getAttribute("aria-label")).toBe("WhatsApp (opens in a new tab)");
      expect(link.textContent).toBe("WhatsApp");
    }
  });

  it("renders the email link twice (channels and fallback) as a plain mailto link", () => {
    const email = links(serverPage(), MAILTO);
    expect(email).toHaveLength(2);
    expect(email.map((link) => link.textContent)).toEqual(["prabhvirdi3011@gmail.com", "email"]);
    for (const link of email) {
      expect(link.hasAttribute("target")).toBe(false);
      expect(link.hasAttribute("aria-label")).toBe(false);
      expect(link.textContent?.toLowerCase()).not.toContain("new tab");
    }
  });

  it("renders the Instagram link once, opening a new tab safely", () => {
    const instagram = links(serverPage(), INSTAGRAM_URL);
    expect(instagram).toHaveLength(1);
    const [link] = instagram;
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("aria-label")).toBe("Instagram (opens in a new tab)");
    expect(link.textContent).toBe("Instagram");
  });

  it("renders exactly one Privacy policy link, inside the section labelled by contact-message-heading", () => {
    const container = serverPage();
    const privacy = links(container, PRIVACY_PATH);
    expect(privacy).toHaveLength(1);
    const [link] = privacy;
    expect(link.textContent).toBe("Privacy policy");
    expect(link.hasAttribute("target")).toBe(false);

    const section = link.closest("section");
    expect(section, "privacy link is inside a section").not.toBeNull();
    expect(section?.getAttribute("aria-labelledby")).toBe("contact-message-heading");
    const heading = container.querySelector("#contact-message-heading");
    expect(heading?.tagName).toBe("H2");
    expect(heading?.textContent).toBe("Message form (demonstration)");
    expect(section?.contains(heading as Node)).toBe(true);
  });

  it("presents no Contact_Form control and no form group", () => {
    const container = serverPage();
    expect(container.querySelector("form")).toBeNull();
    expect(container.querySelector("input")).toBeNull();
    expect(container.querySelector("textarea")).toBeNull();
    expect(container.querySelector("select")).toBeNull();
    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector('[type="submit"]')).toBeNull();
    expect(container.querySelector('[role="group"]')).toBeNull();
  });
});
