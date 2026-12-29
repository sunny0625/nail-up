/*
 * Tier_1_Scan: the shared, database-free and network-free source scan
 * (nail-up-supabase-foundation, Task 14.1; Requirements 1.3, 1.7, 1.10, 2.12,
 * 2.14 to 2.18, 2.22, 17.2, 17.4, 17.9, 17.11, 17.13, 24.12, 24.14, 24.17,
 * 24.18, 24.23 and 25.9).
 *
 * Callers: `npm test` (tests/tier1-scan.test.ts and, later,
 * tests/supabase-boundaries.test.ts). Task 17.1 adds the scan-only script, the
 * npm pre-hook and the Supabase Vitest global setup, which call
 * `assertTier1ScanPasses`. Importing this module starts no scan.
 *
 * Rules for this file (Task 14.1 and Req 24.14, 24.18, 24.23):
 * - Every detector pattern and every positive control is assembled at run time
 *   from harmless fragments, so this file contains no prohibited literal and
 *   the scan passes over it with no exclusion.
 * - Diagnostics name the check, the path, the line and a fixed reason. They
 *   never contain file contents, matched text or variable values.
 * - Relative and `node:` imports only, and no TypeScript syntax that a plain
 *   Node type-stripping runner cannot erase (no enums, namespaces or
 *   parameter properties), so that Task 17.1 can call it directly.
 *
 * Approved scope and exclusions (Task 14.1 decision note): the scan is rooted
 * at the workspace; `node_modules/`, `.next/` and `.git/` at the root, files
 * named `.env` or `.env.*` and files whose name begins with `secret` are never
 * opened; binary files are identified from their bytes; symbolic links are
 * never followed, and any symbolic link, other entry type or unreadable entry
 * fails the scan.
 *
 * The seed check is the line-oriented check of Requirement 2.18 (see
 * `checkSeedToml`). It is verified in tests against an exact-pinned TOML
 * parser used only as a test oracle; this module imports no parser and has
 * no dependency beyond Node built-ins.
 */
import * as nodeFs from "node:fs";
import * as nodePath from "node:path";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type EntryKind = "file" | "directory" | "symlink" | "other" | "unknown";

export type LstatResult = { status: "absent" } | { status: "error" } | { status: "present"; kind: EntryKind };

export type DirEntry = { name: string; kind: EntryKind };

export type ReadDirResult = { ok: true; entries: DirEntry[] } | { ok: false };

export type ReadTextResult =
  | { ok: true; text: string }
  | { ok: false; reason: "unreadable" | "binary" | "not-regular" };

/**
 * File-system access used by the scan. Paths are workspace-relative and use
 * "/" separators; "." is the workspace root. Implementations must never follow
 * a symbolic link.
 */
export interface FsAccess {
  lstat(path: string): LstatResult;
  readDir(path: string): ReadDirResult;
  readText(path: string): ReadTextResult;
}

export type Violation = { check: string; path: string; line?: number; reason: string };

export type ExcludedPath = { path: string; reason: string };

export type Tier1ScanResult = {
  violations: Violation[];
  detectorHealth: Violation[];
  scannedFiles: string[];
  excluded: ExcludedPath[];
};

export type Tier1ScanOptions = { fs?: FsAccess; root?: string };

export type FileDetector = {
  id: string;
  appliesTo: (path: string) => boolean;
  /** 1-based line numbers of violations (0 when the whole file is the violation). */
  find: (text: string, path: string) => number[];
  /** A genuine violation that the detector must report (positive control). */
  control: { path: string; text: string };
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Joins fragments. Used so that no prohibited literal appears in this file. */
function j(...parts: string[]): string {
  return parts.join("");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

/** All match start indexes of a global regular expression. */
function matchIndexes(text: string, pattern: RegExp): number[] {
  const re = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g");
  const found: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    found.push(m.index);
    if (m[0].length === 0) re.lastIndex++;
  }
  return found;
}

function uniqueSorted(values: number[]): number[] {
  return Array.from(new Set(values)).sort((a, b) => a - b);
}

function regexFinder(patterns: RegExp[]): (text: string) => number[] {
  return (text) => uniqueSorted(patterns.flatMap((p) => matchIndexes(text, p).map((i) => lineAt(text, i))));
}

/**
 * Normalizes a workspace path: "/" separators, no leading "./", no empty
 * segments. Returns null for a path that is absolute or contains "..".
 */
export function normalizeWorkspacePath(path: string): string | null {
  const unified = path.replace(/\\/g, "/");
  if (unified.startsWith("/") || /^[A-Za-z]:/.test(unified)) return null;
  const segments = unified.split("/").filter((s) => s !== "" && s !== ".");
  if (segments.some((s) => s === "..")) return null;
  return segments.length === 0 ? "." : segments.join("/");
}

function under(prefix: string): (path: string) => boolean {
  return (path) => path.startsWith(prefix + "/");
}

const CODE_EXTENSION = /\.(?:ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;
const CONFIG_EXTENSION = /\.(?:json|jsonc|toml|ya?ml)$/;

function isCode(path: string): boolean {
  return CODE_EXTENSION.test(path);
}

function basename(path: string): string {
  const i = path.lastIndexOf("/");
  return i === -1 ? path : path.slice(i + 1);
}

function dirname(path: string): string {
  const i = path.lastIndexOf("/");
  return i === -1 ? "." : path.slice(0, i);
}

// ---------------------------------------------------------------------------
// Approved exclusions
// ---------------------------------------------------------------------------

export const EXCLUDED_ROOT_DIRECTORIES: readonly string[] = ["node_modules", ".next", ".git"];

/**
 * The reason a file name is excluded from discovery, or null. Exactly the
 * approved patterns, compared case-sensitively: `.env`, `.env.*` and names
 * beginning with `secret`. Any other name (including other letter cases) is
 * scanned.
 */
export function excludedFileReason(name: string): string | null {
  const envName = j(".", "env");
  if (name === envName || name.startsWith(envName + ".")) return "environment file (never opened)";
  if (name.startsWith(j("sec", "ret"))) return "secret file (never opened)";
  return null;
}

/** True when the bytes are not UTF-8 text (a NUL byte or invalid UTF-8). */
export function isBinaryContent(bytes: Uint8Array): boolean {
  if (bytes.includes(0)) return true;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return false;
  } catch {
    return true;
  }
}

// ---------------------------------------------------------------------------
// Real, link-aware file-system access
// ---------------------------------------------------------------------------

function kindOfStats(stats: nodeFs.Stats | nodeFs.Dirent): EntryKind {
  if (stats.isSymbolicLink()) return "symlink";
  if (stats.isFile()) return "file";
  if (stats.isDirectory()) return "directory";
  if (stats.isFIFO() || stats.isSocket() || stats.isBlockDevice() || stats.isCharacterDevice()) return "other";
  return "unknown";
}

/**
 * Node-backed `FsAccess` rooted at `root`. Uses `lstat` and `readdir` with
 * file types, so a symbolic link is reported as a link and never followed.
 * Windows junctions: tests/tier1-scan.test.ts creates a real junction in a
 * temporary directory and checks that `lstat` and `readdir` report it as a
 * symbolic link, so discovery fails closed on it and never descends into it.
 */
export function nodeFsAccess(root: string): FsAccess {
  const base = nodePath.resolve(root);

  function toAbsolute(path: string): string {
    const normalized = normalizeWorkspacePath(path);
    if (normalized === null) throw new Error("tier1-scan: path outside the workspace");
    return normalized === "." ? base : nodePath.join(base, ...normalized.split("/"));
  }

  function lstat(path: string): LstatResult {
    const absolute = toAbsolute(path);
    try {
      return { status: "present", kind: kindOfStats(nodeFs.lstatSync(absolute)) };
    } catch (error) {
      const code = (error as { code?: unknown }).code;
      return code === "ENOENT" ? { status: "absent" } : { status: "error" };
    }
  }

  function readDir(path: string): ReadDirResult {
    const absolute = toAbsolute(path);
    try {
      const entries = nodeFs
        .readdirSync(absolute, { withFileTypes: true })
        .map((d) => ({ name: d.name, kind: kindOfStats(d) }));
      return { ok: true, entries };
    } catch {
      return { ok: false };
    }
  }

  function readText(path: string): ReadTextResult {
    const absolute = toAbsolute(path);
    const info = lstat(path);
    if (info.status !== "present") return { ok: false, reason: "unreadable" };
    if (info.kind !== "file") return { ok: false, reason: "not-regular" };
    try {
      const bytes = nodeFs.readFileSync(absolute);
      if (isBinaryContent(bytes)) return { ok: false, reason: "binary" };
      const text = new TextDecoder("utf-8").decode(bytes);
      return { ok: true, text: text.charCodeAt(0) === 0xfeff ? text.slice(1) : text };
    } catch {
      return { ok: false, reason: "unreadable" };
    }
  }

  return { lstat, readDir, readText };
}

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

export type DiscoveryResult = { files: string[]; excluded: ExcludedPath[]; violations: Violation[] };

/** Lists every file to scan, applying only the approved exclusions. */
export function discoverFiles(fs: FsAccess): DiscoveryResult {
  const files: string[] = [];
  const excluded: ExcludedPath[] = [];
  const violations: Violation[] = [];
  const pending: string[] = ["."];

  while (pending.length > 0) {
    const dir = pending.shift() as string;
    const listing = fs.readDir(dir);
    if (!listing.ok) {
      violations.push({ check: "unreadable-directory", path: dir, reason: "directory cannot be listed" });
      continue;
    }
    const entries = [...listing.entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const path = dir === "." ? entry.name : `${dir}/${entry.name}`;
      if (entry.kind === "directory") {
        if (dir === "." && EXCLUDED_ROOT_DIRECTORIES.includes(entry.name)) {
          excluded.push({ path, reason: "excluded directory (never listed)" });
        } else {
          pending.push(path);
        }
      } else if (entry.kind === "file") {
        const reason = excludedFileReason(entry.name);
        if (reason !== null) excluded.push({ path, reason });
        else files.push(path);
      } else if (entry.kind === "symlink") {
        violations.push({ check: "symbolic-link", path, reason: "symbolic link is not followed or scanned" });
      } else if (entry.kind === "other") {
        violations.push({ check: "unsupported-entry", path, reason: "entry is not a regular file or directory" });
      } else {
        violations.push({ check: "unknown-entry-type", path, reason: "entry type cannot be determined" });
      }
    }
  }
  files.sort();
  return { files, excluded, violations };
}

// ---------------------------------------------------------------------------
// Secret and environment-variable names
// ---------------------------------------------------------------------------

export const SECRET_VARIABLE_NAMES: readonly string[] = [
  j("SUPABASE_", "SECRET_", "KEY"),
  j("SUPABASE_", "SERVICE_", "ROLE_", "KEY"),
  j("SUPABASE_", "DB_", "PASS", "WORD"),
  j("NAILUP_DEV_", "DATABASE_", "URL"),
  j("RESEND_", "API_", "KEY"),
];

const SECRET_NAME_MARKERS: readonly string[] = [j("SEC", "RET"), j("SERVICE_", "ROLE"), j("PASS", "WORD"), j("PRIVATE_", "KEY")];

const DATABASE_URL_MARKER = j("DATABASE_", "URL");

const PUBLIC_PREFIX = j("NEXT_", "PUBLIC_");

export function isSecretVariableName(name: string): boolean {
  return SECRET_VARIABLE_NAMES.includes(name) || SECRET_NAME_MARKERS.some((m) => name.includes(m));
}

/** A read of the environment. `name` is null when it cannot be resolved. */
export type EnvRead = { name: string | null; line: number };

const PROC = j("pro", "cess");
const PROCESS_ENV = `${PROC}\\s*\\.\\s*env`;
const META_ENV = "import\\s*\\.\\s*meta\\s*\\.\\s*env";
const IDENT = "[A-Za-z_$][\\w$]*";

/** Replaces `process["env"]` with `process.env`, preserving line breaks. */
function normalizeEnvAccess(text: string): string {
  const re = new RegExp(`\\b${PROC}\\s*\\[\\s*(['"\`])env\\1\\s*\\]`, "g");
  return text.replace(re, (match) => `${PROC}.env` + match.replace(/[^\n]/g, ""));
}

/**
 * Finds environment reads: `process.env.X`, `process.env["X"]`, computed
 * `process.env[expr]`, destructuring from `process.env`, aliases of
 * `process.env`, `import.meta.env` forms, and whole-object uses of
 * `process.env` (for example spreading or passing it). Dynamic forms that
 * cannot be resolved are returned with `name: null`.
 */
export function extractEnvReads(source: string): EnvRead[] {
  const text = normalizeEnvAccess(source);
  const reads: { name: string | null; index: number }[] = [];
  const consumed: [number, number][] = [];
  const baseEnv = `(?:globalThis\\s*\\.\\s*)?(?:${PROCESS_ENV}|${META_ENV})\\b`;

  // Aliases: const env = process.env;
  const aliases: string[] = [];
  const aliasRe = new RegExp(`\\b(?:const|let|var)\\s+(${IDENT})\\s*=\\s*${baseEnv}\\b(?!\\s*[.[])`, "g");
  let m: RegExpExecArray | null;
  while ((m = aliasRe.exec(text)) !== null) {
    aliases.push(m[1] as string);
    consumed.push([m.index, m.index + m[0].length]);
  }

  // Destructuring: const { A, B: b, ...rest } = process.env;
  const destructRe = new RegExp(
    `\\{([^{}]*)\\}\\s*=\\s*(?:${baseEnv}${aliases.map((a) => `|(?<![\\w$.])${escapeRegExp(a)}`).join("")})\\b(?!\\s*[.[])`,
    "g",
  );
  while ((m = destructRe.exec(text)) !== null) {
    consumed.push([m.index, m.index + m[0].length]);
    for (const part of (m[1] as string).split(",")) {
      const trimmed = part.trim();
      if (trimmed === "") continue;
      if (trimmed.startsWith("...")) {
        reads.push({ name: null, index: m.index });
        continue;
      }
      const key = (trimmed.split(/[:=]/)[0] ?? "").trim().replace(/^['"`]|['"`]$/g, "");
      reads.push({ name: /^\[/.test(key) || key === "" ? null : key, index: m.index });
    }
  }

  const bases = [baseEnv, ...aliases.map((a) => `(?<![\\w$.])${escapeRegExp(a)}`)];
  for (const b of bases) {
    const dot = new RegExp(`${b}\\s*\\.\\s*(${IDENT})`, "g");
    while ((m = dot.exec(text)) !== null) reads.push({ name: m[1] as string, index: m.index });
    const literal = new RegExp(`${b}\\s*\\[\\s*(['"\`])([^'"\`\\n]*)\\1\\s*\\]`, "g");
    while ((m = literal.exec(text)) !== null) reads.push({ name: m[2] as string, index: m.index });
    const computed = new RegExp(`${b}\\s*\\[(?!\\s*(['"\`])[^'"\`\\n]*\\1\\s*\\])`, "g");
    while ((m = computed.exec(text)) !== null) reads.push({ name: null, index: m.index });
  }

  // Whole-object uses of process.env not already explained above.
  const whole = new RegExp(`${baseEnv}\\b(?!\\s*[.[])`, "g");
  while ((m = whole.exec(text)) !== null) {
    const at = m.index;
    if (!consumed.some(([start, end]) => at >= start && at < end)) reads.push({ name: null, index: at });
  }

  const seen = new Set<string>();
  const result: EnvRead[] = [];
  for (const r of reads) {
    const key = `${r.index}:${r.name ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ name: r.name, line: lineAt(text, r.index) });
  }
  return result.sort((a, b) => a.line - b.line);
}

// ---------------------------------------------------------------------------
// Directives and imports
// ---------------------------------------------------------------------------

const USE_CLIENT = j("use ", "client");
const USE_SERVER = j("use ", "server");

function directivePattern(directive: string): RegExp {
  return new RegExp(`(?:^|[\\n;{])\\s*(['"])${escapeRegExp(directive)}\\1\\s*;?`, "g");
}

/** True when the file contains a `"use client"` directive statement. */
export function hasUseClientDirective(text: string): boolean {
  return matchIndexes(text, directivePattern(USE_CLIENT)).length > 0;
}

const IMPORT_PATTERNS: readonly RegExp[] = [
  /\bimport\s+(?!type\b)[^'"`;]*?\bfrom\s*(['"])([^'"]+)\1/g,
  /\bexport\s+(?!type\b)[^'"`;]*?\bfrom\s*(['"])([^'"]+)\1/g,
  /\bimport\s*(['"])([^'"]+)\1/g,
  /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
  /\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
];

export type ImportRef = { specifier: string; line: number };

/** Runtime import specifiers (type-only imports are ignored). */
export function extractImports(text: string): ImportRef[] {
  const refs: ImportRef[] = [];
  for (const pattern of IMPORT_PATTERNS) {
    const re = new RegExp(pattern.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) refs.push({ specifier: m[2] as string, line: lineAt(text, m.index) });
  }
  return refs;
}

/** Resolves an `@/` or relative specifier to a workspace path (no extension lookup), or null. */
export function resolveSpecifier(fromPath: string, specifier: string): string | null {
  if (specifier.startsWith("@/")) return normalizeWorkspacePath(specifier.slice(2));
  if (specifier === "." || specifier === ".." || specifier.startsWith("./") || specifier.startsWith("../")) {
    const joined = nodePath.posix.normalize(`${dirname(fromPath)}/${specifier}`);
    return normalizeWorkspacePath(joined);
  }
  return null;
}

const RESOLVE_SUFFIXES = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", "/index.ts", "/index.tsx", "/index.js"];

function resolveToFile(target: string, known: ReadonlySet<string>): string | null {
  for (const suffix of RESOLVE_SUFFIXES) {
    if (known.has(target + suffix)) return target + suffix;
  }
  return null;
}

function stripCodeExtension(path: string): string {
  return path.replace(CODE_EXTENSION, "").replace(/\/index$/, "");
}

const CLIENT_FORBIDDEN_TARGETS: readonly ((p: string) => boolean)[] = [
  (p) => p === "lib/db" || p.startsWith("lib/db/"),
  (p) => p === "lib/auth" || p.startsWith("lib/auth/"),
  (p) => p === "lib/services" || p.startsWith("lib/services/"),
  (p) => stripCodeExtension(p) === "lib/supabase/server",
];

function isClientForbidden(path: string): boolean {
  return CLIENT_FORBIDDEN_TARGETS.some((test) => test(path));
}

/**
 * Fails each `"use client"` module that imports, directly or through other
 * workspace modules, `lib/db`, `lib/auth`, `lib/services` or
 * `lib/supabase/server`. Only static `@/` and relative imports are followed.
 */
export function checkClientImportGraph(files: ReadonlyMap<string, string>): Violation[] {
  const known = new Set(Array.from(files.keys()).filter(isCode));
  const edges = new Map<string, string[]>();
  for (const path of known) {
    const targets: string[] = [];
    for (const ref of extractImports(files.get(path) ?? "")) {
      const target = resolveSpecifier(path, ref.specifier);
      if (target === null) continue;
      targets.push(resolveToFile(target, known) ?? target);
    }
    edges.set(path, targets);
  }

  const violations: Violation[] = [];
  for (const root of known) {
    if (!hasUseClientDirective(files.get(root) ?? "")) continue;
    const seen = new Set<string>([root]);
    const queue = [root];
    let reached: string | null = null;
    while (queue.length > 0 && reached === null) {
      const current = queue.shift() as string;
      for (const next of edges.get(current) ?? []) {
        if (isClientForbidden(next)) {
          reached = next;
          break;
        }
        if (!seen.has(next) && known.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    if (reached !== null) {
      violations.push({
        check: "client-imports-server-module",
        path: root,
        reason: `client module reaches a server-only module (${reached})`,
      });
    }
  }
  return violations;
}

// ---------------------------------------------------------------------------
// File detectors
// ---------------------------------------------------------------------------

export const SERVER_ONLY_EXCEPTIONS: readonly string[] = ["lib/db/result.ts", "lib/db/errors.ts"];

const SERVER_ONLY_DIRECTORIES = ["lib/db", "lib/auth", "lib/services"];

const isTlsScope = (p: string): boolean =>
  under("tests")(p) || under("scripts")(p) || under("lib")(p) || p === "proxy.ts";

const isRuntimeScope = (p: string): boolean =>
  under("app")(p) || under("components")(p) || under("lib")(p) || p === "proxy.ts";

const DB_HELPER_PATH = "tests/supabase/support/db.ts";

const PG_MODULES = ["pg", j("pg", "-native"), j("pg", "-pool"), j("post", "gres")];

const pgModuleAlternation = PG_MODULES.map(escapeRegExp).join("|");

const UNTYPED_ANY_PATTERNS: readonly RegExp[] = [
  /:\s*any\b/,
  /\bas\s+any\b/,
  /<\s*any\s*[,>]/,
  /,\s*any\s*>/,
  /\bany\s*\[\]/,
];

function findUntypedAny(text: string): number[] {
  const lines = text.split(/\r?\n/);
  const found: number[] = [];
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return;
    if (!UNTYPED_ANY_PATTERNS.some((p) => p.test(line))) return;
    const sameLineComment = /\/\/|\/\*/.test(line);
    const previous = (lines[i - 1] ?? "").trim();
    const previousComment = previous.startsWith("//") || previous.startsWith("/*") || previous.endsWith("*/");
    if (!sameLineComment && !previousComment) found.push(i + 1);
  });
  return found;
}

function importLinesMatching(text: string, path: string, test: (target: string, specifier: string) => boolean): number[] {
  return uniqueSorted(
    extractImports(text)
      .filter((ref) => {
        const target = resolveSpecifier(path, ref.specifier);
        return test(target ?? "", ref.specifier);
      })
      .map((ref) => ref.line),
  );
}

function envReadLines(text: string, test: (read: EnvRead) => boolean): number[] {
  return uniqueSorted(extractEnvReads(text).filter(test).map((r) => r.line));
}

const HARNESS_ENV_BOUNDARY_PATH = "tests/supabase/support/environment.ts";
const HARNESS_DATABASE_URL_NAME = j("NAILUP_DEV_", "DATABASE_", "URL");
const HARNESS_ENV_ALLOWED_NAMES = [
  HARNESS_DATABASE_URL_NAME,
  j("NEXT_", "PUBLIC_", "SUPABASE_", "URL"),
  j("NODE_TLS_", "REJECT_", "UNAUTHORIZED"),
];
const PROCESS_NAME = j("pro", "cess");
const NODE_PROCESS_NAME = j("node:", PROCESS_NAME);
const PROCESS_DOT_ENV = j(PROCESS_NAME, ".", "env");
const OBJECT_KEYS_PROCESS_ENV = j("Object", ".", "keys", "(", PROCESS_DOT_ENV, ")");
const PGSSL_PREFIX = j("PG", "SSL");

type TextRange = { start: number; end: number };

function regexRanges(text: string, pattern: RegExp): TextRange[] {
  const re = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g");
  const ranges: TextRange[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    ranges.push({ start: match.index, end: match.index + match[0].length });
    if (match[0].length === 0) re.lastIndex++;
  }
  return ranges;
}

function blankRanges(text: string, ranges: readonly TextRange[]): string {
  const chars = text.split("");
  for (const { start, end } of ranges) {
    for (let i = start; i < end; i++) if (chars[i] !== "\n" && chars[i] !== "\r") chars[i] = " ";
  }
  return chars.join("");
}

// Reserved words after which an expression (and so a regex literal) may begin.
const REGEX_PRECEDING_KEYWORDS: ReadonlySet<string> = new Set([
  "await", "break", "case", "continue", "debugger", "default", "delete", "do", "else", "extends", "in",
  "instanceof", "new", "of", "return", "throw", "typeof", "void", "yield",
]);

/**
 * Masks comments, strings and lexically recognizable regular expressions while
 * preserving source positions. Template interpolations remain code and are
 * scanned. This is not a JavaScript or TypeScript parser; arbitrary runtime
 * aliasing, evaluation, or other indirect access cannot be proven absent.
 *
 * `conservative` is used only to validate permitted expressions. It also masks
 * a slash after `)`, `}`, an identifier, a number or `]` as a regex literal
 * when a second slash follows on the same line, and a slash on a new line
 * after such a token (ASI makes it a regex). Limitation: a genuine division
 * such as `(a) / b / c` on one line is therefore masked, which can only make
 * a permitted expression fail validation (fail closed), never be accepted.
 * `keepStrings` leaves string contents visible so a whole match can be checked
 * against regex and comment masking.
 */
function maskNonCode(source: string, conservative = false, keepStrings = false): string {
  const chars = source.split("");
  let index = 0;

  function blank(start: number, end: number): void {
    for (let i = start; i < end; i++) if (chars[i] !== "\n" && chars[i] !== "\r") chars[i] = " ";
  }

  function quoted(quote: string): void {
    const start = index;
    quotedScan(quote);
    if (!keepStrings) blank(start, index);
  }

  function quotedScan(quote: string): void {
    index++;
    while (index < source.length) {
      const char = source[index] as string;
      if (char === "\\") {
        index += Math.min(2, source.length - index);
        continue;
      }
      index++;
      if (char === quote) break;
    }
  }

  function textBlank(start: number, end: number): void {
    if (!keepStrings) blank(start, end);
  }

  function template(): void {
    textBlank(index, index + 1);
    index++;
    while (index < source.length) {
      const char = source[index] as string;
      if (char === "\\") {
        const start = index;
        index += Math.min(2, source.length - index);
        textBlank(start, index);
      } else if (char === "`") {
        textBlank(index, index + 1);
        index++;
        return;
      } else if (char === "$" && source[index + 1] === "{") {
        textBlank(index, index + 2);
        index += 2;
        code(true);
      } else {
        textBlank(index, index + 1);
        index++;
      }
    }
  }

  // A regex literal cannot span lines, so an ambiguous slash with no closing
  // slash on its line can only be a division operator.
  function closesOnLine(): boolean {
    for (let i = index + 1; i < source.length; i++) {
      const c = source[i] as string;
      if (c === "\n" || c === "\r") return false;
      if (c === "\\") i++;
      else if (c === "/") return true;
    }
    return false;
  }

  function regexCanStart(afterControlParen: boolean): boolean {
    if (afterControlParen) return true;
    let previous = index - 1;
    while (previous >= 0 && /\s/.test(source[previous] as string)) previous--;
    if (previous < 0 || /[([{,:;=!?&|+\-*%^~<>]/.test(source[previous] as string)) return true;
    // After `)` or `}` a slash is ambiguous (control header, block end, or
    // division). Conservative mode masks it as a regex so that nothing hidden
    // behind an ambiguous slash can be accepted as executable source.
    const keyword = source.slice(0, previous + 1).match(/[A-Za-z_$][\w$]*$/)?.[0];
    if (keyword !== undefined && REGEX_PRECEDING_KEYWORDS.has(keyword)) {
      // A property name after `.` or `?.` is not a statement keyword.
      let before = previous - keyword.length;
      while (before >= 0 && /\s/.test(source[before] as string)) before--;
      if (before < 0 || source[before] !== ".") return true;
    }
    // Ambiguous after a value-ending token: division, a block end, or (after a
    // line break, through ASI) the start of a regex statement.
    if (conservative && /[)}\]\w$]/.test(source[previous] as string)) {
      return /[\r\n]/.test(source.slice(previous + 1, index)) || closesOnLine();
    }
    return false;
  }

  function regularExpression(): void {
    const start = index++;
    let inCharacterClass = false;
    while (index < source.length) {
      const char = source[index] as string;
      if (char === "\\") {
        index += Math.min(2, source.length - index);
      } else if (char === "\n" || char === "\r") {
        break;
      } else if (char === "[") {
        inCharacterClass = true;
        index++;
      } else if (char === "]") {
        inCharacterClass = false;
        index++;
      } else if (char === "/" && !inCharacterClass) {
        index++;
        while (index < source.length && /[A-Za-z]/.test(source[index] as string)) index++;
        break;
      } else {
        index++;
      }
    }
    blank(start, index);
  }

  function code(stopAtBrace: boolean): void {
    let nestedBraces = 0;
    const controlParens: boolean[] = [];
    const controlKeywords = new Set(["catch", "for", "if", "switch", "while", "with"]);
    // A regex literal can begin a statement immediately after a control header,
    // unlike a division operator after an ordinary parenthesized expression.
    let pendingControlParen = false;
    let afterControlParen = false;
    let lastTokenKind: "member" | "other" = "other";

    while (index < source.length) {
      const char = source[index] as string;
      const next = source[index + 1];
      if (char === "'" || char === '"') {
        pendingControlParen = false;
        afterControlParen = false;
        lastTokenKind = "other";
        quoted(char);
      } else if (char === "`") {
        pendingControlParen = false;
        afterControlParen = false;
        lastTokenKind = "other";
        template();
      } else if (char === "/" && next === "/") {
        const start = index;
        index += 2;
        while (index < source.length && source[index] !== "\n") index++;
        blank(start, index);
      } else if (char === "/" && next === "*") {
        const start = index;
        index += 2;
        while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) index++;
        index = Math.min(source.length, index + 2);
        blank(start, index);
      } else if (/\s/.test(char)) {
        index++;
      } else if (char === "/" && regexCanStart(afterControlParen)) {
        regularExpression();
        pendingControlParen = false;
        afterControlParen = false;
        lastTokenKind = "other";
      } else if (char === "/") {
        index++;
        pendingControlParen = false;
        afterControlParen = false;
        lastTokenKind = "other";
      } else if (/[A-Za-z_$]/.test(char)) {
        const start = index++;
        while (index < source.length && /[\w$]/.test(source[index] as string)) index++;
        const word = source.slice(start, index);
        const forAwaitModifier: boolean = word === "await" && pendingControlParen;
        pendingControlParen = forAwaitModifier || (controlKeywords.has(word) && lastTokenKind !== "member");
        afterControlParen = false;
        lastTokenKind = "other";
      } else if (char === "(") {
        controlParens.push(pendingControlParen);
        pendingControlParen = false;
        afterControlParen = false;
        lastTokenKind = "other";
        index++;
      } else if (char === ")") {
        afterControlParen = controlParens.pop() ?? false;
        pendingControlParen = false;
        lastTokenKind = "other";
        index++;
      } else if (char === "." || (char === "?" && next === ".")) {
        pendingControlParen = false;
        afterControlParen = false;
        lastTokenKind = "member";
        index += char === "?" ? 2 : 1;
      } else if (stopAtBrace && char === "{") {
        nestedBraces++;
        pendingControlParen = false;
        afterControlParen = false;
        lastTokenKind = "other";
        index++;
      } else if (stopAtBrace && char === "}") {
        if (nestedBraces === 0) {
          blank(index, index + 1);
          index++;
          return;
        }
        nestedBraces--;
        pendingControlParen = false;
        afterControlParen = false;
        lastTokenKind = "other";
        index++;
      } else {
        pendingControlParen = false;
        afterControlParen = false;
        lastTokenKind = "other";
        index++;
      }
    }
  }

  code(false);
  return chars.join("");
}

function harnessEnvScope(path: string): boolean {
  return (
    isCode(path) &&
    (under("tests/supabase")(path) ||
      path === "vitest.supabase.config.ts" ||
      path === "tests/fixtures/approved-project-allowlist.ts")
  );
}

function pgsslNamesEnumerationPattern(): RegExp {
  return new RegExp(
    `\\b(?:const|let)\\s+${IDENT}\\s*=\\s*${escapeRegExp(OBJECT_KEYS_PROCESS_ENV)}\\.filter\\(\\s*\\(\\s*(${IDENT})\\s*\\)\\s*=>\\s*\\1\\s*\\.\\s*toUpperCase\\(\\s*\\)\\s*\\.\\s*startsWith\\(\\s*(['"])${escapeRegExp(PGSSL_PREFIX)}\\2\\s*\\)\\s*\\)\\s*;?`,
    "g",
  );
}

/**
 * Rejects environment access in the Tier 2 harness, except for the exact,
 * name-only PGSSL enumeration and literal reads in its single boundary file.
 */
function findHarnessEnvAccess(text: string, path: string): number[] {
  const normalizedPath = normalizeWorkspacePath(path);
  const isBoundary = normalizedPath === HARNESS_ENV_BOUNDARY_PATH;
  const codeText = maskNonCode(text);
  const violations: number[] = [];

  const processModules = new Set([PROCESS_NAME, NODE_PROCESS_NAME]);
  for (const ref of extractImports(text)) {
    if (processModules.has(ref.specifier)) violations.push(ref.line);
  }

  const processAlias = new RegExp(
    `(?:\\b(?:const|let|var)\\s+)?${IDENT}\\s*=\\s*${PROCESS_NAME}\\b(?!\\s*\\.)`,
    "g",
  );
  const globalProcessAlias = new RegExp(
    `(?:\\b(?:const|let|var)\\s+)?${IDENT}\\s*=\\s*(?:globalThis|global)\\s*\\.\\s*${PROCESS_NAME}\\b`,
    "g",
  );
  const globalAlias = new RegExp(`(?:\\b(?:const|let|var)\\s+)?${IDENT}\\s*=\\s*globalThis\\b`, "g");
  const destructuredProcess = new RegExp(`\\}\\s*=\\s*(?:(?:globalThis|global)\\s*\\.\\s*)?${PROCESS_NAME}\\b`, "g");
  const destructuredGlobal = new RegExp(`\\}\\s*=\\s*(?:globalThis|global)\\b`, "g");
  const arrayProcessAlias = new RegExp(`\\]\\s*=\\s*\\[\\s*${PROCESS_NAME}\\b`, "g");
  for (const pattern of [
    processAlias,
    globalProcessAlias,
    globalAlias,
    destructuredProcess,
    destructuredGlobal,
    arrayProcessAlias,
  ]) {
    violations.push(...regexRanges(codeText, pattern).map(({ start }) => lineAt(codeText, start)));
  }

  const optionalEnv = new RegExp(
    `\\b${PROCESS_NAME}\\s*\\?\\s*\\.\\s*(?:env\\b|\\[)|\\b${PROCESS_NAME}\\s*\\.\\s*env\\s*\\?\\s*(?:\\.|\\[)|\\b(?:globalThis|global)\\s*\\?\\s*\\.\\s*(?:${PROCESS_NAME}\\b|\\[)|\\bimport\\s*\\.\\s*meta\\s*\\?\\s*\\.\\s*env\\b`,
    "g",
  );
  const computedProcess = new RegExp(
    `\\b${PROCESS_NAME}\\s*(?:\\?\\s*)?\\[\\s*(?!(['"\`])env\\1\\s*\\])`,
    "g",
  );
  const unresolvedGlobalProcess = new RegExp(`\\b(?:globalThis|global)\\s*\\[`, "g");
  for (const pattern of [optionalEnv, computedProcess, unresolvedGlobalProcess]) {
    violations.push(...regexRanges(codeText, pattern).map(({ start }) => lineAt(codeText, start)));
  }

  let remainingCode = codeText;
  if (isBoundary) {
    // A permitted expression must start in code under both the normal and the
    // conservative (ambiguous-slash-as-regex) masks, so a regex literal
    // cannot impersonate it however the surrounding slash is classified.
    const strictCode = maskNonCode(text, true);
    const wholeCode = maskNonCode(text, false, true);
    const wholeStrictCode = maskNonCode(text, true, true);
    const executableAt = (position: number): boolean =>
      codeText[position] === text[position] && strictCode[position] === text[position];
    // The start must be code (not a string, comment or regex) and no character
    // of the whole match may lie in a comment or regex under either mask.
    const executableRange = ({ start, end }: TextRange): boolean =>
      executableAt(start) &&
      wholeCode.slice(start, end) === text.slice(start, end) &&
      wholeStrictCode.slice(start, end) === text.slice(start, end);
    const enumerationPattern = new RegExp(escapeRegExp(OBJECT_KEYS_PROCESS_ENV), "g");
    const enumerations = regexRanges(codeText, enumerationPattern);
    const strictEnumerations = regexRanges(strictCode, enumerationPattern);
    const validEnumerations = regexRanges(text, pgsslNamesEnumerationPattern()).filter(
      (range) =>
        executableRange(range) &&
        enumerations.some((e) => e.start >= range.start && e.end <= range.end) &&
        strictEnumerations.some((e) => e.start >= range.start && e.end <= range.end),
    );
    if (enumerations.length !== 1 || strictEnumerations.length !== 1 || validEnumerations.length !== 1) {
      const location = enumerations[0]?.start ?? 0;
      violations.push(lineAt(codeText, location));
    } else {
      remainingCode = blankRanges(remainingCode, validEnumerations);
    }

    const allowedReadRanges: TextRange[] = [];
    for (const name of HARNESS_ENV_ALLOWED_NAMES) {
      const escapedName = escapeRegExp(name);
      const patterns = [
        new RegExp(`(?<![\\w$.])${PROCESS_NAME}\\s*\\.\\s*env\\s*\\.\\s*${escapedName}(?![\\w$])`, "g"),
        new RegExp(`(?<![\\w$.])${PROCESS_NAME}\\s*\\.\\s*env\\s*\\[\\s*(['"\`])${escapedName}\\1\\s*\\]`, "g"),
      ];
      const ranges = patterns
        .flatMap((pattern) => regexRanges(text, pattern))
        .filter(executableRange);
      if (ranges.length === 0) violations.push(0);
      allowedReadRanges.push(...ranges);
    }
    remainingCode = blankRanges(remainingCode, allowedReadRanges);
  }

  const processReferences = new RegExp(`\\b${PROCESS_NAME}\\b`, "g");
  violations.push(...regexRanges(remainingCode, processReferences).map(({ start }) => lineAt(remainingCode, start)));
  violations.push(...extractEnvReads(remainingCode).map((read) => read.line));
  return uniqueSorted(violations);
}

const SUPABASE_PKG = j("@supa", "base/");

/** Builds the file detectors. Every pattern and control is assembled at run time. */
function buildFileDetectors(): FileDetector[] {
  const envDot = (name: string): string => j(PROC, ".env.", name);
  const secretName = SECRET_VARIABLE_NAMES[0] as string;

  return [
    {
      // Req 17.11: every scanned text file, including documentation (prose
      // that names a variable is not a read and is not matched).
      id: "secret-env-read",
      appliesTo: () => true,
      find: (text, path) => {
        const isBoundary = normalizeWorkspacePath(path) === HARNESS_ENV_BOUNDARY_PATH;
        return envReadLines(
          text,
          (read) =>
            !(isBoundary && read.name === HARNESS_DATABASE_URL_NAME) &&
            read.name !== null &&
            isSecretVariableName(read.name),
        );
      },
      control: { path: "lib/example.ts", text: `const k = ${envDot(secretName)};\n` },
    },
    {
      id: "harness-env-access",
      appliesTo: harnessEnvScope,
      find: findHarnessEnvAccess,
      control: {
        path: "tests/supabase/example.ts",
        text: `const url = ${PROC}.env.${HARNESS_ENV_ALLOWED_NAMES[1]};\n`,
      },
    },
    {
      id: "database-url-read",
      appliesTo: (p) => isCode(p) && isRuntimeScope(p),
      find: (text) => envReadLines(text, (r) => r.name === null || r.name.includes(DATABASE_URL_MARKER)),
      control: { path: "app/example.ts", text: `const u = ${envDot(j("DATABASE_", "URL"))};\n` },
    },
    {
      id: "client-non-public-env-read",
      appliesTo: isCode,
      find: (text) =>
        hasUseClientDirective(text) ? envReadLines(text, (r) => r.name === null || !r.name.startsWith(PUBLIC_PREFIX)) : [],
      control: { path: "components/example.tsx", text: `"${USE_CLIENT}";\nconst m = ${envDot("NODE_ENV")};\n` },
    },
    {
      id: "public-prefixed-secret-name",
      appliesTo: (p) => isCode(p) || CONFIG_EXTENSION.test(p),
      find: (text) => {
        const re = new RegExp(`${PUBLIC_PREFIX}([A-Z0-9_]+)`, "g");
        const found: number[] = [];
        let m: RegExpExecArray | null;
        while ((m = re.exec(text)) !== null) {
          const rest = m[1] as string;
          if (isSecretVariableName(rest) || rest.includes(DATABASE_URL_MARKER)) found.push(lineAt(text, m.index));
        }
        return uniqueSorted(found);
      },
      control: { path: "next.config.ts", text: `const v = "${PUBLIC_PREFIX}${secretName}";\n` },
    },
    {
      id: "missing-server-only",
      appliesTo: (p) =>
        isCode(p) && SERVER_ONLY_DIRECTORIES.some((d) => under(d)(p)) && !SERVER_ONLY_EXCEPTIONS.includes(p),
      find: (text) => (new RegExp(`^\\s*import\\s+(['"])${j("server", "-only")}\\1\\s*;?`, "m").test(text) ? [] : [0]),
      control: { path: "lib/db/example.ts", text: "export const x = 1;\n" },
    },
    {
      id: "get-session-call",
      appliesTo: (p) => isCode(p) && (under("lib/auth")(p) || under("lib/db")(p) || p === "lib/supabase/proxy.ts"),
      find: regexFinder([new RegExp(`\\b${j("get", "Session")}\\s*\\(`)]),
      control: { path: "lib/auth/example.ts", text: `await client.auth.${j("get", "Session")}();\n` },
    },
    {
      id: "console-call",
      appliesTo: (p) => isCode(p) && (under("lib/db")(p) || under("lib/supabase")(p)),
      find: regexFinder([new RegExp(`\\b${j("con", "sole")}\\s*\\.\\s*[A-Za-z_$]`)]),
      control: { path: "lib/db/example.ts", text: `${j("con", "sole")}.log(1);\n` },
    },
    {
      id: "content-imports-data-layer",
      appliesTo: (p) => isCode(p) && under("lib/content")(p),
      find: (text, path) =>
        importLinesMatching(
          text,
          path,
          (t) => t === "lib/db" || t.startsWith("lib/db/") || t === "lib/supabase" || t.startsWith("lib/supabase/"),
        ),
      control: { path: "lib/content/example.ts", text: 'import { x } from "@/lib/db/example";\n' },
    },
    {
      id: "contact-message-write",
      appliesTo: isCode,
      find: regexFinder([
        new RegExp(`\\.from\\(\\s*(['"\`])${j("contact_", "messages")}\\1\\s*\\)\\s*\\.\\s*(?:insert|upsert)\\b`),
        new RegExp(`\\binsert\\s+into\\s+(?:"?public"?\\.)?"?${j("contact_", "messages")}\\b`, "i"),
      ]),
      control: { path: "lib/example.ts", text: `await c.from("${j("contact_", "messages")}").insert({});\n` },
    },
    {
      id: "storage-upload",
      appliesTo: isCode,
      find: regexFinder([new RegExp(`\\.\\s*(?:${j("up", "load")}|${j("up", "loadToSignedUrl")}|${j("createSigned", "UploadUrl")})\\s*\\(`)]),
      control: { path: "lib/example.ts", text: `await bucket.${j("up", "load")}(path, file);\n` },
    },
    {
      id: "public-write-endpoint",
      appliesTo: (p) => isCode(p) && (under("app")(p) || under("components")(p) || under("lib")(p)),
      find: (text, path) => {
        const lines = matchIndexes(text, directivePattern(USE_SERVER)).map((i) => lineAt(text, i));
        if (under("app")(path) && /^route\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(basename(path))) {
          const methods = "(?:POST|PUT|PATCH|DELETE)";
          lines.push(
            ...regexFinder([
              new RegExp(`\\bexport\\s+(?:async\\s+)?function\\s+${methods}\\b`),
              new RegExp(`\\bexport\\s+(?:const|let|var)\\s+${methods}\\b`),
              new RegExp(`\\bexport\\s*\\{[^}]*\\b${methods}\\b[^}]*\\}`),
            ])(text),
          );
        }
        return uniqueSorted(lines);
      },
      control: { path: "app/api/example/route.ts", text: "export async function POST() {}\n" },
    },
    {
      id: "auth-route-name",
      appliesTo: (p) => under("app")(p),
      find: (_text, path) => {
        const segments = path.split("/").slice(1);
        const file = segments.pop() ?? "";
        const stem = (file.split(".")[0] ?? "").toLowerCase();
        const fileHit = [j("log", "in"), j("sign", "up"), j("regis", "ter")].includes(stem);
        const dirHit = segments.some((s) => [j("sign", "up"), j("sign", "-up"), j("regis", "ter")].includes(s.toLowerCase()));
        return fileHit || dirHit ? [0] : [];
      },
      control: { path: `app/${j("sign", "up")}/page.tsx`, text: "export default function P() {}\n" },
    },
    {
      id: "repository-imports-client-factory",
      appliesTo: (p) => isCode(p) && under("lib/db")(p),
      find: (text, path) => {
        const factories = ["public", "server", "client", "proxy", "admin"].map((n) => `lib/supabase/${n}`);
        const byImport = importLinesMatching(
          text,
          path,
          (t, s) => factories.includes(stripCodeExtension(t)) || s === j(SUPABASE_PKG, "ssr"),
        );
        const createClient = regexFinder([
          new RegExp(`\\bimport\\s+(?!type\\b)\\{[^}]*\\bcreateClient\\b[^}]*\\}\\s*from\\s*(['"])${escapeRegExp(j(SUPABASE_PKG, "supabase-js"))}\\1`),
        ])(text);
        return uniqueSorted([...byImport, ...createClient]);
      },
      control: { path: "lib/db/example.ts", text: 'import { createServerClient } from "@/lib/supabase/server";\n' },
    },
    {
      id: "credential-database-url",
      appliesTo: () => true,
      find: regexFinder([new RegExp(`\\b${j("post", "gres")}(?:ql)?:\\/\\/[^\\s\\/@:'"\`]+:[^\\s\\/@'"\`]*@`, "i")]),
      control: { path: "docs/example.md", text: `${j("post", "gres")}://${j("us", "er")}:${j("pa", "ss")}@example.test/db\n` },
    },
    {
      id: "untyped-any",
      appliesTo: (p) => /\.(?:ts|tsx|mts|cts)$/.test(p) && under("lib/db")(p),
      find: findUntypedAny,
      control: { path: "lib/db/example.ts", text: "export function f(x: any) { return x; }\n" },
    },
    {
      id: "weakened-tls",
      appliesTo: isTlsScope,
      find: regexFinder([
        new RegExp(`\\b${j("reject", "Unauthorized")}['"]?\\s*[:=]\\s*(?:false\\b|0\\b|!1\\b|['"]false['"])`),
        new RegExp(`\\b${j("checkServer", "Identity")}['"]?\\s*[:=(]`),
        new RegExp(`\\b${j("ssl", "mode")}\\s*=\\s*${j("dis", "able")}\\b`, "i"),
        new RegExp(`\\b${j("NODE_TLS_", "REJECT_", "UNAUTHORIZED")}['"\`\\]]{0,2}\\s*(?:=(?!=)|:)`),
        new RegExp(`\\bstubEnv\\s*\\(\\s*['"\`]${j("NODE_TLS_", "REJECT_", "UNAUTHORIZED")}`),
      ]),
      control: { path: "tests/example.test.ts", text: `const o = { ${j("reject", "Unauthorized")}: ${j("fal", "se")} };\n` },
    },
    {
      id: "database-connection-outside-helper",
      appliesTo: (p) => under("tests")(p) && p !== DB_HELPER_PATH,
      find: regexFinder([
        new RegExp(`\\bfrom\\s*(['"\`])(?:${pgModuleAlternation})\\1`),
        new RegExp(`\\bimport\\s*(['"\`])(?:${pgModuleAlternation})\\1`),
        new RegExp(`\\b(?:require|import)\\s*\\(\\s*(['"\`])(?:${pgModuleAlternation})\\1\\s*\\)`),
        new RegExp(`\\bnew\\s+(?:${IDENT}\\s*\\.\\s*)?(?:${j("Cli", "ent")}|${j("Po", "ol")})\\s*\\(`),
        new RegExp(`\\b(?:tls|net)\\s*\\.\\s*(?:connect|createConnection)\\s*\\(`),
      ]),
      control: { path: "tests/example.test.ts", text: `import pg from "${PG_MODULES[0]}";\n` },
    },
    {
      id: "transaction-control-in-supabase-tests",
      appliesTo: under("tests/supabase"),
      find: regexFinder([
        new RegExp(`\\b(?:${j("COM", "MIT")}|${j("TRUN", "CATE")}|${j("DR", "OP")})\\b`, "i"),
        new RegExp(j("auto", "commit"), "i"),
      ]),
      control: { path: "tests/supabase/example.supabase.spec.ts", text: `await q("${j("COM", "MIT")}");\n` },
    },
    {
      id: "database-url-command-argument",
      appliesTo: under("scripts"),
      find: (text) => {
        const lines = regexFinder([new RegExp(`--${j("db", "-url")}\\b`), new RegExp(`--${j("re", "mote")}\\b`)])(text);
        text.split(/\r?\n/).forEach((line, i) => {
          if (line.includes(DATABASE_URL_MARKER) && /\b(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|fork)\s*\(/.test(line)) {
            lines.push(i + 1);
          }
        });
        return uniqueSorted(lines);
      },
      control: { path: "scripts/example.mjs", text: `run("supabase db push --${j("db", "-url")} x");\n` },
    },
  ];
}

export const FILE_DETECTORS: readonly FileDetector[] = buildFileDetectors();

/** Runs every applicable file detector over one file. */
export function scanFileText(path: string, text: string): Violation[] {
  const normalized = normalizeWorkspacePath(path) ?? path;
  const violations: Violation[] = [];
  for (const detector of FILE_DETECTORS) {
    if (!detector.appliesTo(normalized)) continue;
    for (const line of detector.find(text, normalized)) {
      violations.push({
        check: detector.id,
        path: normalized,
        line: line === 0 ? undefined : line,
        reason: "prohibited pattern",
      });
    }
  }
  return violations;
}

// ---------------------------------------------------------------------------
// Supabase directory, seed and roles (Req 2.14 to 2.18 and 2.22)
// ---------------------------------------------------------------------------

/** Lexical state carried from one line to the next. */
type TomlLexMode = "normal" | "multiline-basic" | "multiline-literal";

/**
 * Finds the end of a multi-line string body that starts at `from`. Returns
 * the index after the closing delimiter, or -1 when the string continues on
 * the next line. A closing delimiter may be preceded by one or two quotes
 * that belong to the string (TOML 1.0), so a run of up to five quotes ends
 * it. In basic strings a backslash escapes the next character.
 */
function multilineEnd(line: string, from: number, quote: '"' | "'"): number {
  let i = from;
  while (i < line.length) {
    if (quote === '"' && line[i] === "\\") {
      i += 2;
      continue;
    }
    if (line[i] === quote && line[i + 1] === quote && line[i + 2] === quote) {
      let run = 3;
      while (run < 5 && line[i + run] === quote) run++;
      return i + run;
    }
    i++;
  }
  return -1;
}

type TomlLexedLine = { code: string; endMode: TomlLexMode; brackets: number };

/**
 * Lexes one line from `startMode`: returns the text outside comments (string
 * contents kept, so keys can be parsed), the mode at the end of the line, and
 * the net count of `[`/`{` minus `]`/`}` outside strings and comments.
 */
export function lexTomlLine(line: string, startMode: TomlLexMode): TomlLexedLine {
  let i = 0;
  if (startMode !== "normal") {
    const end = multilineEnd(line, 0, startMode === "multiline-basic" ? '"' : "'");
    if (end === -1) return { code: "", endMode: startMode, brackets: 0 };
    i = end;
  }
  let code = "";
  let brackets = 0;
  while (i < line.length) {
    const c = line[i] as string;
    if (c === "#") break;
    if ((c === '"' || c === "'") && line[i + 1] === c && line[i + 2] === c) {
      const end = multilineEnd(line, i + 3, c);
      if (end === -1) {
        code += line.slice(i);
        return { code, endMode: c === '"' ? "multiline-basic" : "multiline-literal", brackets };
      }
      code += line.slice(i, end);
      i = end;
      continue;
    }
    if (c === '"' || c === "'") {
      let k = i + 1;
      while (k < line.length && line[k] !== c) k += c === '"' && line[k] === "\\" ? 2 : 1;
      code += line.slice(i, Math.min(k + 1, line.length));
      i = k + 1;
      continue;
    }
    if (c === "[" || c === "{") brackets++;
    else if (c === "]" || c === "}") brackets--;
    code += c;
    i++;
  }
  return { code, endMode: "normal", brackets };
}

const TOML_SIMPLE_ESCAPES: Readonly<Record<string, string>> = {
  b: "\b",
  t: "\t",
  n: "\n",
  f: "\f",
  r: "\r",
  '"': '"',
  "\\": "\\",
};

/**
 * Parses a TOML 1.0 key into segments (bare, "basic" or 'literal'), or null.
 * Basic segments decode the TOML 1.0 escapes only (`\b \t \n \f \r \" \\`,
 * `\uXXXX`, `\UXXXXXXXX`); any other escape makes the key unclassified.
 */
export function parseTomlKey(keyText: string): string[] | null {
  const s = keyText;
  const segments: string[] = [];
  let i = 0;
  const skipSpace = (): void => {
    while (i < s.length && (s[i] === " " || s[i] === "\t")) i++;
  };
  skipSpace();
  if (i >= s.length) return null;
  for (;;) {
    skipSpace();
    const c = s[i];
    if (c === '"') {
      let value = "";
      i++;
      let closed = false;
      while (i < s.length) {
        const d = s[i] as string;
        if (d === "\\") {
          const next = s[i + 1] ?? "";
          const simple = TOML_SIMPLE_ESCAPES[next];
          if (simple !== undefined) {
            value += simple;
            i += 2;
            continue;
          }
          const width = next === "u" ? 4 : next === "U" ? 8 : 0;
          const hex = s.slice(i + 2, i + 2 + width);
          if (width === 0 || !new RegExp(`^[0-9A-Fa-f]{${width}}$`).test(hex)) return null;
          const codePoint = parseInt(hex, 16);
          if (codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) return null;
          value += String.fromCodePoint(codePoint);
          i += 2 + width;
          continue;
        }
        if (d === '"') {
          closed = true;
          i++;
          break;
        }
        value += d;
        i++;
      }
      if (!closed) return null;
      segments.push(value);
    } else if (c === "'") {
      const end = s.indexOf("'", i + 1);
      if (end === -1) return null;
      segments.push(s.slice(i + 1, end));
      i = end + 1;
    } else {
      const m = /^[A-Za-z0-9_-]+/.exec(s.slice(i));
      if (!m) return null;
      segments.push(m[0]);
      i += m[0].length;
    }
    skipSpace();
    if (i >= s.length) return segments;
    if (s[i] !== ".") return null;
    i++;
  }
}

function indexOutsideQuotes(text: string, target: string): number {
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
    else if (c === target) return i;
  }
  return -1;
}

function isSeedPath(segments: readonly string[]): boolean {
  return segments.length >= 2 && segments[0] === "db" && segments[1] === "seed";
}

/**
 * Line-oriented seed check for `supabase/config.toml` (Req 2.16, 2.18, 2.22).
 *
 * It reads one line at a time and carries lexical state between lines:
 * whether a multi-line string is open, how many `[`/`{` are still open in a
 * value, and the current table. Only a line that starts outside any string and
 * outside any open value is a statement; comments (`#` outside strings) and
 * all string contents are never classified. A statement reports an active
 * seed configuration when it is:
 *   (a) a table or array-of-tables header whose key path begins `db.seed`;
 *   (b) a key whose full path (current table plus key) begins `db.seed`;
 *   (c) a key assigned to `seed` under `[db]` or `[[db]]` (also (b)), or an
 *       inline table assigned to `db` at the top level.
 * Keys are bare, basic or literal segments with TOML 1.0 escapes.
 *
 * It does not validate TOML and never rejects a file for a construct it cannot
 * classify (Req 2.22): such a line produces no finding. For malformed input
 * the lexical state can differ from the author's intent (for example after an
 * unterminated multi-line string), which is the limitation recorded under
 * Req 2.18. Tests check this function against a TOML parser used as an
 * oracle; this module itself imports no parser.
 */
export function checkSeedToml(text: string, path = "supabase/config.toml"): Violation[] {
  const violations: Violation[] = [];
  let table: string[] | null = [];
  let mode: TomlLexMode = "normal";
  let depth = 0;
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, index) => {
    const atStatement = mode === "normal" && depth === 0;
    const lexed = lexTomlLine(raw, mode);
    mode = lexed.endMode;
    if (!atStatement) {
      depth = Math.max(0, depth + lexed.brackets);
      return;
    }
    const active = (): void => {
      violations.push({ check: "active-seed-configuration", path, line: index + 1, reason: "active seed configuration" });
    };
    const code = lexed.code.trim();
    if (code === "") return;

    if (code.startsWith("[")) {
      // A header never opens a value. Its key is the text up to the first
      // closing bracket outside quotes (or the end of a damaged header).
      depth = 0;
      const open = code.startsWith("[[") ? 2 : 1;
      const rest = code.slice(open);
      const close = indexOutsideQuotes(rest, "]");
      const segments = parseTomlKey(close === -1 ? rest : rest.slice(0, close));
      table = segments;
      if (segments !== null && isSeedPath(segments)) active();
      return;
    }

    depth = Math.max(0, lexed.brackets);
    const eq = indexOutsideQuotes(code, "=");
    if (eq <= 0 || table === null) return;
    const key = parseTomlKey(code.slice(0, eq));
    if (key === null) return;
    const full = [...table, ...key];
    if (isSeedPath(full)) return active();
    if (full.length === 1 && full[0] === "db" && code.slice(eq + 1).trim().startsWith("{")) return active();
  });
  return violations;
}

/** The Req 2.22 configuration-file rule, the seed and roles files, and the seed check. */
export function checkSupabaseDirectory(fs: FsAccess): Violation[] {
  const violations: Violation[] = [];
  const fail = (path: string, check: string, reason: string): void => {
    violations.push({ check, path, reason });
  };

  const top = fs.lstat("supabase");
  if (top.status === "absent") return violations;
  if (top.status === "error") {
    fail("supabase", "supabase-lookup-error", "lookup failed for a reason other than not found");
    return violations;
  }
  if (top.kind !== "directory") {
    fail("supabase", "supabase-not-directory", `supabase is not a directory (${top.kind})`);
    return violations;
  }
  const listing = fs.readDir("supabase");
  if (!listing.ok) {
    fail("supabase", "supabase-unlistable", "supabase directory cannot be listed");
    return violations;
  }

  const entries = listing.entries;
  for (const entry of entries) {
    if (entry.kind === "unknown") fail(`supabase/${entry.name}`, "supabase-entry-type-unknown", "entry type cannot be determined");
    const lower = entry.name.toLowerCase();
    if (lower === "seed.sql") fail(`supabase/${entry.name}`, "seed-file-present", "a seed file must not exist");
    if (lower === "roles.sql") fail(`supabase/${entry.name}`, "roles-file-present", "a roles file must not exist");
  }

  const configEntries = entries.filter((e) => e.name.toLowerCase().startsWith("config."));
  const unsupported = configEntries.filter((e) => e.name !== "config.toml");
  for (const e of unsupported) {
    fail(`supabase/${e.name}`, "unsupported-config-file", `unsupported configuration file (${e.kind})`);
  }
  const toml = configEntries.find((e) => e.name === "config.toml");
  if (toml === undefined) return violations;
  if (unsupported.length > 0) {
    fail("supabase/config.toml", "conflicting-config-files", "config.toml exists together with another config.* entry");
  }
  if (toml.kind !== "file") {
    fail("supabase/config.toml", "config-not-regular", `config.toml is not a regular file (${toml.kind})`);
    return violations;
  }
  const read = fs.readText("supabase/config.toml");
  if (!read.ok) {
    fail("supabase/config.toml", "config-unreadable", "config.toml cannot be read as text");
    return violations;
  }
  return [...violations, ...checkSeedToml(read.text)];
}

// ---------------------------------------------------------------------------
// Commands: package.json scripts and executable snippets (Req 2.12, 2.17, 23.7 to 23.9, 25.9)
// ---------------------------------------------------------------------------

export const SHELL_LABELS: readonly string[] = [
  "sh",
  "bash",
  "zsh",
  "shell",
  "console",
  "shellsession",
  "powershell",
  "pwsh",
  "ps1",
  "ps",
  "cmd",
  "bat",
  "batch",
];

/** The prohibited command forms found in one command line (fixed reason texts only). */
export function checkCommandLine(command: string): string[] {
  const reasons: string[] = [];
  const supabase = j("supa", "base");
  for (const rawSegment of command.split(/&&|\|\||[;|\n]/)) {
    let s = rawSegment.trim();
    s = s.replace(/^(?:PS\b[^>]*>|[$>])\s*/, "");
    for (;;) {
      const before = s;
      s = s.replace(/^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/, "");
      s = s.replace(/^(?:sudo|npx|bunx|pnpm\s+(?:dlx|exec)|yarn(?:\s+dlx)?|npm\s+exec(?:\s+--)?)\s+(?:(?:--yes|-y)\s+)?/i, "");
      if (s === before) break;
    }
    const lower = s.toLowerCase();
    if (new RegExp(`^${supabase}\\s+${j("log", "in")}\\b`).test(lower)) reasons.push("supabase login");
    if (new RegExp(`^${supabase}\\s+${j("li", "nk")}\\b`).test(lower)) reasons.push("supabase link");
    if ((new RegExp(`^${supabase}\\b`).test(lower) || /^db\s/.test(lower)) && new RegExp(`\\bdb\\s+${j("re", "set")}\\b`).test(lower)) {
      reasons.push("db reset");
    }
    if (new RegExp(`^${j("doc", "ker")}(?:-compose)?\\b`).test(lower)) reasons.push("docker");
    if (new RegExp(`--include-${j("se", "ed")}\\b`).test(lower)) reasons.push("--include-seed");
    if (new RegExp(`--include-${j("ro", "les")}\\b`).test(lower)) reasons.push("--include-roles");
  }
  return reasons;
}

/** Checks the `scripts` entries of package.json. */
export function checkPackageScripts(jsonText: string, path = "package.json"): Violation[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return [{ check: "package-json-unparseable", path, reason: "package.json is not valid JSON" }];
  }
  const scripts = (parsed as { scripts?: unknown }).scripts;
  if (scripts === undefined) return [];
  if (scripts === null || typeof scripts !== "object") {
    return [{ check: "package-scripts-invalid", path, reason: "scripts is not an object" }];
  }
  const violations: Violation[] = [];
  for (const [name, value] of Object.entries(scripts as Record<string, unknown>)) {
    if (typeof value !== "string") {
      violations.push({ check: "package-scripts-invalid", path, reason: `script "${name}" is not a string` });
      continue;
    }
    for (const reason of checkCommandLine(value)) {
      violations.push({ check: "forbidden-command", path, reason: `script "${name}": ${reason}` });
    }
    const urlArgument = new RegExp(
      `--${j("db", "-url")}\\b|--${j("re", "mote")}\\b|${DATABASE_URL_MARKER}|\\b${j("post", "gres")}(?:ql)?:\\/\\/`,
      "i",
    );
    if (urlArgument.test(value)) {
      violations.push({ check: "database-url-command-argument", path, reason: `script "${name}" may pass a database URL` });
    }
  }
  return violations;
}

/** Checks executable fenced code blocks in Markdown (prose and inline code are ignored). */
export function checkCommandSnippets(markdown: string, path: string): Violation[] {
  const violations: Violation[] = [];
  const lines = markdown.split(/\r?\n/);
  let fence: { char: string; length: number; label: string; executable: boolean } | null = null;
  lines.forEach((line, index) => {
    if (fence === null) {
      const open = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/.exec(line);
      if (open) {
        const marker = open[1] as string;
        const label = (open[2] ?? "").toLowerCase();
        fence = { char: marker[0] as string, length: marker.length, label, executable: label === "" || SHELL_LABELS.includes(label) };
      }
      return;
    }
    const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
    if (close && (close[1] as string)[0] === fence.char && (close[1] as string).length >= fence.length) {
      fence = null;
      return;
    }
    if (!fence.executable) return;
    const t = line.trim();
    if (t === "" || t.startsWith("#")) return;
    if ((fence.label === "cmd" || fence.label === "bat" || fence.label === "batch") && (/^rem\b/i.test(t) || t.startsWith("::"))) return;
    for (const reason of checkCommandLine(t)) {
      violations.push({ check: "forbidden-command", path, line: index + 1, reason });
    }
  });
  return violations;
}

// ---------------------------------------------------------------------------
// Detector health (an empty or never-matching detector is a failure)
// ---------------------------------------------------------------------------

export function checkDetectorHealth(detectors: readonly FileDetector[] = FILE_DETECTORS): Violation[] {
  const violations: Violation[] = [];
  const fail = (id: string): void => {
    violations.push({ check: "detector-health", path: "tests/support/tier1-scan.ts", reason: `detector "${id}" did not detect its positive control` });
  };
  if (detectors.length === 0) fail("(none)");
  for (const d of detectors) {
    if (!d.appliesTo(d.control.path) || d.find(d.control.text, d.control.path).length === 0) fail(d.id);
  }
  if (checkSeedToml("[db.seed]\n").length === 0) fail("seed-toml");
  if (checkCommandLine(j("supa", "base ", "log", "in")).length === 0) fail("forbidden-command");
  if (checkCommandSnippets(["```", j("doc", "ker run x"), "```"].join("\n"), "docs/x.md").length === 0) fail("command-snippets");
  const graph = new Map<string, string>([
    ["components/x.tsx", `"${USE_CLIENT}";\nimport { y } from "./y";\n`],
    ["components/y.ts", 'import { z } from "@/lib/db/z";\n'],
    ["lib/db/z.ts", "export const z = 1;\n"],
  ]);
  if (checkClientImportGraph(graph).length === 0) fail("client-import-graph");
  return violations;
}

// ---------------------------------------------------------------------------
// Whole-workspace scan
// ---------------------------------------------------------------------------

export const TASKS_FILE = ".kiro/specs/nail-up-supabase-foundation/tasks.md";

function isCommandSnippetSource(path: string): boolean {
  return path === TASKS_FILE || /^docs\/[^/]+\.md$/i.test(path);
}

/** Runs the whole Tier_1_Scan. Never throws for scan findings; see `assertTier1ScanPasses`. */
export function runTier1Scan(options: Tier1ScanOptions = {}): Tier1ScanResult {
  const fs = options.fs ?? nodeFsAccess(options.root ?? process.cwd());
  const detectorHealth = checkDetectorHealth();
  const discovery = discoverFiles(fs);
  const violations: Violation[] = [...discovery.violations];
  const excluded: ExcludedPath[] = [...discovery.excluded];
  const texts = new Map<string, string>();

  for (const path of discovery.files) {
    const read = fs.readText(path);
    if (read.ok) {
      texts.set(path, read.text);
    } else if (read.reason === "binary") {
      excluded.push({ path, reason: "binary content (not text)" });
    } else {
      violations.push({ check: "unreadable-file", path, reason: "file cannot be read" });
    }
  }

  for (const [path, text] of texts) violations.push(...scanFileText(path, text));
  violations.push(...checkClientImportGraph(texts));
  violations.push(...checkSupabaseDirectory(fs));

  for (const required of ["package.json", TASKS_FILE]) {
    if (!discovery.files.includes(required)) {
      violations.push({ check: "required-file-missing", path: required, reason: "required file not found" });
    }
  }
  const pkg = texts.get("package.json");
  if (pkg !== undefined) violations.push(...checkPackageScripts(pkg));
  for (const [path, text] of texts) {
    if (isCommandSnippetSource(path)) violations.push(...checkCommandSnippets(text, path));
  }

  return { violations, detectorHealth, scannedFiles: Array.from(texts.keys()), excluded };
}

/** One diagnostic line: check, path, line and fixed reason. Never file contents. */
export function formatViolation(v: Violation): string {
  return `${v.check} | ${v.path}${v.line === undefined ? "" : `:${v.line}`} | ${v.reason}`;
}

/** Entry point for Task 17.1 callers: throws when the scan finds anything. */
export function assertTier1ScanPasses(options: Tier1ScanOptions = {}): Tier1ScanResult {
  const result = runTier1Scan(options);
  const all = [...result.detectorHealth, ...result.violations];
  if (all.length > 0) {
    throw new Error(`Tier_1_Scan failed (${all.length}):\n${all.map(formatViolation).join("\n")}`);
  }
  return result;
}
