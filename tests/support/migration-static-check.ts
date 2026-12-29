/*
 * Static_Migration_Check (nail-up-supabase-foundation, Task 16.1; Requirements
 * 1.8, 2.2, 2.3, 2.6, 2.7, 2.8, 2.11, 6.6, 9.4, 10.3, 11.3, 11.4, 11.5, 15.11).
 *
 * Pure checks over migration SQL text and `supabase/config.toml`, following the
 * user-approved Task 16.1 decision note in tasks.md, sections (a) to (h) and the
 * security amendment (i) of 2026-12-26 with its follow-up amendment (H, J, K,
 * L and M) of the same date. No database, no network, no dependency
 * beyond Node built-ins and the shared Tier 1 module.
 *
 * Diagnostics give the check, path, line and a fixed reason only. They never
 * contain SQL text, literal values, configuration values or secrets. Patterns
 * that resemble a credential-bearing database URL are assembled from
 * fragments (Req 24.23).
 */
import { lexTomlLine, nodeFsAccess, parseTomlKey, type FsAccess, type Violation } from "./tier1-scan";

const j = (...parts: string[]): string => parts.join("");

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

const SUPABASE_DIR = "supabase";
const MIGRATIONS_DIR = "supabase/migrations";
const CONFIG_TOML = "supabase/config.toml";

// ---------------------------------------------------------------------------
// SQL lexer (decision note (c); correction (i)(2))
// ---------------------------------------------------------------------------

/** `value` is decoded: `''` becomes `'`, and `E'...'` escape sequences are decoded. */
export type SqlLiteral = { index: number; value: string; escape: boolean };
export type SqlBody = { index: number; inner: string; innerIndex: number };
export type SqlProblem = { index: number; check: string; reason: string };

/**
 * `code` has the same length as the input. Comments and dollar-quoted bodies
 * are replaced by spaces, literal contents are replaced by spaces between their
 * quotes, and the quotes of a quoted identifier are replaced by spaces so its
 * name reads as a plain name. Line breaks are kept, so indexes map to lines.
 * `lineComments` holds the start index of every `--` comment.
 */
export type SqlLexResult = {
  code: string;
  literals: SqlLiteral[];
  bodies: SqlBody[];
  quotedIdentifiers: number[];
  lineComments: number[];
  problems: SqlProblem[];
};

const IDENT_CHAR = /[A-Za-z0-9_$]/;
const DOLLAR_TAG = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/;

function blank(text: string): string {
  return text.replace(/[^\n]/g, " ");
}

/** Decodes PostgreSQL escape-string sequences (`\b \f \n \r \t`, octal, `\x`, `\u`, `\U`, `\c`). */
export function decodeEscapeString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i] as string;
    if (c !== "\\" || i + 1 >= raw.length) {
      out += c;
      continue;
    }
    const d = raw[i + 1] as string;
    const simple: Record<string, string> = { b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
    if (simple[d] !== undefined) {
      out += simple[d];
      i += 1;
      continue;
    }
    const octal = /^[0-7]{1,3}/.exec(raw.slice(i + 1));
    if (octal) {
      out += String.fromCharCode(parseInt(octal[0], 8));
      i += octal[0].length;
      continue;
    }
    const forms: [string, RegExp][] = [
      ["x", /^[0-9A-Fa-f]{1,2}/],
      ["u", /^[0-9A-Fa-f]{4}/],
      ["U", /^[0-9A-Fa-f]{8}/],
    ];
    const form = forms.find(([letter]) => letter === d);
    if (form) {
      const hex = form[1].exec(raw.slice(i + 2));
      if (hex) {
        const code = parseInt(hex[0], 16);
        out += code <= 0x10ffff ? String.fromCodePoint(code) : "";
        i += 1 + hex[0].length;
        continue;
      }
    }
    out += d;
    i += 1;
  }
  return out;
}

export function lexSql(text: string): SqlLexResult {
  const out: string[] = [];
  const literals: SqlLiteral[] = [];
  const bodies: SqlBody[] = [];
  const quotedIdentifiers: number[] = [];
  const lineComments: number[] = [];
  const problems: SqlProblem[] = [];
  const unterminated = (index: number, what: string): void => {
    problems.push({ index, check: "unterminated-lexical-construct", reason: `unterminated ${what}` });
  };
  const n = text.length;
  let i = 0;

  while (i < n) {
    const c = text[i] as string;
    const next = text[i + 1];
    const prevIsIdent = i > 0 && IDENT_CHAR.test(text[i - 1] as string);

    if (c === "-" && next === "-") {
      let end = text.indexOf("\n", i);
      if (end === -1) end = n;
      lineComments.push(i);
      out.push(blank(text.slice(i, end)));
      i = end;
      continue;
    }

    if (c === "/" && next === "*") {
      let depth = 1;
      let k = i + 2;
      while (k < n && depth > 0) {
        if (text[k] === "/" && text[k + 1] === "*") {
          depth++;
          k += 2;
        } else if (text[k] === "*" && text[k + 1] === "/") {
          depth--;
          k += 2;
        } else {
          k++;
        }
      }
      if (depth > 0) {
        unterminated(i, "block comment");
        out.push(blank(text.slice(i)));
        break;
      }
      out.push(blank(text.slice(i, k)));
      i = k;
      continue;
    }

    if ((c === "U" || c === "u") && next === "&" && (text[i + 2] === "'" || text[i + 2] === '"') && !prevIsIdent) {
      problems.push({ index: i, check: "unsupported-lexical-construct", reason: "Unicode-escaped literal or identifier is not supported" });
      out.push(c, "&");
      i += 2;
      continue;
    }

    if (c === "'") {
      const before = text[i - 1];
      const escape = (before === "E" || before === "e") && !(i > 1 && IDENT_CHAR.test(text[i - 2] as string));
      let k = i + 1;
      let value = "";
      let closed = false;
      while (k < n) {
        const d = text[k] as string;
        if (escape && d === "\\") {
          value += text.slice(k, k + 2);
          k += 2;
          continue;
        }
        if (d === "'") {
          if (text[k + 1] === "'") {
            value += escape ? "\\'" : "'";
            k += 2;
            continue;
          }
          closed = true;
          k++;
          break;
        }
        value += d;
        k++;
      }
      if (!closed) {
        unterminated(i, "string literal");
        out.push(blank(text.slice(i)));
        break;
      }
      literals.push({ index: i, value: escape ? decodeEscapeString(value) : value, escape });
      out.push("'" + blank(text.slice(i + 1, k - 1)) + "'");
      i = k;
      continue;
    }

    if (c === '"') {
      let k = i + 1;
      let inner = "";
      let closed = false;
      while (k < n) {
        if (text[k] === '"') {
          if (text[k + 1] === '"') {
            inner += "__";
            k += 2;
            continue;
          }
          closed = true;
          k++;
          break;
        }
        inner += text[k];
        k++;
      }
      if (!closed) {
        unterminated(i, "quoted identifier");
        out.push(blank(text.slice(i)));
        break;
      }
      quotedIdentifiers.push(i);
      out.push(" " + inner + " ");
      i = k;
      continue;
    }

    if (c === "$" && !prevIsIdent) {
      const tag = DOLLAR_TAG.exec(text.slice(i, i + 72));
      if (tag) {
        const delimiter = tag[0];
        const end = text.indexOf(delimiter, i + delimiter.length);
        if (end === -1) {
          unterminated(i, "dollar-quoted body");
          out.push(blank(text.slice(i)));
          break;
        }
        bodies.push({ index: i, inner: text.slice(i + delimiter.length, end), innerIndex: i + delimiter.length });
        out.push(blank(text.slice(i, end + delimiter.length)));
        i = end + delimiter.length;
        continue;
      }
    }

    out.push(c);
    i++;
  }

  return { code: out.join(""), literals, bodies, quotedIdentifiers, lineComments, problems };
}

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

export type SqlStatement = { start: number; end: number; norm: string };

/** Splits top-level code at `;`. `norm` is lower-case, single-spaced, with no spaces around dots. */
export function splitStatements(code: string): SqlStatement[] {
  const statements: SqlStatement[] = [];
  let from = 0;
  const push = (to: number): void => {
    const piece = code.slice(from, to);
    const offset = piece.search(/\S/);
    if (offset !== -1) {
      const norm = piece.replace(/\s+/g, " ").trim().toLowerCase().replace(/ ?\. ?/g, ".");
      statements.push({ start: from + offset, end: to, norm });
    }
  };
  for (let i = 0; i < code.length; i++) {
    if (code[i] === ";") {
      push(i);
      from = i + 1;
    }
  }
  push(code.length);
  return statements;
}

function normTable(name: string): string {
  const n = name.toLowerCase();
  return n.includes(".") ? n : `public.${n}`;
}

/** Index of `needle` in `text` outside parentheses, or -1. */
function indexAtDepthZero(text: string, needle: string, from = 0): number {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0 && text.startsWith(needle, i)) return i;
  }
  return -1;
}

/** Number of comma-separated items outside parentheses. */
function countItemsAtDepthZero(text: string): number {
  let depth = 0;
  let items = text.trim() === "" ? 0 : 1;
  for (const c of text) {
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === "," && depth === 0) items++;
  }
  return items;
}

// ---------------------------------------------------------------------------
// Patterns
// ---------------------------------------------------------------------------

const UPDATE_SET = new RegExp("(?<!\\bon )\\bupdate (?:only )?[a-z0-9_$.]+(?: \\*)?(?: (?:as )?[a-z_][a-z0-9_]*)? set\\b");
const BODY_FORBIDDEN: readonly RegExp[] = [
  /\binsert\s+into\b/gi,
  new RegExp("(?<!\\bon\\s)\\bupdate\\s+(?:only\\s+)?[a-z0-9_$.]+(?:\\s*\\*)?(?:\\s+(?:as\\s+)?[a-z_][a-z0-9_]*)?\\s+set\\b", "gi"),
  /\bdelete\s+from\b/gi,
  /\btruncate\b/gi,
  /\bexecute\b/gi,
];
/** (i)(A): whole words that fail in executable body code (not in body comments or literals). */
const BODY_DDL = /\b(?:drop|grant|revoke|alter|create|merge|copy|comment|security\s+label|reassign\s+owned)\b/gi;
/** (i)(A): the exact approved list of SQL-executing functions. */
const SQL_EXECUTING_CALL = /\b(?:query_to_xml_and_xmlschema|query_to_xmlschema|query_to_xml|cursor_to_xml|dblink_exec|dblink)\s*\(/;
/** (i)(D) */
const METADATA = /user_metadata|raw_user_meta_data/i;
const MARKER = /^-- nailup:approved-restricted: \S(?:.*\S)?$/;
const MARKER_DROPS = new Set(["policy", "trigger", "function"]);
const OUT_OF_SCOPE_OBJECTS =
  /^(?:function|functions|procedure|procedures|routine|routines|schema|sequence|sequences|type|domain|database|language|large object|foreign data wrapper|foreign server|tablespace|parameter)\b/;
const SENSITIVE_GRANTEES = new Set(["anon", "authenticated", "public"]);
const PROTECTED_ROLES = new Set(["anon", "authenticated", "public"]);
const SELECT_INTO = new RegExp("(?<!\\binsert )\\binto (?:(temporary|temp|unlogged) )?(?:table )?([a-z0-9_$.]+)");

const MIGRATION_FILENAME = /^\d{14}_[a-z0-9]+(?:_[a-z0-9]+)*\.sql$/;
export const APPOINTMENT_MIGRATION = /^\d{14}_appointments\.sql$/;
export const ARTWORK_MIGRATION = /^\d{14}_artwork_submissions\.sql$/;

export const APPOINTMENT_TRANSITIONS: readonly string[] = [
  "appointment:pending:confirmed",
  "appointment:pending:cancelled",
  "appointment:confirmed:completed",
  "appointment:confirmed:cancelled",
  "appointment:confirmed:no_show",
];
export const ARTWORK_TRANSITIONS: readonly string[] = [
  "artwork:pending:approved",
  "artwork:pending:rejected",
  "artwork:approved:pending",
  "artwork:rejected:pending",
];

// ---------------------------------------------------------------------------
// Per-file check
// ---------------------------------------------------------------------------

export type TransitionInsert = { line: number; rows: string[] | null };
export type MigrationFileResult = { violations: Violation[]; transitionInserts: TransitionInsert[] };

function rolesOf(text: string): string[] {
  return text
    .split(",")
    .map((g) => g.trim().replace(/^group /, ""))
    .filter((g) => g !== "");
}

type RoleToken = { value: string; quoted: boolean; kind: "identifier" | "comma" | "literal" | "other" };

function roleTokens(source: string, lex: SqlLexResult, statement: SqlStatement): RoleToken[] {
  const quotedStarts = new Set(lex.quotedIdentifiers);
  const tokens: RoleToken[] = [];
  const isIdentifierChar = (c: string): boolean => /[A-Za-z0-9_$\u0080-\uFFFF]/.test(c);
  const literalEnds = new Map<number, number>();
  const escapeLiterals = new Set<number>();
  for (const literal of lex.literals) {
    const close = lex.code.indexOf("'", literal.index + 1);
    if (close !== -1) literalEnds.set(literal.index, close + 1);
    if (literal.escape) escapeLiterals.add(literal.index);
  }
  for (const body of lex.bodies) {
    const delimiterLength = body.innerIndex - body.index;
    literalEnds.set(body.index, body.innerIndex + body.inner.length + delimiterLength);
  }
  let i = statement.start;

  while (i < statement.end) {
    const endOfLiteral = literalEnds.get(i);
    if (endOfLiteral !== undefined) {
      tokens.push({ value: "", quoted: false, kind: "literal" });
      i = endOfLiteral;
      continue;
    }
    if ((source[i] === "E" || source[i] === "e") && escapeLiterals.has(i + 1)) {
      tokens.push({ value: "", quoted: false, kind: "literal" });
      i = literalEnds.get(i + 1) as number;
      continue;
    }
    if (quotedStarts.has(i)) {
      let value = "";
      let end = i + 1;
      while (end < statement.end) {
        if (source[end] === '"') {
          if (source[end + 1] === '"') {
            value += '"';
            end += 2;
          } else {
            end++;
            break;
          }
        } else {
          value += source[end];
          end++;
        }
      }
      tokens.push({ value: value.toLowerCase(), quoted: true, kind: "identifier" });
      i = end;
      continue;
    }

    const c = lex.code[i] as string;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (isIdentifierChar(c)) {
      let end = i + 1;
      while (end < statement.end && isIdentifierChar(lex.code[end] as string)) end++;
      tokens.push({ value: lex.code.slice(i, end).toLowerCase(), quoted: false, kind: "identifier" });
      i = end;
      continue;
    }
    tokens.push({ value: c, quoted: false, kind: c === "," ? "comma" : "other" });
    i++;
  }

  return tokens;
}

function protectedRoleMembership(source: string, lex: SqlLexResult, statement: SqlStatement): boolean {
  const tokens = roleTokens(source, lex, statement);
  if (
    tokens[0]?.quoted ||
    tokens[0]?.value !== "create" ||
    tokens[1]?.quoted ||
    !["role", "user", "group"].includes(tokens[1]?.value ?? "")
  ) {
    return false;
  }

  const booleanAttributes = new Set([
    "superuser", "nosuperuser", "createdb", "nocreatedb", "createrole", "nocreaterole",
    "inherit", "noinherit", "login", "nologin", "replication", "noreplication",
    "bypassrls", "nobypassrls",
  ]);
  const membershipClauseLength = (index: number): number => {
    const token = tokens[index];
    const next = tokens[index + 1];
    if (!token || token.quoted || token.kind !== "identifier") return 0;
    if (token.value === "in" && next && !next.quoted && next.kind === "identifier" && (next.value === "role" || next.value === "group")) return 2;
    return ["role", "admin", "user"].includes(token.value) ? 1 : 0;
  };
  const passwordValueAt = (index: number): boolean => {
    const value = tokens[index];
    return value?.kind === "literal" || (!value?.quoted && value?.kind === "identifier" && value.value === "null");
  };
  const attributeLength = (index: number): number => {
    const token = tokens[index];
    if (!token || token.quoted || token.kind !== "identifier") return 0;
    if (booleanAttributes.has(token.value)) return 1;
    const next = tokens[index + 1];
    if (token.value === "connection" && !next?.quoted && next?.value === "limit") {
      let valueIndex = index + 2;
      let sign = "";
      if (tokens[valueIndex]?.kind === "other" && (tokens[valueIndex]?.value === "-" || tokens[valueIndex]?.value === "+")) {
        sign = tokens[valueIndex]?.value as string;
        valueIndex++;
      }
      const value = tokens[valueIndex];
      if (!value || value.quoted || value.kind !== "identifier" || !/^\d+$/.test(value.value)) return 0;
      const limit = Number(`${sign}${value.value}`);
      if (!Number.isSafeInteger(limit) || limit < -1 || limit > 2147483647) return 0;
      return valueIndex - index + 1;
    }
    if (token.value === "valid" && !next?.quoted && next?.value === "until" && tokens[index + 2]?.kind === "literal") return 3;
    if (token.value === "sysid" && next && !next.quoted && next.kind === "identifier" && /^\d+$/.test(next.value) && Number(next.value) <= 2147483647) return 2;
    if (token.value === "password" && passwordValueAt(index + 1)) return 2;
    if (token.value === "encrypted" || token.value === "unencrypted") {
      return next?.value === "password" && !next.quoted && passwordValueAt(index + 2) ? 3 : 0;
    }
    return 0;
  };

  if (!tokens[2] || tokens[2]?.kind !== "identifier") return true;
  // CREATE USER MAPPING [IF NOT EXISTS] FOR ... is not role creation.
  const afterMapping = tokens[3];
  if (
    tokens[1]?.value === "user" && !tokens[2].quoted && tokens[2].value === "mapping" &&
    afterMapping && !afterMapping.quoted && (afterMapping.value === "for" || afterMapping.value === "if")
  ) {
    return false;
  }
  let i = 3;
  if (!tokens[i]) return false;
  if (!tokens[i]?.quoted && tokens[i]?.value === "with") i++;

  let protectedMember = false;
  while (i < tokens.length) {
    const clauseLength = membershipClauseLength(i);
    if (clauseLength > 0) {
      let memberIndex = i + clauseLength;
      let nextMember = true;
      while (nextMember) {
        const member = tokens[memberIndex];
        if (!member || member.kind !== "identifier") return true;
        if (PROTECTED_ROLES.has(member.value)) protectedMember = true;
        memberIndex++;
        if (tokens[memberIndex]?.kind === "comma") {
          memberIndex++;
          continue;
        }
        if (memberIndex >= tokens.length) {
          nextMember = false;
          continue;
        }
        if (membershipClauseLength(memberIndex) === 0 && attributeLength(memberIndex) === 0) return true;
        nextMember = false;
      }
      i = memberIndex;
      continue;
    }

    const optionLength = attributeLength(i);
    if (optionLength === 0) return true;
    i += optionLength;
  }

  return protectedMember;
}

/** `alter group <name> add|drop user <list>`: true when a listed member is protected or the list is malformed. */
function protectedGroupMembers(source: string, lex: SqlLexResult, statement: SqlStatement): boolean {
  const tokens = roleTokens(source, lex, statement);
  const word = (index: number, value: string): boolean => !tokens[index]?.quoted && tokens[index]?.kind === "identifier" && tokens[index]?.value === value;
  if (!word(0, "alter") || !word(1, "group") || tokens[2]?.kind !== "identifier") return false;
  if (!(word(3, "add") || word(3, "drop")) || !word(4, "user")) return false;
  let expectMember = true;
  let found = false;
  for (const token of tokens.slice(5)) {
    if (expectMember) {
      if (token.kind !== "identifier") return true;
      if (PROTECTED_ROLES.has(token.value)) found = true;
    } else if (token.kind !== "comma") {
      return true;
    }
    expectMember = !expectMember;
  }
  return found || expectMember;
}

/** Applies the function-body rules to one body or body-like literal, recursively. */
function checkBody(source: string, lineBase: number, report: (line: number, check: string, reason: string) => void): void {
  const lex = lexSql(source);
  const at = (index: number): number => lineBase + lineAt(source, index) - 1;
  for (const p of lex.problems) report(at(p.index), p.check, p.reason);
  const reason = "data change, truncate or execute inside a function body";
  for (const pattern of BODY_FORBIDDEN) {
    const re = new RegExp(pattern.source, pattern.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(lex.code)) !== null) report(at(m.index), "function-body-statement", reason);
  }
  for (const lit of lex.literals) {
    if (BODY_FORBIDDEN.some((p) => new RegExp(p.source, "i").test(lit.value))) report(at(lit.index), "function-body-statement", reason);
  }
  // (i)(A): DDL and privilege-changing words in executable body code only.
  const ddl = new RegExp(BODY_DDL.source, BODY_DDL.flags);
  let m: RegExpExecArray | null;
  while ((m = ddl.exec(lex.code)) !== null) {
    report(at(m.index), "function-body-ddl", "DDL or privilege change inside a function body");
  }
  // Amendment M: `set session_replication_role ...` or `set_config(...)` in executable body code.
  for (const st of splitStatements(lex.code)) {
    const v = withWordLiterals(lex, st.start, st.end);
    if (SRR_SET.test(v) || hasSrrSetConfig(v)) report(at(st.start), "session-replication-role", SRR_REASON);
  }
  for (const body of lex.bodies) checkBody(body.inner, at(body.innerIndex), report);
}

function metadataLines(source: string, lineBase: number): number[] {
  const lex = lexSql(source);
  const at = (index: number): number => lineBase + lineAt(source, index) - 1;
  const lines: number[] = [];
  lex.code.split("\n").forEach((codeLine, i) => {
    if (METADATA.test(codeLine)) lines.push(lineBase + i);
  });
  for (const lit of lex.literals) if (METADATA.test(lit.value)) lines.push(at(lit.index));
  for (const body of lex.bodies) lines.push(...metadataLines(body.inner, at(body.innerIndex)));
  return lines;
}

function parseTransitionInsert(lex: SqlLexResult, st: SqlStatement): string[] | null {
  if (lex.quotedIdentifiers.some((q) => q >= st.start && q < st.end)) return null;
  const raw = lex.code.slice(st.start, st.end).replace(/\s+/g, " ").trim();
  const prefix = /^insert into private\.status_transitions ?\( ?machine ?, ?from_status ?, ?to_status ?\) values ?/i.exec(raw);
  if (!prefix) return null;
  const identifiers = prefix[0].replace(/insert|into|values/gi, "");
  if (identifiers !== identifiers.toLowerCase()) return null;
  const tuple = "\\( ?'[^']*' ?, ?'[^']*' ?, ?'[^']*' ?\\)";
  if (!new RegExp(`^${tuple}(?: ?, ?${tuple})*$`).test(raw.slice(prefix[0].length))) return null;
  const literals = lex.literals.filter((l) => l.index >= st.start && l.index < st.end);
  if (literals.length === 0 || literals.length % 3 !== 0 || literals.some((l) => l.escape)) return null;
  const rows: string[] = [];
  for (let k = 0; k < literals.length; k += 3) {
    rows.push([literals[k]?.value, literals[k + 1]?.value, literals[k + 2]?.value].join(":"));
  }
  return rows;
}

/**
 * Amendment H: a uid term is `auth.uid()` or `(select auth.uid())`, wrapped in
 * any number of additional balanced parentheses. Reports whether any uid term
 * in the policy code is null-checked (`is null`, `isnull`,
 * `is not distinct from null`, or `null is not distinct from <term>`).
 */
function hasNestedUidNullCheck(code: string): boolean {
  const calls = /auth\s*\.\s*uid\s*\(\s*\)/gi;
  let call: RegExpExecArray | null;
  while ((call = calls.exec(code)) !== null) {
    let start = call.index;
    let end = call.index + call[0].length;
    for (;;) {
      const before = code.slice(0, start);
      const after = code.slice(end);
      const close = /^\s*\)/.exec(after);
      if (!close) break;
      const open = /\(\s*select\s+$/i.exec(before) ?? /\(\s*$/.exec(before);
      if (!open) break;
      start = open.index;
      end += close[0].length;
    }
    if (/^\s*(?:is\s+null\b|isnull\b|is\s+not\s+distinct\s+from\s+null\b)/i.test(code.slice(end))) return true;
    if (/\bnull\s+is\s+not\s+distinct\s+from\s*$/i.test(code.slice(0, start))) return true;
  }
  return false;
}

/**
 * Amendment M: statement code in lower case with single spaces, where a string
 * literal whose value is one plain word is replaced by that word (so quoted and
 * unquoted setting names and values compare equal). Other literals stay blank.
 */
function withWordLiterals(lex: SqlLexResult, start: number, end: number): string {
  const replacements: { start: number; end: number; value: string }[] = [];
  for (const lit of lex.literals) {
    if (lit.index < start || lit.index >= end || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(lit.value)) continue;
    const close = lex.code.indexOf("'", lit.index + 1);
    if (close === -1 || close >= end) continue;
    replacements.push({
      start: lit.escape ? lit.index - 1 : lit.index,
      end: close + 1,
      value: lit.value,
    });
  }
  for (const body of lex.bodies) {
    if (body.index < start || body.index >= end || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(body.inner)) continue;
    const delimiterLength = body.innerIndex - body.index;
    replacements.push({
      start: body.index,
      end: body.innerIndex + body.inner.length + delimiterLength,
      value: body.inner,
    });
  }
  replacements.sort((a, b) => a.start - b.start);

  let out = "";
  let pos = start;
  for (const replacement of replacements) {
    if (replacement.start < pos || replacement.end > end) continue;
    out += lex.code.slice(pos, replacement.start) + " " + replacement.value + " ";
    pos = replacement.end;
  }
  out += lex.code.slice(pos, end);
  return out.replace(/\s+/g, " ").trim().toLowerCase().replace(/ ?\. ?/g, ".");
}

/** Amendment M: `set [session | local] session_replication_role { = | to } replica`. */
const SRR_SET = /\bset (?:session |local )?session_replication_role(?: ?= ?| to )(?:[a-z_][a-z0-9_$.]*(?:\s*\([^)]*\))?(?:\s+varying)?\s+)?(?:replica\b|cast\s*\(\s*replica\b)/;
const SRR_REASON = "session_replication_role set to replica";

function isMergeStatement(statement: string): boolean {
  return (
    /^merge\s+into\b/.test(statement) ||
    /^with\b[\s\S]*\)\s*merge\s+into\b/.test(statement) ||
    /^explain(?:\s+analyze|\s*\([^)]*\))?\s+merge\s+into\b/.test(statement) ||
    /^prepare\b[\s\S]*\bas\s+merge\s+into\b/.test(statement)
  );
}

function isSrrLiteral(expression: string, expected: string): boolean {
  const value = expression.trim().toLowerCase();
  const type = "[a-z_][a-z0-9_$.]*(?:\\s*\\([^)]*\\))?(?:\\s+varying)?";
  return (
    value === expected ||
    new RegExp(`^${expected}\\s*::\\s*${type}(?:\\s*\\[\\])?$`).test(value) ||
    new RegExp(`^${type}\\s+${expected}$`).test(value) ||
    new RegExp(`^cast\\s*\\(\\s*${expected}\\s+as\\s+${type}(?:\\s*\\[\\])?\\s*\\)$`).test(value)
  );
}

function hasSrrSetConfig(code: string): boolean {
  const calls = /\bset_config\s*\(/g;
  let call: RegExpExecArray | null;
  while ((call = calls.exec(code)) !== null) {
    let depth = 1;
    let end = call.index + call[0].length;
    for (; end < code.length && depth > 0; end++) {
      if (code[end] === "(") depth++;
      else if (code[end] === ")") depth--;
    }
    if (depth !== 0) continue;

    const args: string[] = [];
    let start = call.index + call[0].length;
    let nested = 0;
    for (let i = start; i < end - 1; i++) {
      if (code[i] === "(") nested++;
      else if (code[i] === ")") nested--;
      else if (code[i] === "," && nested === 0) {
        args.push(code.slice(start, i).trim());
        start = i + 1;
      }
    }
    args.push(code.slice(start, end - 1).trim());

    const named = new Map<string, string>();
    const positional: string[] = [];
    for (const arg of args) {
      const namedArg = /^(setting_name|new_value|is_local)\s*(?:=>|:=)\s*([\s\S]*)$/i.exec(arg);
      if (namedArg) named.set((namedArg[1] as string).toLowerCase(), namedArg[2] as string);
      else positional.push(arg);
    }
    const setting = named.get("setting_name") ?? positional[0];
    const value = named.get("new_value") ?? positional[1];
    if (setting !== undefined && value !== undefined &&
        isSrrLiteral(setting, "session_replication_role") &&
        isSrrLiteral(value, "replica")) {
      return true;
    }
    calls.lastIndex = end;
  }
  return false;
}

const ALTER_TABLE_TARGET = /^alter table (?:if exists )?(?:only )?([a-z0-9_$.]+)/;

/** All per-file checks (everything except the cross-file rules). */
export function checkMigrationText(fileName: string, source: string): MigrationFileResult {
  const path = `${MIGRATIONS_DIR}/${fileName}`;
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const violations: Violation[] = [];
  const transitionInserts: TransitionInsert[] = [];
  const report = (line: number | undefined, check: string, reason: string): void => {
    violations.push(line === undefined ? { check, path, reason } : { check, path, line, reason });
  };
  const lines = text.split(/\r?\n/);

  // (d) File name (provisional pattern).
  if (!MIGRATION_FILENAME.test(fileName)) report(undefined, "migration-filename", "file name does not match the migration name pattern");

  // (e) Header comment.
  const header: string[] = [];
  for (const l of lines) {
    if (!l.trimStart().startsWith("--")) break;
    header.push(l);
  }
  if (!header.some((l) => /Purpose:\s*\S/.test(l)) || !header.some((l) => /Requirements:\s*\d+(?:\.\d+)?/.test(l))) {
    report(1, "migration-header", "missing header comment with Purpose and Requirements");
  }

  // (c) Lexical handling.
  const lex = lexSql(text);
  for (const p of lex.problems) report(lineAt(text, p.index), p.check, p.reason);
  const codeLines = lex.code.split("\n");

  // (c), (i)(D) Metadata identifiers anywhere except comments.
  for (const line of metadataLines(text, 1)) report(line, "user-metadata", "user_metadata or raw_user_meta_data is referenced");

  // (c), (i)(A) Function bodies.
  for (const body of lex.bodies) checkBody(body.inner, lineAt(text, body.innerIndex), report);

  // (e), (i)(F) Approved_Marker lines: a whole-line `--` comment matching the exact form.
  const markerLines = new Set<number>();
  for (const index of lex.lineComments) {
    const line = lineAt(text, index);
    const raw = lines[line - 1] ?? "";
    if ((codeLines[line - 1] ?? "").trim() === "" && raw.startsWith("--") && MARKER.test(raw)) markerLines.add(line);
  }
  const usedMarkers = new Set<number>();

  const statements = splitStatements(lex.code);
  const statementsPerLine = new Map<number, number>();
  for (const st of statements) {
    const l = lineAt(text, st.start);
    statementsPerLine.set(l, (statementsPerLine.get(l) ?? 0) + 1);
  }
  const createdPublic = new Map<string, number>();
  const rlsEnabled = new Set<string>();
  const revokes: { start: number; table: string; grantee: string }[] = [];

  for (const st of statements) {
    const s = st.norm;
    const line = lineAt(text, st.start);
    const fail = (check: string, reason: string): void => report(line, check, reason);

    // (i)(A) Top-level DO, and SQL-executing function calls.
    if (/^do\b/.test(s)) fail("do-statement", "top-level do statement");
    if (SQL_EXECUTING_CALL.test(s)) fail("sql-executing-function", "call to a function that executes SQL text");

    // (i)(B) MERGE and COPY.
    // Amendment J: `merge into` anywhere in executable top-level code (with, explain, prepare).
    if (isMergeStatement(s)) fail("merge-statement", "merge statement");

    // Amendment M: session_replication_role set to replica.
    const valued = withWordLiterals(lex, st.start, st.end);
    const srrScope = /^(?:set |create (?:or replace )?(?:function|procedure)\b|alter (?:database|role|user)\b)/.test(valued);
    if ((srrScope && SRR_SET.test(valued)) || hasSrrSetConfig(valued)) fail("session-replication-role", SRR_REASON);
    if (/^copy\b/.test(s)) fail("copy-statement", "copy statement");

    // RLS for created public tables (Req 2.7).
    const m = /^create (?:(?:temporary|temp|unlogged) )?table (?:if not exists )?([a-z0-9_$.]+)/.exec(s);
    if (m) {
      const table = normTable(m[1] as string);
      if (table.startsWith("public.") && !createdPublic.has(table)) createdPublic.set(table, line);
    }
    const alterTarget = ALTER_TABLE_TARGET.exec(s);
    const alterTable = alterTarget ? normTable(alterTarget[1] as string) : null;
    if (alterTable && /\benable row level security\b/.test(s)) rlsEnabled.add(alterTable);

    // (i)(E) SELECT INTO a public table; disabling RLS or triggers on public tables.
    if (/^(?:select|with)\b/.test(s) && !isMergeStatement(s)) {
      const into = SELECT_INTO.exec(s);
      const target = into ? (into[2] as string) : "";
      const temporaryTarget = into?.[1] === "temp" || into?.[1] === "temporary" || /^(?:temp|temporary)\./.test(target);
      if (into && !temporaryTarget && normTable(target).startsWith("public.")) {
        fail("select-into-public", "select ... into creates a public table");
      }
    }
    if (alterTable?.startsWith("public.")) {
      if (/\bdisable row level security\b/.test(s)) fail("rls-disabled", "row level security disabled on a public table");
      if (/\bdisable trigger\b/.test(s)) fail("trigger-disabled", "trigger disabled on a public table");
    }

    // (b), correction (i)(3) Policy statements.
    if (/^(?:create|alter) policy\b/.test(s)) {
      if (s.startsWith("create ")) {
        const head = s.split(/\busing\b|\bwith check\b/)[0] ?? "";
        if (!/\bon\b.*\bto\b/.test(head)) fail("policy-without-to", "policy has no explicit to role clause");
      }
      const code = lex.code.slice(st.start, st.end);
      const uid = "auth\\s*\\.\\s*uid\\s*\\(\\s*\\)";
      const nullCheck =
        new RegExp(`${uid}\\s*\\)?\\s*(?:is\\s+null\\b|isnull\\b|is\\s+not\\s+distinct\\s+from\\s+null\\b)`, "i").test(code) ||
        new RegExp(`\\bnull\\s+is\\s+not\\s+distinct\\s+from\\s+(?:\\(\\s*select\\s+)?${uid}`, "i").test(code);
      if (nullCheck || hasNestedUidNullCheck(code)) fail("policy-uid-is-null", "policy contains an auth.uid() null check");
      const calls = /(?:auth\s*\.\s*uid|private\s*\.\s*is_admin)\s*\(\s*\)/gi;
      let call: RegExpExecArray | null;
      while ((call = calls.exec(code)) !== null) {
        const before = code.slice(0, call.index);
        const after = code.slice(call.index + call[0].length);
        if (!/\(\s*select\s+$/i.test(before) || !/^\s*\)/.test(after)) {
          report(lineAt(text, st.start + call.index), "policy-unwrapped-call", "auth.uid() or private.is_admin() is not wrapped in (select ...)");
        }
      }
    }

    // (a) and Req 1.8, 6.6, 9.4: data inserts.
    const inserts = /\binsert into ([a-z0-9_$.]+)/g;
    let ins: RegExpExecArray | null;
    while ((ins = inserts.exec(s)) !== null) {
      const target = normTable(ins[1] as string);
      if (target === "storage.buckets") continue;
      if (target === "private.status_transitions") {
        transitionInserts.push({ line, rows: parseTransitionInsert(lex, st) });
        continue;
      }
      fail("data-insert", "insert into a table other than storage.buckets");
    }

    // (e) Data-destroying statements (Req 2.6); correction (i)(4).
    const destructive = (reason: string): void => fail("destructive-statement", reason);
    if (/^drop table\b/.test(s)) destructive("drop table");
    if (/^drop schema\b/.test(s)) destructive("drop schema");
    if (/^truncate\b/.test(s)) destructive("truncate");
    if (/\bdelete from\b/.test(s)) destructive("delete from");
    if (UPDATE_SET.test(s) || /\bdo update set\b/.test(s)) destructive("update ... set");
    if (/^alter table\b/.test(s)) {
      const cleaned = s.replace(/\balter (?:column )?[a-z0-9_$.]+ drop (?:not null|default|identity|expression)\b/g, "");
      if (/\bdrop (?!constraint\b)/.test(cleaned)) destructive("drop column");
      if (/\balter (?:column )?[a-z0-9_$.]+ (?:set data )?type\b/.test(s)) destructive("alter column ... type");
    }

    // (e), (i)(F), correction (i)(7) Restricted drops and the Approved_Marker.
    const drop = /^drop (\w+)/.exec(s);
    const dropKind = drop ? (drop[1] as string) : null;
    const isAlterDropConstraint = /^alter table\b/.test(s) && /\bdrop constraint\b/.test(s);
    const needsMarker = (dropKind !== null && MARKER_DROPS.has(dropKind)) || isAlterDropConstraint;
    if (dropKind !== null && !MARKER_DROPS.has(dropKind) && dropKind !== "table" && dropKind !== "schema") {
      fail("unlisted-drop", "drop form that is not approved; a marker does not permit it");
    }
    if (needsMarker) {
      const lineStart = st.start - (codeLines.slice(0, line - 1).reduce((sum, l) => sum + l.length + 1, 0));
      // Amendment K: only spaces and tabs may precede it in the raw line (no comment or other content).
      const firstOnLine = /^[ \t]*$/.test((lines[line - 1] ?? "").slice(0, lineStart));
      const aloneOnLine = (statementsPerLine.get(line) ?? 0) === 1;
      if (markerLines.has(line - 1)) usedMarkers.add(line - 1);
      if (!markerLines.has(line - 1) || !firstOnLine || !aloneOnLine) {
        fail("restricted-without-marker", "restricted statement is not alone on the line after exactly one Approved_Marker");
      }
      if (/\bcascade\b/.test(s)) fail("restricted-cascade", "cascade on a restricted statement");
      const objects = isAlterDropConstraint
        ? (s.match(/\bdrop constraint\b/g) ?? []).length
        : countItemsAtDepthZero(
            s
              .replace(/^drop \w+ (?:if exists )?/, "")
              .replace(/ (?:cascade|restrict)$/, "")
              .split(" on ")[0] ?? "",
          );
      if (objects > 1) fail("restricted-multiple-objects", "restricted statement names more than one object");
    }

    // (g) Grants and revokes; (i)(C) role membership.
    if (/^revoke /.test(s) && !/^revoke grant option for /.test(s)) {
      const on = indexAtDepthZero(s, " on ");
      const from = on === -1 ? -1 : indexAtDepthZero(s, " from ", on);
      if (on !== -1 && from !== -1) {
        const privileges = s.slice("revoke ".length, on).trim();
        const object = s.slice(on + 4, from).trim();
        if ((privileges === "all" || privileges === "all privileges") && !OUT_OF_SCOPE_OBJECTS.test(object) && !object.startsWith("all tables in schema")) {
          const grantees = rolesOf(s.slice(from + 6).replace(/ (?:cascade|restrict)$/, ""));
          for (const t of object.replace(/^table /, "").split(",")) {
            for (const g of grantees) revokes.push({ start: st.start, table: normTable(t.trim()), grantee: g });
          }
        }
      }
    }
    if (/^grant /.test(s)) {
      const on = indexAtDepthZero(s, " on ");
      const to = on === -1 ? -1 : indexAtDepthZero(s, " to ", on);
      if (on !== -1 && to !== -1) {
        const object = s.slice(on + 4, to).trim();
        const grantees = rolesOf(s.slice(to + 4).replace(/ with grant option$/, "").replace(/ granted by .+$/, ""));
        if (OUT_OF_SCOPE_OBJECTS.test(object)) {
          // Function, schema and other non-table grants are outside the table-grant rule.
        } else if (object.startsWith("all tables in schema")) {
          if (grantees.some((g) => SENSITIVE_GRANTEES.has(g))) fail("grant-all-tables-in-schema", "grant on all tables in a schema to an API role or PUBLIC");
        } else {
          for (const t of object.replace(/^table /, "").split(",")) {
            const table = normTable(t.trim());
            for (const g of grantees) {
              if (g === "public") fail("grant-to-public", "table grant to PUBLIC");
              else if (g === "anon" || g === "authenticated") {
                const matched = revokes.some((r) => r.start < st.start && r.table === table && r.grantee === g);
                if (!matched) fail("grant-without-revoke", "table grant to an API role without an earlier revoke all");
              }
            }
          }
        }
      }
    }
    if ((/^grant /.test(s) || /^revoke /.test(s)) && indexAtDepthZero(s, " on ") === -1) {
      const isGrant = s.startsWith("grant ");
      const body = s.replace(/^(?:grant|revoke) (?:(?:admin|inherit|set) option for )?/, "");
      const split = indexAtDepthZero(body, isGrant ? " to " : " from ");
      if (split !== -1) {
        const left = rolesOf(body.slice(0, split));
        const right = rolesOf(
          body
            .slice(split + (isGrant ? 4 : 6))
            .replace(/ with .+$/, "")
            .replace(/ granted by .+$/, "")
            .replace(/ (?:cascade|restrict)$/, ""),
        );
        if ([...left, ...right].some((r) => PROTECTED_ROLES.has(r))) {
          fail("role-membership-change", "role membership change involving anon, authenticated or PUBLIC");
        }
      }
    }
    // Amendment L: membership clauses of create role, user or group.
    if (protectedRoleMembership(text, lex, st)) {
      fail("create-role-membership", "role creation with membership involving anon, authenticated or PUBLIC");
    }
    const alterRole = /^alter (?:role|user|group) ([a-z0-9_$]+)\b/.exec(s);
    if ((alterRole && (PROTECTED_ROLES.has(alterRole[1] as string) || alterRole[1] === "all")) || protectedGroupMembers(text, lex, st)) {
      fail("alter-protected-role", "alter role, user or group on a protected role");
    }
    if (/^alter default privileges\b/.test(s) && /\bgrant\b/.test(s)) {
      const to = /\bto (.+)$/.exec(s);
      if (to && rolesOf((to[1] as string).replace(/ with grant option$/, "")).some((g) => SENSITIVE_GRANTEES.has(g))) {
        fail("default-privileges-grant", "default privileges granted to an API role or PUBLIC");
      }
    }

    // (c) Single-quoted function bodies and DO blocks are checked like bodies.
    if (/^(?:create (?:or replace )?(?:function|procedure)|do)\b/.test(s)) {
      for (const lit of lex.literals) {
        if (lit.index >= st.start && lit.index < st.end) checkBody(lit.value, lineAt(text, lit.index), report);
      }
    }
  }

  for (const [table, line] of createdPublic) {
    if (!rlsEnabled.has(table)) report(line, "rls-not-enabled", "public table created without enabling row level security in the same file");
  }
  for (const line of markerLines) {
    if (!usedMarkers.has(line)) report(line, "unused-approved-marker", "Approved_Marker is not followed by a restricted statement");
  }

  return { violations, transitionInserts };
}

// ---------------------------------------------------------------------------
// Cross-file rules: O6 (decision note (a)) and migration versions ((i)(G))
// ---------------------------------------------------------------------------

export type MigrationFile = { name: string; text: string };

export function checkMigrationSet(files: readonly MigrationFile[]): Violation[] {
  const violations: Violation[] = [];
  const pathOf = (name: string): string => `${MIGRATIONS_DIR}/${name}`;
  const results = new Map(files.map((f) => [f.name, checkMigrationText(f.name, f.text)] as const));
  for (const r of results.values()) violations.push(...r.violations);

  // (i)(G) Duplicate 14-digit versions.
  const byVersion = new Map<string, string[]>();
  for (const f of files) {
    const version = /^(\d{14})_/.exec(f.name)?.[1];
    if (version !== undefined) byVersion.set(version, [...(byVersion.get(version) ?? []), f.name]);
  }
  for (const names of byVersion.values()) {
    if (names.length > 1) {
      for (const name of names) violations.push({ check: "duplicate-migration-version", path: pathOf(name), reason: "more than one migration uses the same version" });
    }
  }

  const appointment = files.filter((f) => APPOINTMENT_MIGRATION.test(f.name));
  const artwork = files.filter((f) => ARTWORK_MIGRATION.test(f.name));
  for (const group of [appointment, artwork]) {
    if (group.length > 1) {
      for (const f of group) violations.push({ check: "duplicate-transition-migration", path: pathOf(f.name), reason: "more than one file matches a transition migration name" });
    }
  }
  const m5 = appointment.length === 1 ? appointment[0] : undefined;
  const m6 = artwork.length === 1 ? artwork[0] : undefined;

  const seen = new Set<string>();
  const rowsByFile = new Map<string, string[]>();
  for (const f of files) {
    const inserts = results.get(f.name)?.transitionInserts ?? [];
    const authorized = f === m5 || f === m6;
    const rows: string[] = [];
    for (const ins of inserts) {
      const fail = (check: string, reason: string): void => {
        violations.push({ check, path: pathOf(f.name), line: ins.line, reason });
      };
      if (!authorized) {
        fail("unauthorized-transition-insert", "only the two transition migrations may insert into private.status_transitions");
        continue;
      }
      if (ins.rows === null) {
        fail("transition-insert-form", "transition insert is not in the approved form");
        continue;
      }
      for (const row of ins.rows) {
        const [, from, to] = row.split(":");
        if (from === to) fail("same-status-transition-row", "same-status transition row");
        if (seen.has(row)) fail("duplicate-transition-row", "duplicate transition row");
        seen.add(row);
        rows.push(row);
      }
    }
    rowsByFile.set(f.name, rows);
  }

  const compare = (file: MigrationFile, approved: readonly string[]): void => {
    const rows = rowsByFile.get(file.name) ?? [];
    const path = pathOf(file.name);
    if (rows.some((r) => !approved.includes(r))) violations.push({ check: "extra-transition-row", path, reason: "transition row outside the approved set for this migration" });
    if (approved.some((r) => !rows.includes(r))) violations.push({ check: "missing-transition-row", path, reason: "approved transition row is missing" });
  };
  if (m5) compare(m5, APPOINTMENT_TRANSITIONS);
  if (m6) {
    compare(m6, ARTWORK_TRANSITIONS);
    if (!m5) violations.push({ check: "missing-transition-migration", path: pathOf(m6.name), reason: "artwork transition migration present without the appointment transition migration" });
  }
  return violations;
}

// ---------------------------------------------------------------------------
// supabase/config.toml (decision note (f); correction (i)(1))
// ---------------------------------------------------------------------------

const SECRET_WORDS = new Set(["secret", "password", "key", "token"]);
const DATABASE_URL = new RegExp(j("post", "gres") + "(?:ql)?:\\/\\/", "i");
const CAMEL_BOUNDARY = new RegExp("(?<=[a-z0-9])(?=[A-Z])");

/** True when a key segment contains a whole secret word; words split at `_`, `-`, `.` and lower-to-upper changes. */
export function isSecretLikeSegment(segment: string): boolean {
  return segment
    .split(/[_\-.]+/)
    .flatMap((part) => part.split(CAMEL_BOUNDARY))
    .some((word) => SECRET_WORDS.has(word.toLowerCase()));
}

function containsSecretWord(text: string): boolean {
  return text
    .split(/[^A-Za-z0-9]+/)
    .flatMap((part) => part.split(CAMEL_BOUNDARY))
    .some((word) => SECRET_WORDS.has(word.toLowerCase()));
}

const APPROVED_VALUES: readonly RegExp[] = [
  /^(?:true|false)$/,
  /^[+-]?(?:0|[1-9](?:_?\d)*)(?:\.\d(?:_?\d)*)?(?:[eE][+-]?\d(?:_?\d)*)?$/,
  /^0x[0-9A-Fa-f](?:_?[0-9A-Fa-f])*$/,
  /^0o[0-7](?:_?[0-7])*$/,
  /^0b[01](?:_?[01])*$/,
  /^[+-]?(?:inf|nan)$/,
  /^\d{4}-\d{2}-\d{2}(?:[Tt ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})?)?$/,
  /^\d{2}:\d{2}:\d{2}(?:\.\d+)?$/,
  /^""$/,
  /^''$/,
  /^"env\([A-Z_][A-Z0-9_]*\)"$/,
  /^'env\([A-Z_][A-Z0-9_]*\)'$/,
];

function equalsIndexOutsideQuotes(text: string): number {
  let inBasic = false;
  let inLiteral = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inBasic) {
      if (c === "\\") i++;
      else if (c === '"') inBasic = false;
    } else if (inLiteral) {
      if (c === "'") inLiteral = false;
    } else if (c === '"') inBasic = true;
    else if (c === "'") inLiteral = true;
    else if (c === "=") return i;
  }
  return -1;
}

type InlinePairFinding = { offset: number; check: string };

/**
 * Correction (i)(1): checks every `key = value` pair inside inline tables at
 * any depth of a raw TOML value (which may span lines). Strings and `#`
 * comments are skipped; values are judged with the (f) rules.
 */
function checkInlinePairs(value: string): InlinePairFinding[] {
  const findings: InlinePairFinding[] = [];
  type Frame = { kind: "{" | "["; elemStart: number; eq: number; keyText: string };
  const stack: Frame[] = [];
  const finalize = (frame: Frame, end: number): void => {
    if (frame.kind !== "{" || frame.eq === -1) return;
    const keyText = frame.keyText.trim();
    const key = parseTomlKey(keyText);
    const pairValue = value.slice(frame.eq + 1, end).replace(/#[^\n]*/g, "").trim();
    if (key === null) {
      if (containsSecretWord(keyText)) findings.push({ offset: frame.eq, check: "config-unparsed-secret-line" });
    } else if (key.some(isSecretLikeSegment) && !APPROVED_VALUES.some((p) => p.test(pairValue))) {
      findings.push({ offset: frame.eq, check: "config-secret-value" });
    }
  };
  let i = 0;
  while (i < value.length) {
    const c = value[i] as string;
    if (c === "#") {
      const nl = value.indexOf("\n", i);
      i = nl === -1 ? value.length : nl;
      continue;
    }
    if ((c === '"' || c === "'") && value[i + 1] === c && value[i + 2] === c) {
      let k = i + 3;
      while (k < value.length) {
        if (c === '"' && value[k] === "\\") {
          k += 2;
          continue;
        }
        if (value[k] === c && value[k + 1] === c && value[k + 2] === c) {
          let run = 3;
          while (run < 5 && value[k + run] === c) run++;
          k += run;
          break;
        }
        k++;
      }
      i = k;
      continue;
    }
    if (c === '"' || c === "'") {
      let k = i + 1;
      while (k < value.length && value[k] !== c && value[k] !== "\n") k += c === '"' && value[k] === "\\" ? 2 : 1;
      i = k + 1;
      continue;
    }
    const top = stack[stack.length - 1];
    if (c === "{" || c === "[") {
      stack.push({ kind: c, elemStart: i + 1, eq: -1, keyText: "" });
    } else if (c === "}" || c === "]") {
      const frame = stack.pop();
      if (frame) finalize(frame, i);
    } else if (c === "," && top) {
      finalize(top, i);
      top.elemStart = i + 1;
      top.eq = -1;
      top.keyText = "";
    } else if (c === "=" && top && top.kind === "{" && top.eq === -1) {
      top.eq = i;
      top.keyText = value.slice(top.elemStart, i);
    }
    i++;
  }
  return findings;
}

export function checkConfigToml(text: string, path = CONFIG_TOML): Violation[] {
  const violations: Violation[] = [];
  let mode: Parameters<typeof lexTomlLine>[1] = "normal";
  let depth = 0;
  let pending: { line: number; text: string } | null = null;
  const flush = (block: { line: number; text: string }): void => {
    for (const f of checkInlinePairs(block.text)) {
      const reason =
        f.check === "config-secret-value"
          ? "secret-like key has a value other than env(NAME), empty, boolean, number or date-time"
          : "unparsed line contains a secret-like word";
      violations.push({ check: f.check, path, line: block.line + lineAt(block.text, f.offset) - 1, reason });
    }
  };
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const fail = (check: string, reason: string): void => {
      violations.push({ check, path, line, reason });
    };
    if (DATABASE_URL.test(raw)) fail("config-database-url", "database connection URL text in config.toml");

    const atStatement = mode === "normal" && depth === 0;
    const lexed = lexTomlLine(raw, mode);
    mode = lexed.endMode;
    if (!atStatement) {
      depth = Math.max(0, depth + lexed.brackets);
      if (pending) {
        pending.text += "\n" + raw;
        if (depth === 0 && mode === "normal") {
          flush(pending);
          pending = null;
        }
      }
      return;
    }
    const code = lexed.code.trim();
    if (code === "") return;
    if (code.startsWith("[")) {
      depth = 0;
      return;
    }
    depth = Math.max(0, lexed.brackets);

    const eq = equalsIndexOutsideQuotes(code);
    const key = eq > 0 ? parseTomlKey(code.slice(0, eq)) : null;
    if (key === null) {
      if (containsSecretWord(code)) fail("config-unparsed-secret-line", "unparsed line contains a secret-like word");
      return;
    }
    const value = code.slice(eq + 1).trim();
    if (value.startsWith("{") || value.startsWith("[")) {
      const rawEq = equalsIndexOutsideQuotes(raw);
      const block = { line, text: raw.slice(rawEq + 1) };
      if (depth === 0 && mode === "normal") flush(block);
      else pending = block;
    }
    if (!key.some(isSecretLikeSegment)) return;
    if (lexed.endMode !== "normal" || !APPROVED_VALUES.some((p) => p.test(value))) {
      fail("config-secret-value", "secret-like key has a value other than env(NAME), empty, boolean, number or date-time");
    }
  });
  if (pending) flush(pending);
  return violations;
}

// ---------------------------------------------------------------------------
// Repository run (correction (i)(6))
// ---------------------------------------------------------------------------

export type MigrationCheckOptions = { fs?: FsAccess; root?: string };

/** Runs every check over `supabase/migrations/*.sql` and `supabase/config.toml`. */
export function runMigrationStaticCheck(options: MigrationCheckOptions = {}): Violation[] {
  const fs = options.fs ?? nodeFsAccess(options.root ?? process.cwd());
  const violations: Violation[] = [];

  // `supabase/` itself is checked before any descendant, so no symbolic link is followed.
  const top = fs.lstat(SUPABASE_DIR);
  if (top.status === "absent") return violations;
  if (top.status === "error") {
    violations.push({ check: "supabase-lookup-error", path: SUPABASE_DIR, reason: "lookup failed" });
    return violations;
  }
  if (top.kind !== "directory") {
    violations.push({ check: "supabase-not-directory", path: SUPABASE_DIR, reason: "supabase is not a directory; nothing beneath it is read" });
    return violations;
  }

  const dir = fs.lstat(MIGRATIONS_DIR);
  if (dir.status === "error") {
    violations.push({ check: "migrations-lookup-error", path: MIGRATIONS_DIR, reason: "lookup failed" });
  } else if (dir.status === "present") {
    if (dir.kind !== "directory") {
      violations.push({ check: "migrations-not-directory", path: MIGRATIONS_DIR, reason: "migrations path is not a directory" });
    } else {
      const listing = fs.readDir(MIGRATIONS_DIR);
      if (!listing.ok) {
        violations.push({ check: "migrations-unlistable", path: MIGRATIONS_DIR, reason: "migrations directory cannot be listed" });
      } else {
        const files: MigrationFile[] = [];
        const entries = [...listing.entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
        for (const entry of entries) {
          if (!/\.sql$/i.test(entry.name)) continue;
          const path = `${MIGRATIONS_DIR}/${entry.name}`;
          if (entry.kind !== "file") {
            violations.push({ check: "migration-not-regular", path, reason: "migration is not a regular file" });
            continue;
          }
          const read = fs.readText(path);
          if (!read.ok) {
            violations.push({ check: "migration-unreadable", path, reason: "migration cannot be read as text" });
            continue;
          }
          files.push({ name: entry.name, text: read.text });
        }
        violations.push(...checkMigrationSet(files));
      }
    }
  }

  const config = fs.lstat(CONFIG_TOML);
  if (config.status === "present" && config.kind === "file") {
    const read = fs.readText(CONFIG_TOML);
    if (read.ok) violations.push(...checkConfigToml(read.text));
    else violations.push({ check: "config-unreadable", path: CONFIG_TOML, reason: "config.toml cannot be read as text" });
  }
  return violations;
}
