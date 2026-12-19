import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Source scan of the Contact_Form component (task 17.9; Requirements 8.16 to
 * 8.19, 8.21, 8.22, 8.24 and 12.7; design: "Sizing, forbidden constructs and
 * source scan").
 *
 * Scope: only components/contact/contact-form.tsx, read as raw text. Comments
 * are deliberately included (approved): a forbidden token is not allowed even
 * in a comment.
 *
 * This proves only what the file contains. It does not examine other files,
 * third-party code, the browser or extensions, and it is not evidence of
 * real-browser network or keyboard behaviour (Manual QA 7, task 21.3).
 */

const SCANNED_FILE = "components/contact/contact-form.tsx";
const source = readFileSync(resolve(process.cwd(), SCANNED_FILE), "utf8");

/** The forbidden-token list of task 17.4 and the design, verbatim (27 tokens). */
const FORBIDDEN_TOKENS = [
  "<form",
  'type="submit"',
  "onSubmit",
  "requestSubmit",
  ".submit(",
  "FormData",
  "action=",
  "method=",
  "formAction",
  "formMethod",
  "encType",
  "<dialog",
  'type="hidden"',
  "hidden=",
  "aria-hidden",
  "javascript:",
  "useActionState",
  "useFormStatus",
  '"use server"',
  "fetch(",
  "XMLHttpRequest",
  "sendBeacon",
  "console.",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "document.cookie",
] as const;

/** Every start index of `needle` in `haystack`. */
function indexesOf(haystack: string, needle: string): number[] {
  const found: number[] = [];
  for (let index = haystack.indexOf(needle); index !== -1; index = haystack.indexOf(needle, index + 1)) {
    found.push(index);
  }
  return found;
}

/** The text of a function body: from the first "{" after `signature` to its matching "}". */
function functionBody(signature: string): { start: number; end: number; text: string } {
  const signatureIndex = source.indexOf(signature);
  expect(signatureIndex, `${signature} not found`).toBeGreaterThanOrEqual(0);
  const start = source.indexOf("{", signatureIndex);
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return { start, end: index, text: source.slice(start, index + 1) };
  }
  throw new Error(`Unbalanced braces after ${signature}`);
}

/**
 * The JSX opening tag that contains `index`: from the nearest preceding "<"
 * followed by a tag name, up to the end of that tag ("/>" or ">").
 */
function openingTagAround(index: number): { name: string; text: string } {
  const before = source.slice(0, index);
  const tagStart = before.search(/<[a-zA-Z][\w.]*[^<]*$/);
  expect(tagStart, "no opening tag before the attribute").toBeGreaterThanOrEqual(0);
  const tagEnd = source.indexOf(">", index);
  const text = source.slice(tagStart, tagEnd + 1);
  const name = /^<([a-zA-Z][\w.]*)/.exec(text)?.[1] ?? "";
  return { name, text };
}

/** Every `<button` opening tag in the file, up to its first ">". */
function buttonOpeningTags(): string[] {
  return indexesOf(source, "<button").map((start) => source.slice(start, source.indexOf(">", start) + 1));
}

describe(`${SCANNED_FILE}: forbidden tokens (raw text, comments included)`, () => {
  it("scans a non-empty Client Component file", () => {
    expect(source.length).toBeGreaterThan(0);
    expect(source.startsWith('"use client";')).toBe(true);
  });

  it.each(FORBIDDEN_TOKENS)("contains no %s", (token) => {
    expect(indexesOf(source, token)).toEqual([]);
  });
});

describe(`${SCANNED_FILE}: keyboard handling`, () => {
  it("calls preventDefault() exactly once, inside the Enter-key handler, after the IME guard", () => {
    const calls = indexesOf(source, "preventDefault(");
    expect(calls).toHaveLength(1);

    const handler = functionBody("function handleSingleLineKeyDown(");
    const [call] = calls;
    expect(call).toBeGreaterThan(handler.start);
    expect(call).toBeLessThan(handler.end);

    const enterCheck = handler.text.indexOf('if (event.key !== "Enter") return;');
    const imeGuard = handler.text.indexOf("if (event.nativeEvent.isComposing || event.keyCode === 229) return;");
    const preventDefault = handler.text.indexOf("event.preventDefault();");
    expect(enterCheck).toBeGreaterThanOrEqual(0);
    expect(imeGuard).toBeGreaterThan(enterCheck);
    expect(preventDefault).toBeGreaterThan(imeGuard);
  });

  it("attaches onKeyDown only to the Name and Email inputs", () => {
    const attachments = indexesOf(source, "onKeyDown=").map(openingTagAround);
    expect(attachments).toHaveLength(2);
    for (const tag of attachments) expect(tag.name).toBe("input");
    expect(attachments[0].text).toContain("id={CONTACT_FIELDS.name.id}");
    expect(attachments[1].text).toContain("id={CONTACT_FIELDS.email.id}");
    for (const tag of attachments) expect(tag.text).toContain("onKeyDown={handleSingleLineKeyDown}");
  });

  it("puts no onKeyDown, onKeyUp or onKeyPress on either button", () => {
    const buttons = buttonOpeningTags();
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button).toContain('type="button"');
      expect(button).not.toMatch(/onKey(?:Down|Up|Press)/);
    }
  });
});
