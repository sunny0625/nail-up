import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it, vi, type MockInstance } from "vitest";
import { ContactPageContent } from "@/components/contact/contact-page-content";

/*
 * Contact_Form property tests (Feature Spec 03; design: Correctness
 * Properties). Task 17.12 adds Property 26. Tasks 17.13 to 17.15 add
 * Properties 27, 33 and 34 to this file.
 *
 * Setup for every case: a fresh plain RTL render of the Contact page content,
 * so the hydration gate is true and the group is named by the real heading.
 *
 * Independence: each field value is built to be valid or invalid by the rule
 * of Requirement 8.11 (trim first, then bound), and each invalid value carries
 * the error message it must produce as generated metadata. Nothing expected is
 * read from ContactFormSchema or from the component. Property 25
 * (tests/contact-form-schema.test.ts) shows that these constructions agree with
 * the schema.
 *
 * Focus is observed as `document.activeElement` in jsdom; real-browser focus
 * and screen-reader output are checked in Manual QA 7 (task 21.3).
 */

type Field = "name" | "email" | "message";
const FIELD_ORDER: readonly Field[] = ["name", "email", "message"];
const FIELD_NAMES: Record<Field, string> = { name: "Name Required", email: "Email Required", message: "Message Required" };
const GROUP_NAME = "Message form (demonstration)";

/** Approved hint text (the first aria-describedby target of each field). */
const HINTS: Record<Field, string> = {
  name: "Enter your name.",
  email: "Enter your email address.",
  message: "10 to 2,000 characters; spaces at the start and end are ignored.",
};

/** Approved error messages (design: ContactFormSchema), used as generator metadata only. */
const MESSAGES = {
  nameRequired: "Enter your name.",
  nameTooLong: "Name must be 100 characters or fewer.",
  emailInvalid: "Enter a valid email address.",
  messageTooShort: "Message must be at least 10 characters.",
  messageTooLong: "Message must be 2,000 characters or fewer.",
} as const;

/** A generated field value: valid, or invalid with the exact error message it must produce. */
type FieldValue = Readonly<{ value: string; error?: string }>;
type Trigger = "click" | "enter-name" | "enter-email";
type Case = Readonly<{ invalid: readonly Field[]; trigger: Trigger; values: Readonly<Record<Field, FieldValue>> }>;

/* ---------- Generators (valid or invalid by construction, Requirement 8.11) ---------- */

/** Whitespace that String.prototype.trim removes, ASCII and Unicode. */
const WHITESPACE = [" ", "\t", "\n", "\r", "\u00a0", "\u2003", "\u3000", "\ufeff"] as const;
const paddingArb = fc.string({ unit: fc.constantFrom(...WHITESPACE), maxLength: 3 });

/** Single UTF-16 code unit characters that are not whitespace. */
const EDGE_CHARS = ["a", "Z", "7", "\u00e9", "!", "-", "'", "."] as const;
const edgeCharArb = fc.constantFrom(...EDGE_CHARS);
const innerCharArb = fc.constantFrom(...EDGE_CHARS, " ");

/** Text whose trimmed length is exactly `length`: non-whitespace ends around an interior that may hold spaces. */
function textOfTrimmedLength(length: number): Arbitrary<string> {
  if (length === 0) return fc.constant("");
  if (length === 1) return edgeCharArb;
  return fc
    .tuple(edgeCharArb, fc.string({ unit: innerCharArb, minLength: length - 2, maxLength: length - 2 }), edgeCharArb)
    .map(([first, middle, last]) => `${first}${middle}${last}`);
}

/** Padded text with a trimmed length in [min, max]. */
function paddedText(min: number, max: number): Arbitrary<string> {
  return fc
    .integer({ min, max })
    .chain(textOfTrimmedLength)
    .chain((core) => fc.tuple(paddingArb, paddingArb).map(([start, end]) => `${start}${core}${end}`));
}

function valid(text: Arbitrary<string>): Arbitrary<FieldValue> {
  return text.map((value) => ({ value }));
}

function invalid(text: Arbitrary<string>, error: string): Arbitrary<FieldValue> {
  return text.map((value) => ({ value, error }));
}

const nameArb: Record<"valid" | "invalid", Arbitrary<FieldValue>> = {
  valid: valid(paddedText(1, 100)),
  invalid: fc.oneof(
    invalid(paddedText(0, 0), MESSAGES.nameRequired), // empty or whitespace only
    invalid(paddedText(101, 150), MESSAGES.nameTooLong),
  ),
};

/*
 * Valid emails, built strictly inside the pattern of the installed Zod 4.6.7
 * default email check (the same principle as Property 25): dot-separated local
 * segments of letters, digits, "_", "+" and "-", "@", one or two alphanumeric
 * domain labels, and a letters-only top-level domain of 2 to 6 characters.
 */
const ALNUM = "abcxyzABCXYZ0189".split("");
const localPartArb = fc
  .array(fc.string({ unit: fc.constantFrom(...ALNUM, "_", "+", "-"), minLength: 1, maxLength: 8 }), {
    minLength: 1,
    maxLength: 3,
  })
  .map((segments) => segments.join("."));
const domainArb = fc
  .array(fc.string({ unit: fc.constantFrom(...ALNUM), minLength: 1, maxLength: 8 }), { minLength: 1, maxLength: 2 })
  .map((labels) => labels.join("."));
const topLevelDomainArb = fc.string({
  unit: fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz".split("")),
  minLength: 2,
  maxLength: 6,
});
const validEmailArb = fc
  .tuple(paddingArb, localPartArb, domainArb, topLevelDomainArb, paddingArb)
  .map(([start, local, domain, tld, end]) => `${start}${local}@${domain}.${tld}${end}`);

/** The design's fixed list of known-invalid emails (Property 25), padded. */
const INVALID_EMAILS = ["", "a", "a@", "@b.com", "a b@c.com"] as const;
const invalidEmailArb = fc
  .tuple(paddingArb, fc.constantFrom(...INVALID_EMAILS), paddingArb)
  .map(([start, core, end]) => `${start}${core}${end}`);

const emailArb: Record<"valid" | "invalid", Arbitrary<FieldValue>> = {
  valid: valid(validEmailArb),
  invalid: invalid(invalidEmailArb, MESSAGES.emailInvalid),
};

const messageArb: Record<"valid" | "invalid", Arbitrary<FieldValue>> = {
  valid: valid(paddedText(10, 2000)),
  invalid: fc.oneof(
    invalid(paddedText(0, 9), MESSAGES.messageTooShort), // includes empty and whitespace only
    invalid(paddedText(2001, 2100), MESSAGES.messageTooLong),
  ),
};

const FIELD_ARBS: Record<Field, Record<"valid" | "invalid", Arbitrary<FieldValue>>> = {
  name: nameArb,
  email: emailArb,
  message: messageArb,
};

/** One of the seven non-empty invalid-field subsets (field order preserved), a trigger, and matching values. */
const caseArb: Arbitrary<Case> = fc
  .record({
    invalid: fc.subarray([...FIELD_ORDER], { minLength: 1 }),
    trigger: fc.constantFrom<Trigger>("click", "enter-name", "enter-email"),
  })
  .chain(({ invalid: invalidFields, trigger }) =>
    fc
      .record({
        name: FIELD_ARBS.name[invalidFields.includes("name") ? "invalid" : "valid"],
        email: FIELD_ARBS.email[invalidFields.includes("email") ? "invalid" : "valid"],
        message: FIELD_ARBS.message[invalidFields.includes("message") ? "invalid" : "valid"],
      })
      .map((values) => ({ invalid: invalidFields, trigger, values })),
  );

/* ---------- Shared check ---------- */

function describedByIds(element: Element): string[] {
  return (element.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
}

/**
 * Renders a fresh Contact page, enters the case's values, focuses the control
 * the visitor would be on, runs the trigger, and checks the result against the
 * reference: exactly the generated invalid fields are marked and described by
 * their expected error, and focus is on the first of them.
 */
function checkCase({ invalid: invalidFields, trigger, values }: Case) {
  render(<ContactPageContent />);
  try {
    const group = within(screen.getByRole("group", { name: GROUP_NAME }));
    const fields: Record<Field, HTMLElement> = {
      name: group.getByRole("textbox", { name: FIELD_NAMES.name }),
      email: group.getByRole("textbox", { name: FIELD_NAMES.email }),
      message: group.getByRole("textbox", { name: FIELD_NAMES.message }),
    };
    for (const field of FIELD_ORDER) fireEvent.change(fields[field], { target: { value: values[field].value } });

    if (trigger === "click") {
      const check = group.getByRole("button", { name: "Check message" });
      check.focus();
      fireEvent.click(check);
    } else {
      const field = trigger === "enter-name" ? fields.name : fields.email;
      field.focus();
      fireEvent.keyDown(field, { key: "Enter", code: "Enter" });
    }

    // Reference predicate: only the generated data.
    const expectedFocus = FIELD_ORDER.find((field) => invalidFields.includes(field));
    for (const field of FIELD_ORDER) {
      const element = fields[field];
      const ids = describedByIds(element);
      expect(document.getElementById(ids[0])?.textContent, `${field} hint`).toBe(HINTS[field]);
      if (invalidFields.includes(field)) {
        expect(element.getAttribute("aria-invalid"), `${field} aria-invalid`).toBe("true");
        expect(ids, `${field} aria-describedby`).toHaveLength(2);
        const error = document.getElementById(ids[1]);
        expect(error, `${field} error element`).not.toBeNull();
        expect(error?.isConnected, `${field} error rendered`).toBe(true);
        expect(error?.textContent, `${field} error text`).toBe(values[field].error);
      } else {
        expect(element.getAttribute("aria-invalid"), `${field} aria-invalid`).not.toBe("true");
        expect(ids, `${field} aria-describedby`).toHaveLength(1);
      }
    }
    expect(expectedFocus).toBeDefined();
    expect(document.activeElement, "focused field").toBe(fields[expectedFocus as Field]);
  } finally {
    cleanup();
  }
}

/* ---------- Property 26 ---------- */

describe("Contact_Form properties", () => {
  // Feature: nail-up-public-pages, Property 26: First-invalid-field focus and ARIA association match the invalid-field combination
  it("Property 26: aria-invalid, aria-describedby and focus match exactly the generated invalid fields, for every trigger", () => {
    fc.assert(fc.property(caseArb, checkCase), { numRuns: 100 });
  }, 15_000);
});

/* ---------- Deterministic coverage of all 21 subset × trigger combinations ---------- */

const SUBSETS: readonly (readonly Field[])[] = [
  ["name"],
  ["email"],
  ["message"],
  ["name", "email"],
  ["name", "message"],
  ["email", "message"],
  ["name", "email", "message"],
];
const TRIGGERS: readonly Trigger[] = ["click", "enter-name", "enter-email"];

const FIXED_VALID: Record<Field, FieldValue> = {
  name: { value: "Fixture Name" },
  email: { value: "fixture@example.com" },
  message: { value: "A fixture message." },
};
const FIXED_INVALID: Record<Field, FieldValue> = {
  name: { value: "   ", error: MESSAGES.nameRequired },
  email: { value: "a@", error: MESSAGES.emailInvalid },
  message: { value: "short", error: MESSAGES.messageTooShort },
};

const FIXED_CASES: Case[] = SUBSETS.flatMap((subset) =>
  TRIGGERS.map((trigger) => ({
    invalid: subset,
    trigger,
    values: {
      name: subset.includes("name") ? FIXED_INVALID.name : FIXED_VALID.name,
      email: subset.includes("email") ? FIXED_INVALID.email : FIXED_VALID.email,
      message: subset.includes("message") ? FIXED_INVALID.message : FIXED_VALID.message,
    },
  })),
);

describe("Contact_Form: every invalid-field subset with every trigger (deterministic, Property 26 cases)", () => {
  it("covers all 7 non-empty subsets × 3 triggers", () => {
    expect(FIXED_CASES).toHaveLength(21);
    expect(new Set(FIXED_CASES.map((c) => `${c.invalid.join("+")}/${c.trigger}`)).size).toBe(21);
  });

  it.each(FIXED_CASES.map((c) => [c.invalid.join(" + "), c.trigger, c] as const))(
    "invalid %s, trigger %s",
    (_subset, _trigger, fixedCase) => {
      checkCase(fixedCase);
    },
  );
});

/* ====================================================================== */
/* Property 27: no network, storage, console, navigation or telemetry side effects */
/* ====================================================================== */

/*
 * Scope (design: Property 27). This asserts what jsdom can observe: zero calls
 * through the spied JavaScript APIs, no `submit` event, an unchanged URL, and
 * no form, submit control or hidden control in the DOM. jsdom does not model
 * real networking, form navigation or CSP, so a pass is not proof of
 * real-browser network behaviour; that is Manual QA 7(c) (task 21.3).
 *
 * jsdom 31.0.1 has no `navigator.sendBeacon` and no `indexedDB`, so a
 * recording stub is installed for each case and removed afterwards; a real
 * function, if present, is spied on instead. `fetch` is Node's global `fetch`.
 */

type SideEffectTrigger = "click" | "enter-name" | "enter-email" | "enter-message" | "clear";
const SIDE_EFFECT_TRIGGERS: readonly SideEffectTrigger[] = ["click", "enter-name", "enter-email", "enter-message", "clear"];
type SideEffectCase = Readonly<{ trigger: SideEffectTrigger; values: Readonly<Record<Field, FieldValue>> }>;

type Observers = Readonly<{
  calls: Readonly<Record<string, MockInstance>>;
  submitEvents: readonly Event[];
  hrefBefore: string;
  restore: () => void;
}>;

/**
 * Installs every observer: the side-effect spies and stubs, a capture-phase
 * `submit` listener on `document`, and the current URL. `restore` undoes all
 * of it and is safe to call even if installation stopped part-way.
 */
function installObservers(): Observers {
  const undo: (() => void)[] = [];
  const restore = () => {
    for (const step of undo.reverse()) step();
  };
  try {
    const submitEvents: Event[] = [];
    const onSubmit = (event: Event) => submitEvents.push(event);
    document.addEventListener("submit", onSubmit, true);
    undo.push(() => document.removeEventListener("submit", onSubmit, true));

    const spy = <T extends MockInstance>(created: T): T => {
      undo.push(() => created.mockRestore());
      return created;
    };

    let sendBeacon: MockInstance;
    if (typeof navigator.sendBeacon === "function") {
      sendBeacon = spy(vi.spyOn(navigator, "sendBeacon"));
    } else {
      sendBeacon = vi.fn(() => true);
      Object.defineProperty(navigator, "sendBeacon", { value: sendBeacon, configurable: true, writable: true });
      undo.push(() => Reflect.deleteProperty(navigator, "sendBeacon"));
    }

    let indexedDBOpen: MockInstance;
    if (typeof window.indexedDB?.open === "function") {
      indexedDBOpen = spy(vi.spyOn(window.indexedDB, "open"));
    } else {
      indexedDBOpen = vi.fn();
      Object.defineProperty(window, "indexedDB", { value: { open: indexedDBOpen }, configurable: true, writable: true });
      undo.push(() => Reflect.deleteProperty(window, "indexedDB"));
    }

    const calls: Record<string, MockInstance> = {
      fetch: spy(vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network access is not allowed in this test."))),
      "XMLHttpRequest.open": spy(vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(() => {})),
      "XMLHttpRequest.send": spy(vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(() => {})),
      "navigator.sendBeacon": sendBeacon,
      "console.log": spy(vi.spyOn(console, "log")),
      "console.info": spy(vi.spyOn(console, "info")),
      "console.warn": spy(vi.spyOn(console, "warn")),
      "console.error": spy(vi.spyOn(console, "error")),
      "console.debug": spy(vi.spyOn(console, "debug")),
      "Storage.setItem (localStorage and sessionStorage)": spy(vi.spyOn(Storage.prototype, "setItem")),
      "document.cookie setter": spy(vi.spyOn(Document.prototype, "cookie", "set")),
      "indexedDB.open": indexedDBOpen,
    };

    return { calls, submitEvents, hrefBefore: window.location.href, restore };
  } catch (error) {
    restore();
    throw error;
  }
}

const CONTROL_SELECTOR = "input, textarea, select, button";

/** The expected outcome is the same constant for every input: nothing happened, and no form or hidden control exists. */
function expectNoSideEffects(observers: Observers) {
  for (const [label, mock] of Object.entries(observers.calls)) expect(mock, label).not.toHaveBeenCalled();
  expect(observers.submitEvents, "submit events reaching document").toEqual([]);
  expect(window.location.href, "window.location.href").toBe(observers.hrefBefore);

  expect(document.querySelector("form"), "form element").toBeNull();
  expect(document.querySelector('[type="submit"]'), "submit control").toBeNull();
  expect(document.querySelector('input[type="hidden"]'), "hidden input").toBeNull();
  // The same ancestor checks as tests/contact-form-ssr.test.tsx: no control sits inside
  // an element with `hidden`, `aria-hidden="true"` or `display: none`.
  for (const control of document.querySelectorAll(CONTROL_SELECTOR)) {
    for (let element: Element | null = control; element && element !== document.body; element = element.parentElement) {
      expect(element.hasAttribute("hidden"), `${element.tagName} has hidden`).toBe(false);
      expect(element.getAttribute("aria-hidden"), `${element.tagName} has aria-hidden`).not.toBe("true");
      expect(getComputedStyle(element).display, `${element.tagName} display`).not.toBe("none");
    }
  }
}

/**
 * Installs the observers before anything is rendered, renders a fresh Contact
 * page, enters the values, focuses the control the visitor would be on, runs
 * exactly one trigger, and asserts that nothing observable happened. Rendered
 * output, observers, listeners and stubs are removed in `finally`, so nothing
 * leaks between runs, also when an assertion fails.
 */
function runSideEffectCase({ trigger, values }: SideEffectCase) {
  const observers = installObservers();
  try {
    render(<ContactPageContent />);
    const group = within(screen.getByRole("group", { name: GROUP_NAME }));
    const fields: Record<Field, HTMLElement> = {
      name: group.getByRole("textbox", { name: FIELD_NAMES.name }),
      email: group.getByRole("textbox", { name: FIELD_NAMES.email }),
      message: group.getByRole("textbox", { name: FIELD_NAMES.message }),
    };
    for (const field of FIELD_ORDER) fireEvent.change(fields[field], { target: { value: values[field].value } });

    switch (trigger) {
      case "click": {
        const check = group.getByRole("button", { name: "Check message" });
        check.focus();
        fireEvent.click(check);
        break;
      }
      case "clear": {
        // Precondition: Clear acts on populated fields, so the interaction is meaningful.
        const populated = FIELD_ORDER.filter((field) => (fields[field] as HTMLInputElement).value !== "");
        expect(populated.length, "populated fields before Clear").toBeGreaterThan(0);
        const clear = group.getByRole("button", { name: "Clear" });
        clear.focus();
        fireEvent.click(clear);
        break;
      }
      default: {
        const field = trigger === "enter-name" ? fields.name : trigger === "enter-email" ? fields.email : fields.message;
        field.focus();
        fireEvent.keyDown(field, { key: "Enter", code: "Enter" });
      }
    }

    expectNoSideEffects(observers);
  } finally {
    try {
      cleanup();
    } finally {
      observers.restore();
    }
  }
}

/** Each field independently valid or invalid (all eight combinations), and one of the five triggers. */
const fieldValueArb = (field: Field): Arbitrary<FieldValue> =>
  fc.boolean().chain((isValid) => FIELD_ARBS[field][isValid ? "valid" : "invalid"]);

const sideEffectCaseArb: Arbitrary<SideEffectCase> = fc
  .record({
    trigger: fc.constantFrom(...SIDE_EFFECT_TRIGGERS),
    values: fc.record({ name: fieldValueArb("name"), email: fieldValueArb("email"), message: fieldValueArb("message") }),
  })
  // Clear is only meaningful with populated fields; the invalid generators can produce "".
  .filter(({ trigger, values }) => trigger !== "clear" || FIELD_ORDER.some((field) => values[field].value !== ""));

describe("Contact_Form properties: side effects", () => {
  // Feature: nail-up-public-pages, Property 27: Contact_Form never performs network, storage, console, navigation or telemetry side effects
  it("Property 27: no observed network, storage, console, navigation or submit side effect, and no form or hidden control, for any values and trigger", () => {
    fc.assert(fc.property(sideEffectCaseArb, runSideEffectCase), { numRuns: 100 });
  }, 15_000);
});

/* ---------- Deterministic Property 27 cases: every trigger with all-valid and all-invalid values ---------- */

const SIDE_EFFECT_VALID: Readonly<Record<Field, FieldValue>> = {
  name: { value: "Fixture Name" },
  email: { value: "fixture@example.com" },
  message: { value: "A fixture message." },
};
const SIDE_EFFECT_INVALID: Readonly<Record<Field, FieldValue>> = {
  name: { value: "   " },
  email: { value: "a b@c.com" },
  message: { value: "too short" },
};

const SIDE_EFFECT_FIXED_CASES = (["all valid", "all invalid"] as const).flatMap((label) =>
  SIDE_EFFECT_TRIGGERS.map((trigger) => ({
    label,
    trigger,
    values: label === "all valid" ? SIDE_EFFECT_VALID : SIDE_EFFECT_INVALID,
  })),
);

describe("Contact_Form: no side effects for every trigger (deterministic, Property 27 cases)", () => {
  it("covers all 5 triggers with all-valid and all-invalid values", () => {
    expect(SIDE_EFFECT_FIXED_CASES).toHaveLength(10);
    expect(new Set(SIDE_EFFECT_FIXED_CASES.map((c) => `${c.label}/${c.trigger}`)).size).toBe(10);
  });

  it.each(SIDE_EFFECT_FIXED_CASES.map((c) => [c.label, c.trigger, c] as const))("%s, trigger %s", (_label, _trigger, fixedCase) => {
    runSideEffectCase({ trigger: fixedCase.trigger, values: fixedCase.values });
  });
});

/* ====================================================================== */
/* Property 33: a valid check shows only the demonstration notice          */
/* ====================================================================== */

/*
 * Expected values are fixed literals from the approved copy and Requirements
 * 8.2, 8.3 and 8.13, never read from the component or ContactFormSchema. The
 * values come from the accepted Property 26 valid generators, which build
 * schema-accepted values by construction (Requirement 8.11; confirmed by
 * Property 25). "Working" links are checked through their attributes and
 * accessible names: jsdom cannot follow a link (Manual QA 7, task 21.3).
 */

const NOTICE_TEXT =
  "This is a demonstration. No message has been sent, received or stored. To reach Nail Up, use WhatsApp or email.";
const NEGATED_SENTENCE = "No message has been sent, received or stored.";
const NOTICE_WHATSAPP_URL = "https://wa.me/16473347600";
const NOTICE_MAILTO = "mailto:prabhvirdi3011@gmail.com";
const DELIVERY_WORDS = ["submitted", "success", "confirmation"] as const;
const NEGATED_WORDS = /\b(?:sent|received|stored)\b/i;

type ValidCase = Readonly<{ trigger: Trigger; values: Readonly<Record<Field, FieldValue>> }>;
/**
 * Renders a fresh Contact page, enters valid values, focuses the control the
 * visitor would be on, runs the trigger, and checks that only the fixed
 * demonstration notice appears. Rendered output is removed in `finally`.
 */
function checkValidCase({ trigger, values }: ValidCase) {
  render(<ContactPageContent />);
  try {
    const group = within(screen.getByRole("group", { name: GROUP_NAME }));
    const fields: Record<Field, HTMLElement> = {
      name: group.getByRole("textbox", { name: FIELD_NAMES.name }),
      email: group.getByRole("textbox", { name: FIELD_NAMES.email }),
      message: group.getByRole("textbox", { name: FIELD_NAMES.message }),
    };
    for (const field of FIELD_ORDER) fireEvent.change(fields[field], { target: { value: values[field].value } });

    if (trigger === "click") {
      const check = group.getByRole("button", { name: "Check message" });
      check.focus();
      fireEvent.click(check);
    } else {
      const field = trigger === "enter-name" ? fields.name : fields.email;
      field.focus();
      fireEvent.keyDown(field, { key: "Enter", code: "Enter" });
    }

    // The notice: a role="status" live region with exactly the approved text.
    const notice = group.getByRole("status");
    const text = notice.textContent ?? "";
    expect(text, "notice text").toBe(NOTICE_TEXT);

    // Working WhatsApp and email links inside the notice.
    const noticeScope = within(notice);
    const whatsapp = noticeScope.getByRole("link", { name: "WhatsApp (opens in a new tab)" });
    expect(whatsapp.getAttribute("href")).toBe(NOTICE_WHATSAPP_URL);
    expect(whatsapp.getAttribute("target")).toBe("_blank");
    expect(whatsapp.getAttribute("rel")).toBe("noopener noreferrer");
    const email = noticeScope.getByRole("link", { name: "email" });
    expect(email.getAttribute("href")).toBe(NOTICE_MAILTO);
    expect(email.hasAttribute("target")).toBe(false);

    // No delivery wording, and "sent", "received" and "stored" only inside the negated sentence.
    for (const word of DELIVERY_WORDS) expect(text.toLowerCase(), `notice contains "${word}"`).not.toContain(word);
    expect(text.split(NEGATED_SENTENCE), "negated sentence occurs once").toHaveLength(2);
    expect(text.replace(NEGATED_SENTENCE, ""), "sent/received/stored outside the negated sentence").not.toMatch(
      NEGATED_WORDS,
    );

    // No inline error: no field is invalid and each is described by its hint only.
    for (const field of FIELD_ORDER) {
      const element = fields[field];
      expect(element.getAttribute("aria-invalid"), `${field} aria-invalid`).not.toBe("true");
      const ids = describedByIds(element);
      expect(ids, `${field} aria-describedby`).toHaveLength(1);
      expect(document.getElementById(ids[0])?.textContent, `${field} hint`).toBe(HINTS[field]);
    }
  } finally {
    cleanup();
  }
}
/** All three fields valid (padded values included), and one of the three validation triggers. */
const validCaseArb: Arbitrary<ValidCase> = fc.record({
  trigger: fc.constantFrom<Trigger>("click", "enter-name", "enter-email"),
  values: fc.record({ name: FIELD_ARBS.name.valid, email: FIELD_ARBS.email.valid, message: FIELD_ARBS.message.valid }),
});

describe("Contact_Form properties: valid check", () => {
  // Feature: nail-up-public-pages, Property 33: Valid check shows only the demonstration notice
  it("Property 33: any schema-accepted values, by any validation trigger, show only the fixed demonstration notice", () => {
    fc.assert(fc.property(validCaseArb, checkValidCase), { numRuns: 100 });
  }, 15_000);
});

/* ---------- Deterministic Property 33 cases: every trigger with plain and padded valid values ---------- */

const VALID_PLAIN: Readonly<Record<Field, FieldValue>> = {
  name: { value: "Fixture Name" },
  email: { value: "fixture@example.com" },
  message: { value: "A fixture message." },
};
const VALID_PADDED: Readonly<Record<Field, FieldValue>> = {
  name: { value: "  Fixture Name\t" },
  email: { value: " fixture@example.com\n" },
  message: { value: "\u00a0A fixture message.  " },
};

const VALID_FIXED_CASES = (["plain", "padded"] as const).flatMap((label) =>
  (["click", "enter-name", "enter-email"] as const).map((trigger) => ({
    label,
    trigger,
    values: label === "plain" ? VALID_PLAIN : VALID_PADDED,
  })),
);

describe("Contact_Form: valid check for every trigger (deterministic, Property 33 cases)", () => {
  it("covers all 3 triggers with plain and padded valid values", () => {
    expect(VALID_FIXED_CASES).toHaveLength(6);
    expect(new Set(VALID_FIXED_CASES.map((c) => `${c.label}/${c.trigger}`)).size).toBe(6);
  });

  it.each(VALID_FIXED_CASES.map((c) => [c.label, c.trigger, c] as const))("%s valid values, trigger %s", (_label, _trigger, fixedCase) => {
    checkValidCase({ trigger: fixedCase.trigger, values: fixedCase.values });
  });
});

/* ====================================================================== */
/* Property 34: Enter in Name or Email validates iff it is a non-composing Enter */
/* ====================================================================== */

/*
 * The reference rule is Requirement 8.22 as stated in the property, not read
 * from the component: validation runs iff the target is Name or Email, the key
 * is Enter, the event is not composing and keyCode is not 229, whatever the
 * modifiers. Invocation is observed only through validation output (approved):
 * the invalid-field set for invalid values (from the generators' error tags),
 * or the fixed notice for valid values. Events are synthetic `fireEvent`
 * keydowns in jsdom; real keyboards and IMEs are Manual QA 7 (task 21.3).
 */

type KeyCase = Readonly<{
  target: Field;
  key: string;
  keyCode: number;
  isComposing: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  values: Readonly<Record<Field, FieldValue>>;
}>;

/** The independent reference predicate (Requirement 8.22). */
function referenceInvokes({ target, key, isComposing, keyCode }: KeyCase): boolean {
  return target !== "message" && key === "Enter" && !isComposing && keyCode !== 229;
}

const OTHER_KEYS = ["a", " ", "Tab", "Escape", "Process", "ArrowDown", "Backspace"] as const;
/** Name and Email: Enter (weighted so invoking cases are common) or another key. */
const singleLineKeyArb = fc.oneof(
  { weight: 3, arbitrary: fc.constant("Enter") },
  { weight: 2, arbitrary: fc.constantFrom<string>(...OTHER_KEYS) },
);
/** 13 and 229 always reachable, plus any other value. */
const keyCodeArb = fc.oneof(fc.constantFrom(13, 229), fc.integer({ min: 0, max: 255 }));
/** Any target; Message always receives Enter. Flags and each modifier vary independently; values valid or invalid. */
const keyCaseArb: Arbitrary<KeyCase> = fc.constantFrom<Field>("name", "email", "message").chain((target) =>
  fc.record({
    target: fc.constant(target),
    key: target === "message" ? fc.constant("Enter") : singleLineKeyArb,
    keyCode: keyCodeArb,
    isComposing: fc.boolean(),
    shiftKey: fc.boolean(),
    ctrlKey: fc.boolean(),
    altKey: fc.boolean(),
    metaKey: fc.boolean(),
    values: fc.record({ name: fieldValueArb("name"), email: fieldValueArb("email"), message: fieldValueArb("message") }),
  }),
);

/**
 * Renders a fresh Contact page, enters the values, focuses the target and
 * dispatches exactly one keydown. Checks default prevention and validation
 * output against the reference predicate. Rendered output is removed in `finally`.
 */
function checkKeyCase(keyCase: KeyCase) {
  const { target, key, keyCode, isComposing, shiftKey, ctrlKey, altKey, metaKey, values } = keyCase;
  render(<ContactPageContent />);
  try {
    const group = within(screen.getByRole("group", { name: GROUP_NAME }));
    const fields: Record<Field, HTMLElement> = {
      name: group.getByRole("textbox", { name: FIELD_NAMES.name }),
      email: group.getByRole("textbox", { name: FIELD_NAMES.email }),
      message: group.getByRole("textbox", { name: FIELD_NAMES.message }),
    };
    for (const field of FIELD_ORDER) fireEvent.change(fields[field], { target: { value: values[field].value } });

    fields[target].focus();
    const notPrevented = fireEvent.keyDown(fields[target], {
      key,
      keyCode,
      isComposing,
      shiftKey,
      ctrlKey,
      altKey,
      metaKey,
    });

    const invokes = referenceInvokes(keyCase);
    expect(notPrevented, "keydown not default-prevented").toBe(!invokes);

    const status = group.getByRole("status");
    const markedInvalid = FIELD_ORDER.filter((field) => fields[field].getAttribute("aria-invalid") === "true");
    // The generated invalid set comes from the generators' error tags, not from the component.
    const generatedInvalid = FIELD_ORDER.filter((field) => values[field].error !== undefined);

    if (invokes && generatedInvalid.length > 0) {
      expect(markedInvalid, "aria-invalid fields").toEqual(generatedInvalid);
      expect(status.textContent, "notice").toBe("");
    } else if (invokes) {
      expect(status.textContent, "notice").toBe(NOTICE_TEXT);
      expect(markedInvalid, "aria-invalid fields").toEqual([]);
    } else {
      // No validation output at all.
      expect(markedInvalid, "aria-invalid fields").toEqual([]);
      for (const field of FIELD_ORDER) {
        const ids = describedByIds(fields[field]);
        expect(ids, `${field} aria-describedby`).toHaveLength(1);
        expect(document.getElementById(ids[0])?.textContent, `${field} hint`).toBe(HINTS[field]);
      }
      expect(status.textContent, "notice").toBe("");
    }
  } finally {
    cleanup();
  }
}

describe("Contact_Form properties: keyboard", () => {
  // Feature: nail-up-public-pages, Property 34: Enter in Name or Email invokes validation if and only if it is a non-composing Enter, with or without modifiers
  it("Property 34: a keydown validates and is default-prevented exactly for a non-composing Enter in Name or Email; never in Message", () => {
    fc.assert(fc.property(keyCaseArb, checkKeyCase), { numRuns: 100 });
  }, 15_000);
});
/* ---------- Deterministic Property 34 cases (the gaps not covered by tests/contact-form-interaction.test.tsx) ---------- */

const KEY_VALID: Readonly<Record<Field, FieldValue>> = {
  name: { value: "Fixture Name" },
  email: { value: "fixture@example.com" },
  message: { value: "A fixture message." },
};
const KEY_INVALID: Readonly<Record<Field, FieldValue>> = {
  name: { value: "   ", error: MESSAGES.nameRequired },
  email: { value: "a@", error: MESSAGES.emailInvalid },
  message: { value: "short", error: MESSAGES.messageTooShort },
};

const NO_FLAGS = { keyCode: 0, isComposing: false, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false };

const KEY_FIXED_CASES: readonly (Readonly<{ label: string; expectInvokes: boolean }> & KeyCase)[] = [
  { label: 'Name, "a"', expectInvokes: false, ...NO_FLAGS, target: "name", key: "a", values: KEY_INVALID },
  { label: 'Email, "Tab"', expectInvokes: false, ...NO_FLAGS, target: "email", key: "Tab", values: KEY_VALID },
  { label: 'Name, "Process", keyCode 229, composing', expectInvokes: false, ...NO_FLAGS, target: "name", key: "Process", keyCode: 229, isComposing: true, values: KEY_INVALID },
  { label: "Email, Enter, keyCode 13", expectInvokes: true, ...NO_FLAGS, target: "email", key: "Enter", keyCode: 13, values: KEY_VALID },
  { label: "Name, Enter, keyCode 65, Ctrl+Alt", expectInvokes: true, ...NO_FLAGS, target: "name", key: "Enter", keyCode: 65, ctrlKey: true, altKey: true, values: KEY_INVALID },
  { label: "Email, Enter, composing, Shift", expectInvokes: false, ...NO_FLAGS, target: "email", key: "Enter", isComposing: true, shiftKey: true, values: KEY_VALID },
  { label: "Message, Enter, composing", expectInvokes: false, ...NO_FLAGS, target: "message", key: "Enter", isComposing: true, values: KEY_INVALID },
  { label: "Message, Enter, keyCode 229", expectInvokes: false, ...NO_FLAGS, target: "message", key: "Enter", keyCode: 229, values: KEY_VALID },
  { label: "Message, Enter, keyCode 13, Meta", expectInvokes: false, ...NO_FLAGS, target: "message", key: "Enter", keyCode: 13, metaKey: true, values: KEY_INVALID },
];

describe("Contact_Form: keyboard conditions (deterministic, Property 34 cases)", () => {
  it("has nine distinct cases", () => {
    expect(new Set(KEY_FIXED_CASES.map((c) => c.label)).size).toBe(9);
  });

  it.each(KEY_FIXED_CASES.map((c) => [c.label, c] as const))("%s", (_label, fixedCase) => {
    // The case table and the reference predicate must agree before the component is checked.
    expect(referenceInvokes(fixedCase)).toBe(fixedCase.expectInvokes);
    checkKeyCase(fixedCase);
  });
});
