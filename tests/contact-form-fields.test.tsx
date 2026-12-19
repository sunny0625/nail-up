import { fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ContactPage from "@/app/(public)/contact/page";
import { ContactPageContent } from "@/components/contact/contact-page-content";

/*
 * Contact_Form fields, structure and state lifetime (Feature Spec 03, task
 * 17.8; Requirements 8.7, 8.10, 8.15, 8.21, 8.23, 8.24, 12.8 and 13.5).
 *
 * Setup: plain RTL `render` of the page content, so the hydration gate is
 * already true and the group is named by the real visible heading.
 *
 * Target size: these tests check that the 44 by 44 CSS px minimum-size classes
 * are present. That is jsdom evidence only: jsdom loads no stylesheet and
 * computes no layout, so the rendered size is measured in Manual QA 7(c)
 * (task 21.3). Nothing here is screen-reader or real-browser verification.
 */

const GROUP_NAME = "Message form (demonstration)";
const REQUIRED_MARKER = "Required";

const FIELDS = [
  { key: "name", label: "Name", name: "Name Required", tag: "INPUT", type: "text" },
  { key: "email", label: "Email", name: "Email Required", tag: "INPUT", type: "email" },
  { key: "message", label: "Message", name: "Message Required", tag: "TEXTAREA", type: null },
] as const;

type FieldKey = (typeof FIELDS)[number]["key"];

const VALID: Record<FieldKey, string> = {
  name: "Fixture Name",
  email: "fixture@example.com",
  message: "A fixture message.",
};

const NOTICE_START = "This is a demonstration.";

/**
 * Wording that would describe the demonstration as collecting, sending,
 * protecting or validating real enquiries on a server (Requirement 12.8).
 */
const FORBIDDEN_CLAIMS = [
  /\bcollect/i,
  /\bsubmi(t|ssion|tted)/i,
  /\bprotect/i,
  /rate[\s-]?limit/i,
  /\bspam\b/i,
  /\bserver\b/i,
  /\banti[\s-]?bot\b/i,
  /\bcaptcha\b/i,
  /\bwe(?:'ll| will) (?:get back|reply|respond)/i,
] as const;

function setup() {
  const view = render(<ContactPageContent />);
  const group = screen.getByRole("group", { name: GROUP_NAME });
  const scope = within(group);
  const fields = Object.fromEntries(
    FIELDS.map(({ key, name }) => [key, scope.getByRole("textbox", { name })]),
  ) as Record<FieldKey, HTMLInputElement | HTMLTextAreaElement>;
  const check = scope.getByRole("button", { name: "Check message" });
  const clear = scope.getByRole("button", { name: "Clear" });
  const status = scope.getByRole("status");
  return { ...view, group, fields, check, clear, status };
}

function fill(ui: ReturnType<typeof setup>, values: Partial<Record<FieldKey, string>>) {
  for (const { key } of FIELDS) {
    const value = values[key];
    if (value !== undefined) fireEvent.change(ui.fields[key], { target: { value } });
  }
}

function expectNoForbiddenClaims(text: string) {
  for (const pattern of FORBIDDEN_CLAIMS) expect(text, `matches ${pattern}`).not.toMatch(pattern);
}

describe("Contact_Form: group and fields", () => {
  it("names the group exactly by the visible heading", () => {
    const ui = setup();
    expect(ui.group.getAttribute("role")).toBe("group");
    expect(screen.getByRole("heading", { level: 2, name: GROUP_NAME })).toBeTruthy();
  });

  it.each(FIELDS)("$label has an associated visible label, a visible Required marker and aria-required", ({ key, label, name, tag, type }) => {
    const ui = setup();
    const field = ui.fields[key];

    // Accessible name from the associated label (label text plus the marker).
    expect(screen.getByRole("textbox", { name })).toBe(field);

    // Exactly one associated <label>, linked by htmlFor/id, with the visible text and marker.
    expect(field.labels).toHaveLength(1);
    const labelElement = field.labels?.[0];
    expect(labelElement?.tagName).toBe("LABEL");
    expect(labelElement?.htmlFor).toBe(field.id);
    expect(labelElement?.textContent).toBe(`${label} ${REQUIRED_MARKER}`);
    expect(within(labelElement as HTMLElement).getByText(REQUIRED_MARKER)).toBeTruthy();

    expect(field.getAttribute("aria-required")).toBe("true");
    expect(field.tagName).toBe(tag);
    expect(field.getAttribute("type")).toBe(type);
  });

  it("puts no maxLength and no required attribute on any control, and renders no form element", () => {
    const ui = setup();
    for (const { key } of FIELDS) {
      expect(ui.fields[key].hasAttribute("maxlength"), `${key} maxlength`).toBe(false);
      expect(ui.fields[key].hasAttribute("required"), `${key} required`).toBe(false);
    }
    for (const button of [ui.check, ui.clear]) expect(button.hasAttribute("required")).toBe(false);
    expect(ui.container.querySelector("form")).toBeNull();
  });

  it("gives both buttons type=button", () => {
    const ui = setup();
    expect(ui.check.getAttribute("type")).toBe("button");
    expect(ui.clear.getAttribute("type")).toBe("button");
  });

  it("carries the 44 by 44 CSS px minimum-size classes on every field and both buttons (class presence only)", () => {
    const ui = setup();
    for (const { key } of FIELDS) expect(ui.fields[key].classList.contains("min-h-11"), `${key} min-h-11`).toBe(true);
    for (const button of [ui.check, ui.clear]) {
      expect(button.classList.contains("min-h-11"), `${button.textContent} min-h-11`).toBe(true);
      expect(button.classList.contains("min-w-11"), `${button.textContent} min-w-11`).toBe(true);
    }
  });
});

describe("Contact_Form: editing", () => {
  it.each(FIELDS)("editing $label after a valid check resets the demonstration notice", ({ key }) => {
    const ui = setup();
    fill(ui, VALID);
    fireEvent.click(ui.check);
    expect(ui.status.textContent).toContain(NOTICE_START);

    fireEvent.change(ui.fields[key], { target: { value: `${VALID[key]} edited` } });
    expect(ui.status.textContent).toBe("");
  });

  it("keeps inline errors after an edit until the next validation (approved)", () => {
    const ui = setup();
    fill(ui, { name: "", email: "a", message: "short" });
    fireEvent.click(ui.check);
    const invalidBefore = FIELDS.filter(({ key }) => ui.fields[key].getAttribute("aria-invalid") === "true");
    expect(invalidBefore.map(({ key }) => key)).toEqual(["name", "email", "message"]);
    const errorText = screen.getByText("Enter a valid email address.");

    // Editing alone does not clear any error.
    fill(ui, VALID);
    for (const { key } of FIELDS) expect(ui.fields[key].getAttribute("aria-invalid"), key).toBe("true");
    expect(errorText.isConnected).toBe(true);

    // The next validation does.
    fireEvent.click(ui.check);
    for (const { key } of FIELDS) expect(ui.fields[key].hasAttribute("aria-invalid"), key).toBe(false);
    expect(screen.queryByText("Enter a valid email address.")).toBeNull();
    expect(ui.status.textContent).toContain(NOTICE_START);
  });
});

describe("Contact_Form: state lifetime", () => {
  it("Clear discards the entered values", () => {
    const ui = setup();
    fill(ui, VALID);
    for (const { key } of FIELDS) expect(ui.fields[key].value).toBe(VALID[key]);
    fireEvent.click(ui.clear);
    for (const { key } of FIELDS) expect(ui.fields[key].value, key).toBe("");
  });

  it("unmount discards the entered values: a remount shows empty fields and no notice", () => {
    const first = setup();
    fill(first, VALID);
    fireEvent.click(first.check);
    expect(first.status.textContent).toContain(NOTICE_START);
    first.unmount();
    expect(screen.queryByRole("group", { name: GROUP_NAME })).toBeNull();

    const second = setup();
    for (const { key } of FIELDS) expect(second.fields[key].value, key).toBe("");
    expect(second.status.textContent).toBe("");
    for (const { key } of FIELDS) expect(second.fields[key].hasAttribute("aria-invalid"), key).toBe(false);
  });
});

describe("Contact page: no claim of real collection, rate limiting, spam protection or server validation", () => {
  it("in the server HTML of the whole page (no JavaScript)", () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(<ContactPage />);
    expectNoForbiddenClaims(container.textContent ?? "");
  });

  it("in the client-rendered page (hydration gate true), with inline errors and with the demonstration notice", () => {
    const view = render(<ContactPage />);
    expectNoForbiddenClaims(view.container.textContent ?? "");

    const group = screen.getByRole("group", { name: GROUP_NAME });
    const scope = within(group);
    fireEvent.click(scope.getByRole("button", { name: "Check message" }));
    expectNoForbiddenClaims(view.container.textContent ?? "");

    for (const { key, name } of FIELDS) {
      fireEvent.change(scope.getByRole("textbox", { name }), { target: { value: VALID[key] } });
    }
    fireEvent.click(scope.getByRole("button", { name: "Check message" }));
    expect(scope.getByRole("status").textContent).toContain(NOTICE_START);
    expectNoForbiddenClaims(view.container.textContent ?? "");
  });
});
