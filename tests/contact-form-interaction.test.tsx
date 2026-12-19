import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { ContactPageContent } from "@/components/contact/contact-page-content";
import { businessConfig } from "@/lib/config/business";
import { ContactFormSchema } from "@/lib/validation/contact-form";

/*
 * Contact_Form interaction tests (Feature Spec 03, task 17.7; Requirements 8.12
 * to 8.18, 8.22 to 8.24, 12.7, 13.5 and 13.6).
 *
 * Setup. Plain RTL `render`, so the hydration gate is already true. The page
 * content is rendered so the group is named by the real visible heading.
 * Before each test a capture-phase `submit` listener is registered on
 * `document` and every side-effect API is spied on. After each test the file
 * asserts that none of them was used, then restores everything.
 *
 * Environment notes (jsdom 31.0.1, verified for this task):
 * - jsdom has no `navigator.sendBeacon` and no `indexedDB`. A recording stub
 *   is installed for each test (`navigator.sendBeacon`, `window.indexedDB.open`)
 *   and removed afterwards, so any call would still be recorded. If a later
 *   jsdom provides them, the real functions are spied on instead.
 * - `fetch` is Node's global `fetch`; jsdom's window has none of its own.
 * - `XMLHttpRequest` is observed through `XMLHttpRequest.prototype.open` and
 *   `send`, which every XHR request has to go through.
 * - jsdom's native `KeyboardEvent` accepts `isComposing` and `keyCode` in its
 *   init dictionary. The IME tests record the dispatched native event to show
 *   that `fireEvent` delivered those values.
 *
 * What these tests do NOT prove. jsdom does not synthesise a `click` from
 * Enter or Space on a button, and `fireEvent.click` is not keyboard
 * activation. The button checks below only show that both controls are
 * native `type="button"` buttons and that nothing in the component
 * intercepts Enter or Space on them. Real keyboard activation, real IME
 * behaviour and real network behaviour are verified only in Manual QA 7
 * (task 21.3).
 */

const { facts } = businessConfig;
const GROUP_NAME = "Message form (demonstration)";
const WHATSAPP_URL = facts.whatsappUrl;
const MAILTO = `mailto:${facts.email}`;

/** Approved field accessible names (label text plus the "Required" marker). */
const FIELD_NAMES = { name: "Name Required", email: "Email Required", message: "Message Required" } as const;
type Field = keyof typeof FIELD_NAMES;
const FIELD_ORDER: readonly Field[] = ["name", "email", "message"];

/** Approved hint text. */
const HINTS: Record<Field, string> = {
  name: "Enter your name.",
  email: "Enter your email address.",
  message: "10 to 2,000 characters; spaces at the start and end are ignored.",
};

/** Approved schema error messages for the invalid values used below. */
const ERRORS = {
  name: "Enter your name.",
  email: "Enter a valid email address.",
  message: "Message must be at least 10 characters.",
} as const;
const ALL_ERROR_MESSAGES = new Set<string>(Object.values(ERRORS));

const VALID: Record<Field, string> = {
  name: "Fixture Name",
  email: "fixture@example.com",
  message: "A fixture message.",
};

const DELIVERY_WORDS = ["submitted", "success", "confirmation"] as const;

/* ---------- Side-effect observation ---------- */

type Spies = {
  safeParse: MockInstance;
  fetch: MockInstance;
  xhrOpen: MockInstance;
  xhrSend: MockInstance;
  sendBeacon: MockInstance;
  console: Record<"log" | "info" | "warn" | "error" | "debug", MockInstance>;
  storageSetItem: MockInstance;
  cookieSet: MockInstance;
  indexedDBOpen: MockInstance;
};

let spies: Spies;
let submitEvents: Event[];
let hrefBefore: string;
let removeStubs: (() => void)[];

function onSubmit(event: Event) {
  submitEvents.push(event);
}

beforeEach(() => {
  submitEvents = [];
  removeStubs = [];
  document.addEventListener("submit", onSubmit, true);

  // navigator.sendBeacon: absent in jsdom, so a recording stub is installed for this test.
  let sendBeacon: MockInstance;
  if (typeof navigator.sendBeacon === "function") {
    sendBeacon = vi.spyOn(navigator, "sendBeacon");
  } else {
    const stub = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", { value: stub, configurable: true, writable: true });
    removeStubs.push(() => Reflect.deleteProperty(navigator, "sendBeacon"));
    sendBeacon = stub;
  }

  // indexedDB.open: absent in jsdom, so a recording stub is installed for this test.
  let indexedDBOpen: MockInstance;
  if (typeof window.indexedDB?.open === "function") {
    indexedDBOpen = vi.spyOn(window.indexedDB, "open");
  } else {
    const open = vi.fn();
    Object.defineProperty(window, "indexedDB", { value: { open }, configurable: true, writable: true });
    removeStubs.push(() => Reflect.deleteProperty(window, "indexedDB"));
    indexedDBOpen = open;
  }

  spies = {
    // Pass-through: the real schema still runs; this only counts validation runs.
    safeParse: vi.spyOn(ContactFormSchema, "safeParse"),
    fetch: vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network access is not allowed in this test.")),
    xhrOpen: vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(() => {}),
    xhrSend: vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(() => {}),
    sendBeacon,
    console: {
      log: vi.spyOn(console, "log"),
      info: vi.spyOn(console, "info"),
      warn: vi.spyOn(console, "warn"),
      error: vi.spyOn(console, "error"),
      debug: vi.spyOn(console, "debug"),
    },
    storageSetItem: vi.spyOn(Storage.prototype, "setItem"),
    cookieSet: vi.spyOn(Document.prototype, "cookie", "set"),
    indexedDBOpen,
  };

  hrefBefore = window.location.href;
});

/** Zero calls on every side-effect spy, no submit event, unchanged URL (Requirements 8.16 to 8.18, 12.7, 13.6). */
function expectNoSideEffects() {
  expect(spies.fetch, "fetch").not.toHaveBeenCalled();
  expect(spies.xhrOpen, "XMLHttpRequest.open").not.toHaveBeenCalled();
  expect(spies.xhrSend, "XMLHttpRequest.send").not.toHaveBeenCalled();
  expect(spies.sendBeacon, "navigator.sendBeacon").not.toHaveBeenCalled();
  for (const [method, spy] of Object.entries(spies.console)) expect(spy, `console.${method}`).not.toHaveBeenCalled();
  expect(spies.storageSetItem, "Storage.setItem").not.toHaveBeenCalled();
  expect(spies.cookieSet, "document.cookie setter").not.toHaveBeenCalled();
  expect(spies.indexedDBOpen, "indexedDB.open").not.toHaveBeenCalled();
  expect(submitEvents, "submit events reaching document").toEqual([]);
  expect(window.location.href).toBe(hrefBefore);
}

afterEach(() => {
  try {
    expectNoSideEffects();
  } finally {
    document.removeEventListener("submit", onSubmit, true);
    vi.restoreAllMocks();
    for (const remove of removeStubs) remove();
  }
});

/* ---------- Helpers ---------- */

function setup() {
  const { unmount } = render(<ContactPageContent />);
  const group = screen.getByRole("group", { name: GROUP_NAME });
  const scope = within(group);
  const fields: Record<Field, HTMLInputElement | HTMLTextAreaElement> = {
    name: scope.getByRole("textbox", { name: FIELD_NAMES.name }) as HTMLInputElement,
    email: scope.getByRole("textbox", { name: FIELD_NAMES.email }) as HTMLInputElement,
    message: scope.getByRole("textbox", { name: FIELD_NAMES.message }) as HTMLTextAreaElement,
  };
  const check = scope.getByRole("button", { name: "Check message" });
  const clear = scope.getByRole("button", { name: "Clear" });
  const status = scope.getByRole("status");
  return { group, fields, check, clear, status, unmount };
}

type Ui = ReturnType<typeof setup>;

function fill(ui: Ui, values: Partial<Record<Field, string>>) {
  for (const field of FIELD_ORDER) {
    const value = values[field];
    if (value !== undefined) fireEvent.change(ui.fields[field], { target: { value } });
  }
}

/**
 * The inline error messages currently rendered inside the group. The approved
 * Name hint has the same text as the Name error ("Enter your name."), so each
 * field's hint element (the first aria-describedby id) is excluded by id.
 */
function renderedErrors(ui: Ui): string[] {
  const hintIds = new Set(FIELD_ORDER.map((field) => describedByIds(ui.fields[field])[0]));
  return Array.from(ui.group.querySelectorAll("p"))
    .filter((paragraph) => !hintIds.has(paragraph.id))
    .map((paragraph) => paragraph.textContent ?? "")
    .filter((text) => ALL_ERROR_MESSAGES.has(text));
}

/** The error messages of the fields that currently carry aria-invalid="true", in field order. */
function invalidFields(ui: Ui): Field[] {
  return FIELD_ORDER.filter((field) => ui.fields[field].getAttribute("aria-invalid") === "true");
}

/** No validation output at all: no aria-invalid field, no inline error, empty notice. */
function expectNoValidationOutput(ui: Ui) {
  expect(invalidFields(ui)).toEqual([]);
  for (const field of FIELD_ORDER) expect(describedByIds(ui.fields[field])).toHaveLength(1);
  expect(ui.status.textContent).toBe("");
}

function describedByIds(element: Element): string[] {
  return (element.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
}

function textOfId(id: string): string | null {
  return document.getElementById(id)?.textContent ?? null;
}

/* ---------- Tests ---------- */

describe("Contact_Form: Check message button", () => {
  it("runs validation exactly once per click and shows its output", () => {
    const ui = setup();
    fireEvent.click(ui.check);
    expect(spies.safeParse).toHaveBeenCalledTimes(1);
    expect(invalidFields(ui)).toEqual(["name", "email", "message"]);
  });
});

describe("Contact_Form: button keyboard readiness (jsdom checks only, not real keyboard activation)", () => {
  it("both controls are native type=button buttons with their names, no role override and default tabindex", () => {
    const ui = setup();
    for (const [button, name] of [
      [ui.check, "Check message"],
      [ui.clear, "Clear"],
    ] as const) {
      expect(button.tagName).toBe("BUTTON");
      expect(button.getAttribute("type")).toBe("button");
      expect(button.textContent).toBe(name);
      expect(button.hasAttribute("role")).toBe(false);
      expect(button.hasAttribute("tabindex")).toBe(false);
      expect(button.tabIndex).toBe(0);
    }
  });

  it.each([
    { label: "Enter", init: { key: "Enter", code: "Enter" } },
    { label: "Space", init: { key: " ", code: "Space" } },
  ])("$label keydown and keyup on either button produce no validation and are not default-prevented", ({ init }) => {
    const ui = setup();
    for (const button of [ui.check, ui.clear]) {
      expect(fireEvent.keyDown(button, init), "keydown not prevented").toBe(true);
      expect(fireEvent.keyUp(button, init), "keyup not prevented").toBe(true);
    }
    expect(spies.safeParse).not.toHaveBeenCalled();
    expectNoValidationOutput(ui);
  });
});

describe("Contact_Form: Enter in Name and Email", () => {
  const MODIFIERS = [
    { label: "plain Enter", init: {} },
    { label: "Shift+Enter", init: { shiftKey: true } },
    { label: "Ctrl+Enter", init: { ctrlKey: true } },
    { label: "Alt+Enter", init: { altKey: true } },
    { label: "Meta+Enter", init: { metaKey: true } },
  ];
  const CASES = (["name", "email"] as const).flatMap((field) =>
    MODIFIERS.map((modifier) => ({ field, ...modifier })),
  );

  it.each(CASES)("$label in $field runs the same validation as the button and is default-prevented", ({ field, init }) => {
    // Reference: what the button produces for the same (empty) values.
    const reference = setup();
    fireEvent.click(reference.check);
    const buttonOutput = { invalid: invalidFields(reference), errors: renderedErrors(reference) };
    reference.unmount();
    spies.safeParse.mockClear();

    const ui = setup();
    const notPrevented = fireEvent.keyDown(ui.fields[field], { key: "Enter", code: "Enter", ...init });
    expect(notPrevented, "default prevented").toBe(false);
    expect(spies.safeParse).toHaveBeenCalledTimes(1);
    expect({ invalid: invalidFields(ui), errors: renderedErrors(ui) }).toEqual(buttonOutput);
    expect(buttonOutput.invalid).toEqual(["name", "email", "message"]);
  });
});

describe("Contact_Form: Enter in Message", () => {
  it.each([
    { label: "plain Enter", init: {} },
    { label: "Shift+Enter", init: { shiftKey: true } },
    { label: "Ctrl+Enter", init: { ctrlKey: true } },
    { label: "Alt+Enter", init: { altKey: true } },
    { label: "Meta+Enter", init: { metaKey: true } },
  ])("$label produces no validation and is not default-prevented (the browser inserts the newline)", ({ init }) => {
    const ui = setup();
    expect(fireEvent.keyDown(ui.fields.message, { key: "Enter", code: "Enter", ...init })).toBe(true);
    expect(spies.safeParse).not.toHaveBeenCalled();
    expectNoValidationOutput(ui);
  });
});

describe("Contact_Form: IME composition in Name and Email", () => {
  const CASES = (["name", "email"] as const).flatMap((field) => [
    { field, label: "isComposing: true", init: { key: "Enter", isComposing: true }, expected: { isComposing: true } },
    { field, label: "keyCode: 229", init: { key: "Enter", keyCode: 229 }, expected: { keyCode: 229 } },
  ]);

  it.each(CASES)("Enter with $label in $field does not validate and is not default-prevented", ({ field, init, expected }) => {
    const ui = setup();
    const dispatched: KeyboardEvent[] = [];
    const record = (event: Event) => dispatched.push(event as KeyboardEvent);
    document.addEventListener("keydown", record, true);
    try {
      expect(fireEvent.keyDown(ui.fields[field], init)).toBe(true);
    } finally {
      document.removeEventListener("keydown", record, true);
    }

    // jsdom delivered the IME properties on the native event.
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]).toMatchObject({ key: "Enter", ...expected });

    expect(spies.safeParse).not.toHaveBeenCalled();
    expectNoValidationOutput(ui);
  });
});

describe("Contact_Form: invalid input", () => {
  const CASES: { label: string; values: Record<Field, string>; invalid: Field[] }[] = [
    { label: "all fields empty", values: { name: "", email: "", message: "" }, invalid: ["name", "email", "message"] },
    { label: "email and message invalid", values: { ...VALID, email: "a", message: "short" }, invalid: ["email", "message"] },
    { label: "only message invalid", values: { ...VALID, message: "short" }, invalid: ["message"] },
    { label: "only name invalid (whitespace)", values: { ...VALID, name: "   " }, invalid: ["name"] },
    { label: "only email invalid", values: { ...VALID, email: "a@" }, invalid: ["email"] },
    { label: "name and message invalid", values: { ...VALID, name: "", message: "short" }, invalid: ["name", "message"] },
  ];

  it.each(CASES)("$label: errors, aria-invalid and aria-describedby on exactly the failing fields; focus on the first", ({ values, invalid }) => {
    const ui = setup();
    fill(ui, values);
    fireEvent.click(ui.check);

    expect(invalidFields(ui)).toEqual(invalid);
    for (const field of FIELD_ORDER) {
      const element = ui.fields[field];
      const ids = describedByIds(element);
      expect(textOfId(ids[0]), `${field} hint`).toBe(HINTS[field]);
      if (invalid.includes(field)) {
        expect(element.getAttribute("aria-invalid")).toBe("true");
        expect(ids, `${field} describedby`).toHaveLength(2);
        expect(textOfId(ids[1]), `${field} error`).toBe(ERRORS[field]);
      } else {
        expect(element.hasAttribute("aria-invalid")).toBe(false);
        expect(ids, `${field} describedby`).toHaveLength(1);
      }
    }
    // Exactly one inline error per failing field, and no notice.
    expect(renderedErrors(ui)).toHaveLength(invalid.length);
    expect(ui.status.textContent).toBe("");
    expect(document.activeElement).toBe(ui.fields[invalid[0]]);
  });
});

describe("Contact_Form: valid input", () => {
  it("shows only the demonstration notice, with working WhatsApp and email links", () => {
    const ui = setup();
    fill(ui, { name: `  ${VALID.name} `, email: ` ${VALID.email}\n`, message: ` ${VALID.message}  ` });
    fireEvent.click(ui.check);
    expect(spies.safeParse).toHaveBeenCalledTimes(1);

    const notice = ui.status.textContent ?? "";
    expect(notice).toContain("This is a demonstration.");
    expect(notice).toContain("No message has been sent, received or stored.");
    for (const word of DELIVERY_WORDS) expect(notice.toLowerCase()).not.toContain(word);

    const statusScope = within(ui.status);
    const whatsapp = statusScope.getByRole("link", { name: "WhatsApp (opens in a new tab)" });
    expect(whatsapp.getAttribute("href")).toBe(WHATSAPP_URL);
    expect(whatsapp.getAttribute("target")).toBe("_blank");
    expect(whatsapp.getAttribute("rel")).toBe("noopener noreferrer");
    const email = statusScope.getByRole("link", { name: "email" });
    expect(email.getAttribute("href")).toBe(MAILTO);
    expect(email.hasAttribute("target")).toBe(false);

    expect(invalidFields(ui)).toEqual([]);
    expect(renderedErrors(ui)).toEqual([]);
    // Trimmed values are never written back into the inputs.
    expect(ui.fields.name.value).toBe(`  ${VALID.name} `);
  });
});

describe("Contact_Form: Clear", () => {
  it("discards values and errors, and focus stays on Clear", () => {
    const ui = setup();
    fill(ui, { name: "", email: "a", message: "short" });
    fireEvent.click(ui.check);
    expect(invalidFields(ui)).toEqual(["name", "email", "message"]);

    ui.clear.focus();
    fireEvent.click(ui.clear);

    for (const field of FIELD_ORDER) expect(ui.fields[field].value).toBe("");
    expectNoValidationOutput(ui);
    expect(renderedErrors(ui)).toEqual([]);
    expect(document.activeElement).toBe(ui.clear);
  });

  it("discards the demonstration notice, and focus stays on Clear", () => {
    const ui = setup();
    fill(ui, VALID);
    fireEvent.click(ui.check);
    expect(ui.status.textContent).toContain("This is a demonstration.");

    ui.clear.focus();
    fireEvent.click(ui.clear);

    for (const field of FIELD_ORDER) expect(ui.fields[field].value).toBe("");
    expectNoValidationOutput(ui);
    expect(document.activeElement).toBe(ui.clear);
  });
});

describe("Contact_Form: no side effects across every trigger", () => {
  it("click, Enter in Name, Enter in Email, Enter in Message and Clear, with invalid and then valid values", () => {
    const ui = setup();
    const runAllTriggers = () => {
      fireEvent.click(ui.check);
      fireEvent.keyDown(ui.fields.name, { key: "Enter", code: "Enter" });
      fireEvent.keyDown(ui.fields.email, { key: "Enter", code: "Enter" });
      fireEvent.keyDown(ui.fields.message, { key: "Enter", code: "Enter" });
    };

    fill(ui, { name: "", email: "a", message: "short" });
    runAllTriggers();
    expect(invalidFields(ui)).toEqual(["name", "email", "message"]);
    fireEvent.click(ui.clear);

    fill(ui, VALID);
    runAllTriggers();
    expect(ui.status.textContent).toContain("This is a demonstration.");
    fireEvent.click(ui.clear);

    // Three validations per pass (button, Enter in Name, Enter in Email); Enter in Message never validates.
    expect(spies.safeParse).toHaveBeenCalledTimes(6);
    expectNoSideEffects();
  });
});
