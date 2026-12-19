"use client";

import { useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { useHydrated } from "@/components/public-pages/use-hydrated";
import { businessConfig } from "@/lib/config/business";
import { ContactFormSchema } from "@/lib/validation/contact-form";
import { EmailLink, WhatsAppLink } from "./contact-channels";

const { facts } = businessConfig;

/**
 * The id of the visible h2 "Message form (demonstration)" that names the group.
 * The heading itself is rendered by the page content (task 17.5).
 */
export const CONTACT_MESSAGE_HEADING_ID = "contact-message-heading";

/** The visible required-field marker (approved copy). */
export const REQUIRED_MARKER = "Required";

/** Visible label of the email link inside the fallback and the notice (approved copy). */
const EMAIL_LINK_LABEL = "email";

type FieldName = "name" | "email" | "message";
type Values = Record<FieldName, string>;
type Errors = Partial<Record<FieldName, string>>;
type Outcome = "idle" | "demo-notice";

/** The order used to pick the first invalid field to focus. Also the visual and Tab order. */
const FIELD_ORDER: readonly FieldName[] = ["name", "email", "message"];

/** Fixed literal element ids (approved), with the approved labels and hint text. */
export const CONTACT_FIELDS = {
  name: {
    id: "contact-name",
    hintId: "contact-name-hint",
    errorId: "contact-name-error",
    label: "Name",
    hint: "Enter your name.",
  },
  email: {
    id: "contact-email",
    hintId: "contact-email-hint",
    errorId: "contact-email-error",
    label: "Email",
    hint: "Enter your email address.",
  },
  message: {
    id: "contact-message",
    hintId: "contact-message-hint",
    errorId: "contact-message-error",
    label: "Message",
    hint: "10 to 2,000 characters; spaces at the start and end are ignored.",
  },
} as const satisfies Record<FieldName, Readonly<Record<"id" | "hintId" | "errorId" | "label" | "hint", string>>>;

const EMPTY_VALUES: Values = { name: "", email: "", message: "" };

const controlClass = "border-hairline min-h-11 w-full bg-cream px-sm py-xs";

function isFieldName(value: unknown): value is FieldName {
  return value === "name" || value === "email" || value === "message";
}

function FieldLabel({ field }: Readonly<{ field: FieldName }>) {
  return (
    <label htmlFor={CONTACT_FIELDS[field].id} className="flex flex-wrap items-baseline gap-x-sm">
      <span>{CONTACT_FIELDS[field].label}</span>{" "}
      <span className="editorial-label text-xs text-plum">{REQUIRED_MARKER}</span>
    </label>
  );
}

function FieldHint({ field }: Readonly<{ field: FieldName }>) {
  return (
    <p id={CONTACT_FIELDS[field].hintId} className="text-sm">
      {CONTACT_FIELDS[field].hint}
    </p>
  );
}

function FieldError({ field, message }: Readonly<{ field: FieldName; message: string | undefined }>) {
  if (message === undefined) return null;
  return (
    <p id={CONTACT_FIELDS[field].errorId} className="text-sm text-error">
      {message}
    </p>
  );
}

/**
 * The Contact_Form (Requirements 8.7, 8.10 to 8.19, 8.21 to 8.25, 10.7, 12.3,
 * 12.7 and 12.8; design: "Contact_Form Architecture"). A browser-only
 * demonstration: an accessible group of controls with two native buttons,
 * never an HTML form element, so there is no native sending or navigation
 * mechanism to invoke.
 *
 * - Before hydration (server HTML, the hydration render, JavaScript off) it
 *   renders only a static paragraph with the WhatsApp and email links, so no
 *   control is shown as usable. It renders no privacy link in either pass; the
 *   page content owns that link.
 * - After hydration it renders the group, named by the page heading. Values,
 *   errors and the outcome live only in React state; refs exist only to move
 *   focus. Nothing typed is sent anywhere, written to storage or logged.
 * - One validation function, `runValidation`, is called by the "Check message"
 *   button and by Enter in Name or Email.
 */
export function ContactForm() {
  const hydrated = useHydrated();
  const [values, setValues] = useState<Values>(EMPTY_VALUES);
  const [errors, setErrors] = useState<Errors>({});
  const [outcome, setOutcome] = useState<Outcome>("idle");
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  if (!hydrated) {
    return (
      <p>
        This demonstration needs JavaScript, and nothing typed into it is ever sent or stored. To reach {facts.name},
        message us on <WhatsAppLink /> or write by <EmailLink label={EMAIL_LINK_LABEL} />.
      </p>
    );
  }

  function focusField(field: FieldName) {
    const refs = { name: nameRef, email: emailRef, message: messageRef };
    refs[field].current?.focus();
  }

  function runValidation() {
    const result = ContactFormSchema.safeParse(values);
    if (!result.success) {
      const nextErrors: Errors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if (isFieldName(field) && nextErrors[field] === undefined) nextErrors[field] = issue.message;
      }
      setErrors(nextErrors);
      setOutcome("idle");
      const firstInvalid = FIELD_ORDER.find((field) => nextErrors[field] !== undefined);
      if (firstInvalid) focusField(firstInvalid);
      return;
    }
    setErrors({});
    setOutcome("demo-notice");
  }

  /** Editing resets the notice; inline errors stay until the next validation (approved). */
  function handleChange(field: FieldName) {
    return (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { value } = event.target;
      setValues((current) => ({ ...current, [field]: value }));
      setOutcome("idle");
    };
  }

  /** Attached to the Name and Email inputs only. The Message textarea keeps the native newline. */
  function handleSingleLineKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    // IME guard. keyCode 229 is the compatibility check documented by MDN ("keydown events
    // with IME"): isComposing can be false on the keydown that confirms a composition, for
    // example when compositionend fires before it, while keyCode is still 229. keyCode is
    // deprecated and is read here only for that documented check.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    // Defensive only: without a form element, Enter in a text input has no default navigation.
    event.preventDefault();
    runValidation();
  }

  /** Discards values, errors and the notice. Focus stays on the Clear button. */
  function handleClear() {
    setValues(EMPTY_VALUES);
    setErrors({});
    setOutcome("idle");
  }

  function describedBy(field: FieldName): string {
    const { hintId, errorId } = CONTACT_FIELDS[field];
    return errors[field] === undefined ? hintId : `${hintId} ${errorId}`;
  }

  return (
    <div role="group" aria-labelledby={CONTACT_MESSAGE_HEADING_ID} className="grid gap-md">
      <div className="grid gap-xs">
        <FieldLabel field="name" />
        <input
          ref={nameRef}
          id={CONTACT_FIELDS.name.id}
          type="text"
          autoComplete="name"
          aria-required="true"
          aria-invalid={errors.name === undefined ? undefined : "true"}
          aria-describedby={describedBy("name")}
          value={values.name}
          onChange={handleChange("name")}
          onKeyDown={handleSingleLineKeyDown}
          className={controlClass}
        />
        <FieldHint field="name" />
        <FieldError field="name" message={errors.name} />
      </div>

      <div className="grid gap-xs">
        <FieldLabel field="email" />
        <input
          ref={emailRef}
          id={CONTACT_FIELDS.email.id}
          type="email"
          autoComplete="email"
          aria-required="true"
          aria-invalid={errors.email === undefined ? undefined : "true"}
          aria-describedby={describedBy("email")}
          value={values.email}
          onChange={handleChange("email")}
          onKeyDown={handleSingleLineKeyDown}
          className={controlClass}
        />
        <FieldHint field="email" />
        <FieldError field="email" message={errors.email} />
      </div>

      <div className="grid gap-xs">
        <FieldLabel field="message" />
        <textarea
          ref={messageRef}
          id={CONTACT_FIELDS.message.id}
          rows={6}
          autoComplete="off"
          aria-required="true"
          aria-invalid={errors.message === undefined ? undefined : "true"}
          aria-describedby={describedBy("message")}
          value={values.message}
          onChange={handleChange("message")}
          className={controlClass}
        />
        <FieldHint field="message" />
        <FieldError field="message" message={errors.message} />
      </div>

      <div className="flex flex-wrap gap-sm">
        <button type="button" onClick={runValidation} className="button-primary min-h-11 min-w-11 text-sm">
          Check message
        </button>
        <button type="button" onClick={handleClear} className="button-secondary min-h-11 min-w-11 text-sm">
          Clear
        </button>
      </div>

      {/* Always rendered after hydration and empty until a valid check (approved), so the live region exists before its content changes. */}
      <div role="status">
        {outcome === "demo-notice" ? (
          <p className="border-hairline p-md">
            This is a demonstration. No message has been sent, received or stored. To reach {facts.name}, use{" "}
            <WhatsAppLink /> or <EmailLink label={EMAIL_LINK_LABEL} />.
          </p>
        ) : null}
      </div>
    </div>
  );
}
