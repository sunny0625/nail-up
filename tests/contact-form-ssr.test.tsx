import { act, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi, type MockInstance } from "vitest";
import { ContactForm } from "@/components/contact/contact-form";
import { ADDRESS_HOURS_NOTE, ContactPageContent } from "@/components/contact/contact-page-content";
import { businessConfig } from "@/lib/config/business";
import { getRoute } from "@/lib/config/page-metadata";

/*
 * Server-rendered and hydrated Contact markup (Feature Spec 03, task 17.6;
 * Requirements 8.10, 8.19, 8.20, 8.21, 8.25, 12.7 and 13.6).
 *
 * What these tests prove: the HTML React renders on the server (and during
 * hydration) is the static no-JavaScript paragraph with working WhatsApp and
 * email links and no Contact_Form control, and after hydration the same
 * markup becomes exactly one named group of three controls and two
 * type="button" buttons, with no form element, submit control or hidden
 * control, and with no hydration mismatch.
 *
 * What they do NOT prove: this is jsdom, not a browser. Real no-JavaScript
 * rendering, real network behaviour, keyboard activation and screen-reader
 * output are checked by Manual QA 7 (task 21.3).
 */

const { facts } = businessConfig;
const WHATSAPP_URL = facts.whatsappUrl;
const MAILTO = `mailto:${facts.email}`;
const PRIVACY_PATH = getRoute("/privacy").path;
const GROUP_NAME = "Message form (demonstration)";
const STATIC_STATEMENT = "This demonstration needs JavaScript, and nothing typed into it is ever sent or stored.";

/** Words that would state or imply a message was delivered (Requirement 8.14). */
const DELIVERY_WORDS = ["submitted", "success", "confirmation"] as const;

const CONTROL_SELECTOR = "input, textarea, select, button";

/** Server HTML of `element`, parsed into a detached container. */
function serverMarkup(element: ReactElement): { html: string; container: HTMLDivElement } {
  const html = renderToString(element);
  const container = document.createElement("div");
  container.innerHTML = html;
  return { html, container };
}

function expectNoDeliveryWords(text: string) {
  const lower = text.toLowerCase();
  for (const word of DELIVERY_WORDS) expect(lower, `contains "${word}"`).not.toContain(word);
}

function expectStaticFallback(container: HTMLElement) {
  // No Contact_Form control and no group before hydration.
  expect(container.querySelector("form")).toBeNull();
  expect(container.querySelector('[type="submit"]')).toBeNull();
  expect(container.querySelector("input")).toBeNull();
  expect(container.querySelector("textarea")).toBeNull();
  expect(container.querySelector("button")).toBeNull();
  expect(container.querySelector('[role="group"]')).toBeNull();

  // The static statement, with working WhatsApp and email links.
  expect(container.textContent).toContain(STATIC_STATEMENT);
  const whatsapp = container.querySelectorAll(`a[href="${WHATSAPP_URL}"]`);
  expect(whatsapp.length).toBeGreaterThanOrEqual(1);
  for (const link of whatsapp) {
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  }
  expect(container.querySelectorAll(`a[href="${MAILTO}"]`).length).toBeGreaterThanOrEqual(1);
}

describe("Contact server HTML (no JavaScript)", () => {
  it("ContactForm on its own renders only the static fallback, with no privacy link", () => {
    const { container } = serverMarkup(<ContactForm />);
    expectStaticFallback(container);
    expectNoDeliveryWords(container.textContent ?? "");
    expect(container.querySelectorAll(`a[href="${PRIVACY_PATH}"]`)).toHaveLength(0);
  });

  it("the page content renders the static fallback and exactly one privacy link", () => {
    const { container } = serverMarkup(<ContactPageContent />);
    expectStaticFallback(container);
    expect(container.querySelectorAll(`a[href="${PRIVACY_PATH}"]`)).toHaveLength(1);
  });

  it("the page content uses no delivery wording, apart from the approved address and hours note", () => {
    const { container } = serverMarkup(<ContactPageContent />);
    const text = container.textContent ?? "";
    // The approved note "…awaiting business confirmation." is required by Requirement 8.9.
    // It describes the studio, not a message, so it is removed (once, verbatim) before the check.
    expect(text).toContain(ADDRESS_HOURS_NOTE);
    expectNoDeliveryWords(text.replace(ADDRESS_HOURS_NOTE, ""));
  });
});

describe("Contact hydration (jsdom, React level only)", () => {
  it("hydrates without a mismatch, then shows exactly one named group of controls and no form or hidden control", async () => {
    const { container } = serverMarkup(<ContactPageContent />);
    document.body.append(container);

    let consoleErrors: MockInstance<typeof console.error> | undefined;
    let onWindowError: ((event: ErrorEvent) => void) | undefined;
    let root: Root | undefined;
    const recoverableErrors: unknown[] = [];
    const windowErrors: unknown[] = [];
    try {
      consoleErrors = vi.spyOn(console, "error").mockImplementation(() => {});
      onWindowError = (event: ErrorEvent) => {
        windowErrors.push(event.error ?? event.message);
        event.preventDefault();
      };
      window.addEventListener("error", onWindowError);

      // The starting point is the server state. Nodes outside the form are kept to check
      // that hydration adopted the server DOM instead of re-rendering it on the client.
      expectStaticFallback(container);
      const serverHeading = container.querySelector("h2");
      const serverPrivacyLink = container.querySelector(`a[href="${PRIVACY_PATH}"]`);
      expect(serverHeading).not.toBeNull();
      expect(serverPrivacyLink).not.toBeNull();

      await act(async () => {
        root = hydrateRoot(container, <ContactPageContent />, {
          onRecoverableError: (error) => recoverableErrors.push(error),
        });
      });

      // The hydration render matched the server HTML (no controls): React reported no mismatch
      // on any channel, and the server nodes were reused rather than replaced.
      expect(consoleErrors.mock.calls, "console.error calls during hydration").toEqual([]);
      expect(recoverableErrors, "onRecoverableError calls during hydration").toEqual([]);
      expect(windowErrors, "window error events during hydration").toEqual([]);
      expect(container.querySelector("h2")).toBe(serverHeading);
      expect(container.querySelector(`a[href="${PRIVACY_PATH}"]`)).toBe(serverPrivacyLink);

      // After the post-hydration commit: exactly one group, named by the visible heading.
      const groups = container.querySelectorAll('[role="group"]');
      expect(groups).toHaveLength(1);
      const [group] = groups;
      const headingId = serverHeading?.id ?? "";
      expect(headingId).not.toBe("");
      expect(container.querySelectorAll(`[id="${headingId}"]`)).toHaveLength(1);
      expect(group.getAttribute("aria-labelledby")).toBe(headingId);
      expect(within(container).getByRole("group", { name: GROUP_NAME })).toBe(group);

      // Three controls with the required types and autocomplete values.
      const inputs = Array.from(group.querySelectorAll("input"));
      const textareas = Array.from(group.querySelectorAll("textarea"));
      expect(inputs.map((input) => [input.getAttribute("type"), input.getAttribute("autocomplete")])).toEqual([
        ["text", "name"],
        ["email", "email"],
      ]);
      expect(textareas.map((textarea) => textarea.getAttribute("autocomplete"))).toEqual(["off"]);

      // Exactly two type="button" buttons, "Check message" and "Clear", and no other button.
      const buttons = Array.from(container.querySelectorAll("button"));
      expect(buttons.map((button) => [button.getAttribute("type"), button.textContent])).toEqual([
        ["button", "Check message"],
        ["button", "Clear"],
      ]);

      // No form, submit control or hidden control.
      expect(container.querySelector("form")).toBeNull();
      expect(container.querySelector('[type="submit"]')).toBeNull();
      expect(container.querySelector('input[type="hidden"]')).toBeNull();
      expect(container.querySelectorAll(CONTROL_SELECTOR)).toHaveLength(5);
      for (const control of container.querySelectorAll(CONTROL_SELECTOR)) {
        for (let element: Element | null = control; element && element !== container; element = element.parentElement) {
          expect(element.hasAttribute("hidden"), `${element.tagName} has hidden`).toBe(false);
          expect(element.getAttribute("aria-hidden"), `${element.tagName} has aria-hidden`).not.toBe("true");
          expect(getComputedStyle(element).display, `${element.tagName} display`).not.toBe("none");
        }
      }

      // The privacy link is still rendered exactly once, outside ContactForm.
      expect(container.querySelectorAll(`a[href="${PRIVACY_PATH}"]`)).toHaveLength(1);
      expect(group.querySelector(`a[href="${PRIVACY_PATH}"]`)).toBeNull();
    } finally {
      try {
        await act(async () => {
          root?.unmount();
        });
      } finally {
        try {
          if (onWindowError) window.removeEventListener("error", onWindowError);
        } finally {
          try {
            consoleErrors?.mockRestore();
          } finally {
            container.remove();
          }
        }
      }
    }
  });
});
