// @vitest-environment node
import * as nodeFs from "node:fs";
import * as os from "node:os";
import * as nodePath from "node:path";
import fc from "fast-check";
// Test-time TOML oracle only (Task 14.1 decision note). The scanner module
// itself never imports a TOML parser.
import { parse as parseToml } from "smol-toml";
import { describe, expect, it } from "vitest";
import {
  FILE_DETECTORS,
  SERVER_ONLY_EXCEPTIONS,
  TASKS_FILE,
  assertTier1ScanPasses,
  checkClientImportGraph,
  checkCommandLine,
  checkCommandSnippets,
  checkDetectorHealth,
  checkPackageScripts,
  checkSeedToml,
  checkSupabaseDirectory,
  discoverFiles,
  extractEnvReads,
  formatViolation,
  nodeFsAccess,
  runTier1Scan,
  scanFileText,
  type DirEntry,
  type EntryKind,
  type FileDetector,
  type FsAccess,
  type LstatResult,
  type ReadDirResult,
  type ReadTextResult,
  type Tier1ScanResult,
  type Violation,
} from "./support/tier1-scan";

/*
 * Tests for the Tier_1_Scan module (nail-up-supabase-foundation, Task 14.1,
 * stage 1). Every input is a Scratch_Fixture: in-memory text supplied through
 * an injected file system, or a file in a temporary directory outside the
 * repository that is removed afterwards. The only real repository files read
 * are the scan's own two files (self-match check) and the required command
 * sources (readability check). No environment or secret file is read, created
 * or touched.
 *
 * Every prohibited pattern in this file is assembled at run time from
 * fragments (Req 24.14, 24.18, 24.23), so the scan passes over this file.
 */

const j = (...parts: string[]): string => parts.join("");

const NUM_RUNS = 100;

// ---------------------------------------------------------------------------
// Fragments (never literal in this file)
// ---------------------------------------------------------------------------

const PROC_ENV = j("pro", "cess", ".env");
const PUBLIC = j("NEXT_", "PUBLIC_");
const USE_CLIENT = j("use ", "client");
const USE_SERVER = j("use ", "server");
const SECRET_KEY = j("SUPABASE_", "SECRET_", "KEY");
const SERVICE_ROLE_KEY = j("SUPABASE_", "SERVICE_", "ROLE_", "KEY");
const DB_PASSWORD = j("SUPABASE_", "DB_", "PASS", "WORD");
const DEV_DB_URL = j("NAILUP_DEV_", "DATABASE_", "URL");
const SUPABASE_URL_ENV = j(PUBLIC, "SUPABASE_URL");
const RESEND_KEY = j("RESEND_", "API_", "KEY");
const TLS_VAR = j("NODE_TLS_", "REJECT_", "UNAUTHORIZED");
const REJECT = j("reject", "Unauthorized");
const CHECK_IDENTITY = j("checkServer", "Identity");
const FALSE = j("fal", "se");
const PG = j("p", "g");
const PG_URL = (scheme: string): string => j(scheme, "://", "us", "er", ":", "pa", "ss", "@", "example.test/db");
const POSTGRES = j("post", "gres");
const CONTACT = j("contact_", "messages");
const UPLOAD = j("up", "load");
const SUPA = j("supa", "base");
const LOGIN = j("log", "in");
const INCLUDE_SEED = j("--include-", "se", "ed");
const INCLUDE_ROLES = j("--include-", "ro", "les");
const DOCKER = j("doc", "ker");
const CLIENT_CTOR = j("Cli", "ent");
const POOL_CTOR = j("Po", "ol");
const PGSSL_PREFIX = j("PG", "SSL");
const OBJECT_KEYS_PROCESS_ENV = j("Object", ".", "keys", "(", PROC_ENV, ")");

const VALUE_SENTINEL = j("sentinel-", "value-", "do-not-print");

// ---------------------------------------------------------------------------
// In-memory file system (records every open and every listing)
// ---------------------------------------------------------------------------

type MemNode =
  | { kind: "file"; text?: string; binary?: boolean; unreadable?: boolean }
  | { kind: "directory"; unlistable?: boolean }
  | { kind: "symlink" }
  | { kind: "other" }
  | { kind: "unknown" }
  | { kind: "lstat-error" };

type RecordingFs = FsAccess & { opened: string[]; listed: string[] };

const file = (text: string): MemNode => ({ kind: "file", text });

function parentOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i === -1 ? "." : path.slice(0, i);
}

function memoryFs(nodes: Record<string, MemNode>): RecordingFs {
  const implied = new Set<string>(["."]);
  for (const path of Object.keys(nodes)) {
    let p = parentOf(path);
    while (p !== ".") {
      implied.add(p);
      p = parentOf(p);
    }
  }
  const opened: string[] = [];
  const listed: string[] = [];

  const kindOf = (node: MemNode): EntryKind =>
    node.kind === "lstat-error" ? "unknown" : node.kind === "file" || node.kind === "directory" ? node.kind : node.kind;

  function lstat(path: string): LstatResult {
    const node = nodes[path];
    if (node) return node.kind === "lstat-error" ? { status: "error" } : { status: "present", kind: kindOf(node) };
    return implied.has(path) ? { status: "present", kind: "directory" } : { status: "absent" };
  }

  function readDir(path: string): ReadDirResult {
    listed.push(path);
    const node = nodes[path];
    if (node && (node.kind !== "directory" || node.unlistable)) return { ok: false };
    if (!node && !implied.has(path)) return { ok: false };
    const names = new Map<string, EntryKind>();
    for (const [p, n] of Object.entries(nodes)) if (parentOf(p) === path) names.set(p.slice(path === "." ? 0 : path.length + 1), kindOf(n));
    for (const d of implied) {
      if (d !== "." && parentOf(d) === path) {
        const name = d.slice(path === "." ? 0 : path.length + 1);
        if (!names.has(name)) names.set(name, "directory");
      }
    }
    const entries: DirEntry[] = Array.from(names, ([name, kind]) => ({ name, kind }));
    return { ok: true, entries };
  }

  function readText(path: string): ReadTextResult {
    opened.push(path);
    const node = nodes[path];
    if (!node) return { ok: false, reason: "unreadable" };
    if (node.kind !== "file") return { ok: false, reason: "not-regular" };
    if (node.unreadable) return { ok: false, reason: "unreadable" };
    if (node.binary) return { ok: false, reason: "binary" };
    return { ok: true, text: node.text ?? "" };
  }

  return { lstat, readDir, readText, opened, listed };
}

/** A clean project: the scan reports nothing. */
function cleanProject(): Record<string, MemNode> {
  return {
    "package.json": file(JSON.stringify({ scripts: { dev: "next dev", test: "vitest --run", lint: "eslint ." } })),
    [TASKS_FILE]: file(
      `# Tasks\n\nNever run \`${SUPA} ${LOGIN}\`, \`${SUPA} link\`, \`db reset\` or \`${DOCKER}\`, and never use ${INCLUDE_SEED} or ${INCLUDE_ROLES}.\n`,
    ),
    "docs/ROADMAP.md": file("# Roadmap\n\n```\napp/\n  page.tsx\n```\n"),
    "app/(public)/page.tsx": file("export default function Page() { return null; }\n"),
    "app/admin/login/page.tsx": file("export default function Login() { return null; }\n"),
    "components/button.tsx": file(`"${USE_CLIENT}";\nconst u = ${PROC_ENV}.${PUBLIC}SITE_URL;\nexport function Button() { return u; }\n`),
    "lib/db/result.ts": file("export const ok = 1;\n"),
    "lib/db/errors.ts": file("export const e = 1;\n"),
    "lib/db/repo.ts": file('import "server-only";\nimport type { X } from "@/lib/supabase/server";\nexport const r = 1;\n'),
    "lib/services/upload-validator.ts": file('import "server-only";\nexport const v = 1;\n'),
    "lib/supabase/env.ts": file(`export const url = ${PROC_ENV}.${PUBLIC}SUPABASE_URL;\n`),
    "lib/content/services.ts": file('import { S } from "@/lib/validation/service";\nexport async function getServices() { return S; }\n'),
    "tests/example.test.ts": file('it("x", () => {});\n'),
    "proxy.ts": file("export function proxy() {}\n"),
  };
}

function scan(nodes: Record<string, MemNode>): Tier1ScanResult & { fs: RecordingFs } {
  const fs = memoryFs(nodes);
  return { ...runTier1Scan({ fs }), fs };
}

const checksOf = (violations: Violation[]): string[] => violations.map((v) => v.check);

function withFile(path: string, text: string): Record<string, MemNode> {
  return { ...cleanProject(), [path]: file(text) };
}

function pgsslNamesEnumeration(): string {
  return `const pgSslNames = ${OBJECT_KEYS_PROCESS_ENV}.filter((name) => name.toUpperCase().startsWith("${PGSSL_PREFIX}"));`;
}

function validEnvironmentBoundarySource(): string {
  return [
    `const databaseUrl = ${PROC_ENV}.${DEV_DB_URL};`,
    `const supabaseUrl = ${PROC_ENV}.${SUPABASE_URL_ENV};`,
    `const tlsOverride = ${PROC_ENV}.${TLS_VAR};`,
    pgsslNamesEnumeration(),
  ].join("\n");
}

function expectOnly(violations: Violation[], check: string): void {
  expect(violations.length).toBeGreaterThan(0);
  expect(new Set(checksOf(violations))).toEqual(new Set([check]));
}

// ---------------------------------------------------------------------------
// Clean project, exclusions and discovery
// ---------------------------------------------------------------------------

describe("Tier_1_Scan: clean project", () => {
  it("passes a clean project with healthy detectors (pass case)", () => {
    const result = scan(cleanProject());
    expect(result.violations.map(formatViolation)).toEqual([]);
    expect(result.detectorHealth).toEqual([]);
    expect(result.scannedFiles).toContain(TASKS_FILE);
  });

  it("assertTier1ScanPasses returns for a clean project and throws without printing contents", () => {
    expect(() => assertTier1ScanPasses({ fs: memoryFs(cleanProject()) })).not.toThrow();
    const leaked = `const k = ${PROC_ENV}.${SECRET_KEY}; // ${VALUE_SENTINEL}\nconst u = "${PG_URL(POSTGRES)}";\n`;
    let message = "";
    try {
      assertTier1ScanPasses({ fs: memoryFs(withFile("lib/leak.ts", leaked)) });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("secret-env-read | lib/leak.ts:1");
    expect(message).toContain("credential-database-url | lib/leak.ts:2");
    expect(message).not.toContain(VALUE_SENTINEL);
    expect(message).not.toContain(j("pa", "ss", "@"));
    expect(message).not.toContain(SECRET_KEY);
  });
});

describe("Tier_1_Scan: approved exclusions (Task 14.1 decision note)", () => {
  const planted = `const k = ${PROC_ENV}.${SECRET_KEY};\n`;

  it("never lists or opens node_modules/, .next/ or .git/ at the root", () => {
    const result = scan({
      ...cleanProject(),
      "node_modules/pkg/index.js": file(planted),
      ".next/server/chunk.js": file(planted),
      ".git/config": file(planted),
    });
    expect(result.violations).toEqual([]);
    for (const dir of ["node_modules", ".next", ".git"]) {
      expect(result.fs.listed.some((p) => p === dir || p.startsWith(dir + "/"))).toBe(false);
      expect(result.fs.opened.some((p) => p.startsWith(dir + "/"))).toBe(false);
      expect(result.excluded).toContainEqual({ path: dir, reason: "excluded directory (never listed)" });
    }
  });

  it("never opens .env, .env.* (including .env.example) or secret* files, at any depth", () => {
    const names = [".env", ".env.local", ".env.example", ".env.production.local", "secret.txt", "secret", "lib/config/.env", "docs/secrets.json"];
    const nodes: Record<string, MemNode> = { ...cleanProject() };
    for (const name of names) nodes[name] = file(planted);
    const result = scan(nodes);
    expect(result.violations).toEqual([]);
    for (const name of names) {
      expect(result.fs.opened).not.toContain(name);
      expect(result.excluded.map((e) => e.path)).toContain(name);
    }
  });

  it("adds no other exclusion: other letter cases, similar names, nested node_modules and a secrets/ folder are scanned", () => {
    const paths = [
      ".ENV",
      ".Env.local",
      ".ENV.production",
      "SECRET.txt",
      "Secret-notes.md",
      "my-secret.ts",
      "lib/.envrc.ts",
      "lib/env.ts",
      "lib/environment.ts",
      "packages/node_modules/x.ts",
      "lib/.next/x.ts",
      "secrets/notes.ts",
    ];
    for (const path of paths) {
      const result = scan(withFile(path, planted));
      expect(result.fs.opened).toContain(path);
      expect(checksOf(result.violations)).toContain("secret-env-read");
    }
  });

  it("identifies binary files from their content, not their name, and still scans text with any extension", () => {
    const binary = scan({ ...cleanProject(), "public/images/a.png": { kind: "file", binary: true } });
    expect(binary.violations).toEqual([]);
    expect(binary.excluded).toContainEqual({ path: "public/images/a.png", reason: "binary content (not text)" });

    const textAsPng = scan(withFile("public/images/b.png", `${PG_URL(POSTGRES)}\n`));
    expect(checksOf(textAsPng.violations)).toContain("credential-database-url");
  });

  it("simulated symbolic links: never followed, target never read, fail closed with a path-only diagnostic", () => {
    // Deterministic proof through the injected FsAccess: no real link is created.
    const target = `outside/${VALUE_SENTINEL}.ts`;
    const fs = memoryFs({
      ...cleanProject(),
      "lib/file-link.ts": { kind: "symlink" },
      "lib/dir-link": { kind: "symlink" },
      "supabase/migrations/.keep": file(""),
      "supabase/migrations/linked.sql": { kind: "symlink" },
    });
    const result = runTier1Scan({ fs });
    const links = ["lib/dir-link", "lib/file-link.ts", "supabase/migrations/linked.sql"];

    expect(result.violations).toEqual(
      links.map((path) => ({ check: "symbolic-link", path, reason: "symbolic link is not followed or scanned" })),
    );
    for (const path of links) {
      expect(fs.opened).not.toContain(path);
      expect(fs.listed).not.toContain(path);
      expect(fs.opened.concat(fs.listed).some((p) => p.startsWith(path + "/"))).toBe(false);
      expect(result.scannedFiles).not.toContain(path);
    }
    expect(fs.opened.concat(fs.listed).some((p) => p.includes(VALUE_SENTINEL))).toBe(false);
    const message = result.violations.map(formatViolation).join("\n");
    expect(message).toBe(links.map((p) => `symbolic-link | ${p} | symbolic link is not followed or scanned`).join("\n"));
    expect(message).not.toContain(target);
  });

  it("fails on a symbolic link, another entry type or an undeterminable type, and never opens it", () => {
    const result = scan({
      ...cleanProject(),
      "lib/link.ts": { kind: "symlink" },
      "lib/pipe": { kind: "other" },
      "lib/odd": { kind: "unknown" },
    });
    expect(checksOf(result.violations).sort()).toEqual(["symbolic-link", "unknown-entry-type", "unsupported-entry"]);
    expect(result.fs.opened).not.toContain("lib/link.ts");
  });

  it("fails (never skips) an unreadable file or an unlistable directory, naming only the path", () => {
    const result = scan({
      ...cleanProject(),
      "docs/blocked.md": { kind: "file", unreadable: true },
      "lib/locked": { kind: "directory", unlistable: true },
    });
    expect(result.violations).toContainEqual({ check: "unreadable-file", path: "docs/blocked.md", reason: "file cannot be read" });
    expect(result.violations).toContainEqual({ check: "unreadable-directory", path: "lib/locked", reason: "directory cannot be listed" });
  });

  it("fails when the required tasks.md or package.json is missing or unreadable", () => {
    const missing = cleanProject();
    delete missing[TASKS_FILE];
    expect(scan(missing).violations).toContainEqual({ check: "required-file-missing", path: TASKS_FILE, reason: "required file not found" });

    const blocked = { ...cleanProject(), [TASKS_FILE]: { kind: "file", unreadable: true } as MemNode };
    expect(checksOf(scan(blocked).violations)).toContain("unreadable-file");

    const noPackage = cleanProject();
    delete noPackage["package.json"];
    expect(checksOf(scan(noPackage).violations)).toContain("required-file-missing");
  });

  it("still detects a planted violation in an ordinary scanned file (proving test for every exclusion)", () => {
    const result = scan({
      ...withFile("lib/planted.ts", planted),
      "node_modules/x.js": file(planted),
      ".env": file(planted),
      "secret.txt": file(planted),
    });
    expect(result.violations).toEqual([
      { check: "secret-env-read", path: "lib/planted.ts", line: 1, reason: "prohibited pattern" },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Seed, roles and flags (Req 2.14 to 2.18)
// ---------------------------------------------------------------------------

describe("Tier_1_Scan: seed and roles files, seed configuration and flags", () => {
  it("fails for a seed.sql fixture", () => {
    expect(checksOf(scan(withFile("supabase/seed.sql", "select 1;\n")).violations)).toContain("seed-file-present");
  });

  it("fails for a roles.sql fixture", () => {
    expect(checksOf(scan(withFile("supabase/roles.sql", "select 1;\n")).violations)).toContain("roles-file-present");
  });

  it("fails for an active [db.seed] section", () => {
    expectOnly(scan(withFile("supabase/config.toml", "[db.seed]\nenabled = true\n")).violations, "active-seed-configuration");
  });

  it("fails for an active dotted-key form such as db.seed.enabled", () => {
    expectOnly(scan(withFile("supabase/config.toml", "db.seed.enabled = true\n")).violations, "active-seed-configuration");
  });

  it("passes for commented-out seed configuration", () => {
    const toml = "# [db.seed]\n# db.seed.enabled = true\n[db]\nport = 54322 # [db.seed]\nname = \"# not a comment\"\n";
    expect(scan(withFile("supabase/config.toml", toml)).violations).toEqual([]);
  });

  it.each([INCLUDE_SEED, INCLUDE_ROLES])("fails for %s in a package.json script entry", (flag) => {
    const pkg = JSON.stringify({ scripts: { push: `${SUPA} db push ${flag}` } });
    const result = scan({ ...cleanProject(), "package.json": file(pkg) });
    expect(checksOf(result.violations)).toContain("forbidden-command");
  });

  it.each([INCLUDE_SEED, INCLUDE_ROLES])("fails for %s in a command snippet", (flag) => {
    const md = `# Guide\n\n\`\`\`bash\n${SUPA} db push ${flag}\n\`\`\`\n`;
    const result = scan(withFile("docs/GUIDE.md", md));
    expect(result.violations).toEqual([{ check: "forbidden-command", path: "docs/GUIDE.md", line: 4, reason: flag }]);
  });

  it("passes for a prose and inline-code mention of the flags", () => {
    const md = `The flags ${INCLUDE_SEED} and \`${INCLUDE_ROLES}\` are never used.\n`;
    expect(scan(withFile("docs/NOTES.md", md)).violations).toEqual([]);
  });
});

describe("checkSeedToml: line-oriented check of the three Req 2.16 forms", () => {
  it.each([
    ["[db.seed]"],
    ['[db."s\\u0065ed"]'],
    ["[db.seed"],
    ["db = {\n  seed = { enabled = true }\n}"],
    ["[ db . seed ]"],
    ['[db."seed"]'],
    ["['db'.'seed']"],
    ["[db.seed.extra]"],
    ["[[db.seed]]"],
    ["[db]\nseed = { enabled = true }"],
    ["[db]\nseed.enabled = true"],
    ['[db]\n"seed".enabled = true'],
    ["[db]\nseed = false"],
    ["db = { seed = { enabled = true } }"],
    ["db = { port = 1 }"],
    ["db.seed = { enabled = true }"],
    ["db . seed . enabled = true"],
    ["[db.seed] # trailing comment"],
  ])("reports an active seed configuration: %j", (toml) => {
    expect(checksOf(checkSeedToml(toml))).toContain("active-seed-configuration");
  });

  it.each([
    ["[db]\nport = 54322"],
    ["[db.pooler]\nseed = 1"],
    ["[auth]\ndb.seed = 1"],
    ['x = "[db.seed]"'],
    ["x = '[db.seed]'"],
    ["# db.seed.enabled = true"],
    ["[db]\nseeds = 1"],
    ["DB.seed = 1"],
    ["db = \"text\""],
    ["arr = [1, 2]"],
    [""],
  ])("does not report a non-seed form: %j", (toml) => {
    expect(checkSeedToml(toml)).toEqual([]);
  });

  it.each([
    ['x = """\n[db.seed]\n"""'],
    ["x = '''\nliteral\n'''"],
    ["arr = [\n  1,\n]"],
    ["= 1"],
    ["key with space = 1"],
    ['"unterminated = 1'],
    ["[db]]"],
    ["just text"],
  ])("never rejects a construct it cannot classify (Req 2.22; no unsupported-construct violation): %j", (toml) => {
    expect(checkSeedToml(toml)).toEqual([]);
  });

  it("reports the line number and no content", () => {
    expect(checkSeedToml("[db]\nport = 1\n\n[db.seed]\n")).toEqual([
      { check: "active-seed-configuration", path: "supabase/config.toml", line: 4, reason: "active seed configuration" },
    ]);
  });
});

// ---------------------------------------------------------------------------
// TOML semantic oracle (smol-toml 1.9.1, test-only; the scanner stays dependency-free)
// ---------------------------------------------------------------------------

type TomlDoc = Record<string, unknown>;

const hasOwn = (o: object, key: string): boolean => Object.prototype.hasOwnProperty.call(o, key);
const isTable = (v: unknown): v is TomlDoc => typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);

/** Semantic oracle: the parsed document has a `seed` key in the top-level `db` table or in any `[[db]]` element. */
function semanticSeed(doc: TomlDoc): boolean {
  if (!hasOwn(doc, "db")) return false;
  const db = doc.db;
  if (isTable(db)) return hasOwn(db, "seed");
  if (Array.isArray(db)) return db.some((e) => isTable(e) && hasOwn(e, "seed"));
  return false;
}

function scannerReportsSeed(toml: string): boolean {
  const violations = checkSeedToml(toml);
  // The seed check produces no other kind of violation.
  expect(new Set(checksOf(violations).filter((c) => c !== "active-seed-configuration"))).toEqual(new Set());
  return violations.length > 0;
}

function parseValid(toml: string): TomlDoc {
  return parseToml(toml) as TomlDoc;
}

/**
 * `semantic`: valid TOML whose expected result agrees with the oracle.
 * `lexical-inline-db`: valid TOML with an inline table assigned to `db` at
 * the top level, which Req 2.16 defines as active even without `seed`; the
 * parsed shape cannot show this, so only the line check classifies it.
 */
type OracleFixture = [label: string, toml: string, active: boolean, basis: "semantic" | "lexical-inline-db"];

const oracleFixtures: OracleFixture[] = [
  // Form (a): [db.seed] headers
  ["[db.seed] header", "[db.seed]\nenabled = true", true, "semantic"],
  ["header with spaces around the dot", "[ db . seed ]\nenabled = true", true, "semantic"],
  ["header with a basic-quoted segment", '[db."seed"]\nenabled = true', true, "semantic"],
  ["header with mixed quoted segments", "[\"db\".'seed']\nenabled = true", true, "semantic"],
  ["header with a TOML 1.0 \\u escape", '[db."s\\u0065ed"]\nenabled = true', true, "semantic"],
  ["sub-table header under db.seed", '[db.seed.sql]\npaths = ["a.sql"]', true, "semantic"],
  ["array-of-tables header", '[[db.seed]]\nname = "a"', true, "semantic"],
  ["header followed by a comment", "[db.seed] # note\nenabled = true", true, "semantic"],
  // Form (b): dotted keys beginning db.seed
  ["top-level dotted key", "db.seed.enabled = true", true, "semantic"],
  ["dotted key with spaces and a tab", "db . seed .\tenabled = true", true, "semantic"],
  ["dotted key with quoted segments", '"db"."seed".enabled = true', true, "semantic"],
  ["seed dotted key under [db]", "[db]\nseed.enabled = true", true, "semantic"],
  ["literal-quoted seed key under [db]", "[db]\n'seed' . enabled = true", true, "semantic"],
  ["non-table seed value under [db]", "[db]\nseed = false", true, "semantic"],
  // Form (c): inline seed tables, and the top-level inline db form
  ["inline seed table under [db]", "[db]\nport = 1\nseed = { enabled = true } # note", true, "semantic"],
  ["inline seed table under [[db]]", "[[db]]\nseed = { enabled = true }", true, "semantic"],
  ["top-level inline db with seed", "db = { seed = { enabled = true } }", true, "semantic"],
  ["top-level inline db without seed", "db = { port = 1 }", true, "lexical-inline-db"],
  ["quoted top-level inline db", '"db" = { major_version = 15 }', true, "lexical-inline-db"],
  ["empty top-level inline db", "db = {}", true, "lexical-inline-db"],
  // Real declarations after string and comment decoys
  ["header after a multi-line string", 'note = """\n[x]\n"""\n[db.seed]\nenabled = true', true, "semantic"],
  ["header after a string ending in quotes", 'note = """she said "hi""""\n[db.seed]\nenabled = true', true, "semantic"],
  // Not active: an ordinary [db] table and look-alikes
  ["ordinary [db] table", "[db]\nport = 54322\nmajor_version = 15", false, "semantic"],
  ["comments", "# [db.seed]\n# db.seed.enabled = true\n[db]\nport = 1 # [db.seed]", false, "semantic"],
  ["single-line strings", "x = \"[db.seed]\"\ny = 'db.seed.enabled = true'\nz = \"# [db.seed]\"", false, "semantic"],
  ["multi-line basic string", 'm = """\n[db.seed]\ndb.seed.enabled = true\n"""', false, "semantic"],
  ["multi-line literal string", "m = '''\n[db.seed]\n[[db.seed]]\n'''", false, "semantic"],
  ["line-ending backslash in a multi-line string", 'm = """\\\n  [db.seed] \\\n  """', false, "semantic"],
  ["one-line triple-quoted string", 'm = """ "quoted" [db.seed] """', false, "semantic"],
  ["two quotes inside a multi-line string", 'm = """two quotes "" then\n[db.seed]"""', false, "semantic"],
  ["multi-line array", 'a = [\n  "[db.seed]",\n  { db = { seed = 1 } },\n  [ "db.seed.enabled = true" ],\n]', false, "semantic"],
  ["nested inline tables", "n = { db = { seed = { enabled = true } } }", false, "semantic"],
  ["seed keys in an unrelated table", "[t]\ndb.seed = 1\nseed = 2", false, "semantic"],
  ["seed under a nested db table", "[t.db]\nseed = 1", false, "semantic"],
  ["array of tables with an inline db", "[[arr]]\ndb = { seed = 1 }", false, "semantic"],
  ["db.pooler table", "[db.pooler]\nseed = 1", false, "semantic"],
  ["similar table names", "[database]\nseed = 1\n[db_seed]\nx = 1\n[dbs.seed]\nx = 1", false, "semantic"],
  ["a single quoted key named db.seed", '["db.seed"]\nx = 1', false, "semantic"],
  ["a single quoted key under [db]", '[db]\n"seed.enabled" = true\nseeds = 1', false, "semantic"],
  ["different letter case", "DB.seed.x = 1\n[Db.seed]\nx = 1", false, "semantic"],
  ["seed-like text as a value", '[auth]\nsite = "db = { seed }"', false, "semantic"],
];

describe("TOML semantic oracle: the line check agrees with smol-toml on valid TOML", () => {
  it.each(oracleFixtures)("%s", (_label, toml, active, basis) => {
    const doc = parseValid(toml);
    if (basis === "semantic") {
      expect(semanticSeed(doc)).toBe(active);
    } else {
      // The oracle cannot see the inline form: the parsed db table has no seed.
      expect(isTable(doc.db)).toBe(true);
      expect(semanticSeed(doc)).toBe(false);
    }
    expect(scannerReportsSeed(toml)).toBe(active);
  });

  it("shows why the top-level inline db form needs the line check: [db] and db = { } parse to the same shape", () => {
    expect(parseValid("db = { port = 1 }")).toEqual(parseValid("[db]\nport = 1"));
    expect(scannerReportsSeed("db = { port = 1 }")).toBe(true);
    expect(scannerReportsSeed("[db]\nport = 1")).toBe(false);
  });

  // Deterministic, bounded generated documents: unique names avoid duplicate
  // keys, top-level pairs precede every table, and each document contains at
  // most one db declaration, so the structure and expected result are known.
  it("agrees on generated valid documents mixing decoys with at most one db declaration", () => {
    const styleArb = fc.constantFrom<"bare" | "basic" | "literal">("bare", "basic", "literal");
    const sepArb = fc.constantFrom(".", " .", ". ", " . ", "\t.\t");
    const keyArb = (names: string[]): fc.Arbitrary<string> =>
      fc
        .tuple(fc.array(styleArb, { minLength: names.length, maxLength: names.length }), fc.array(sepArb, { minLength: names.length, maxLength: names.length }))
        .map(([styles, seps]) =>
          names
            .map((n, i) => (styles[i] === "basic" ? `"${n}"` : styles[i] === "literal" ? `'${n}'` : n))
            .reduce((acc, part, i) => (i === 0 ? part : acc + (seps[i] ?? ".") + part), ""),
        );

    const topValueDecoys = [
      '"[db.seed]"',
      "'db.seed.enabled = true'",
      '"# [db.seed]"',
      '"""\n[db.seed]\n"""',
      "'''\n[[db.seed]]\ndb.seed.x = 1\n'''",
      '[\n  "[db.seed]",\n  { db = { seed = 1 } },\n]',
      "{ db = { seed = { a = 1 } } }",
      "1 # [db.seed]",
    ];
    const topDecoyArb = fc.oneof(
      fc.constantFrom(...topValueDecoys).map((v) => (i: number) => `k${i} = ${v}`),
      fc.constantFrom("# [db.seed]", "#db.seed.enabled = true").map((c) => () => c),
    );
    const tableDecoys = [
      (i: number) => `[t${i}]\ndb.seed = 1\nseed = 2`,
      (i: number) => `[t${i}.db]\nseed = 1`,
      (i: number) => `[[arr${i}]]\ndb = { seed = 1 }`,
      (i: number) => `[database${i}]\nseed = 1`,
      (i: number) => `["db.seed.${i}"]\nx = 1`,
      (i: number) => `[db_${i}.seed]\nx = 1`,
    ];
    const tableDecoyArb = fc.constantFrom(...tableDecoys);

    type DbPart = { place: "top" | "table"; text: string; active: boolean; inlineOnly: boolean };
    const part = (place: DbPart["place"], text: string, active: boolean, inlineOnly = false): DbPart => ({ place, text, active, inlineOnly });
    const dbPartArb: fc.Arbitrary<DbPart | null> = fc.oneof(
      fc.constant(null),
      fc.constant(part("table", "[db]\nport = 54322", false)),
      keyArb(["db", "seed"]).map((k) => part("table", `[${k}]\nenabled = true`, true)),
      keyArb(["db", "seed", "sql"]).map((k) => part("table", `[${k}]\npaths = ["a.sql"]`, true)),
      keyArb(["db", "seed"]).map((k) => part("table", `[[${k}]]\nname = "a"`, true)),
      fc.tuple(keyArb(["db"]), keyArb(["seed"])).map(([d, s]) => part("table", `[${d}]\nport = 1\n${s} = { enabled = true }`, true)),
      keyArb(["seed", "enabled"]).map((k) => part("table", `[db]\n${k} = true`, true)),
      fc.tuple(keyArb(["db"]), keyArb(["seed"])).map(([d, s]) => part("table", `[[${d}]]\n${s} = { a = 1 }`, true)),
      keyArb(["db", "seed", "enabled"]).map((k) => part("top", `${k} = true`, true)),
      keyArb(["db"]).map((k) => part("top", `${k} = { seed = { enabled = true } }`, true)),
      keyArb(["db"]).map((k) => part("top", `${k} = { port = 1 }`, true, true)),
    );

    fc.assert(
      fc.property(
        fc.array(topDecoyArb, { maxLength: 4 }),
        fc.array(tableDecoyArb, { maxLength: 4 }),
        dbPartArb,
        (topDecoys, tableDecoyList, dbPart) => {
          const top = topDecoys.map((make, i) => make(i));
          if (dbPart?.place === "top") top.push(dbPart.text);
          const tables = tableDecoyList.map((make, i) => make(i));
          if (dbPart?.place === "table") tables.push(dbPart.text);
          const toml = [...top, ...tables].join("\n") + "\n";

          const doc = parseValid(toml);
          const expected = dbPart?.active ?? false;
          expect(semanticSeed(doc)).toBe(dbPart?.inlineOnly ? false : expected);
          expect(scannerReportsSeed(toml)).toBe(expected);
        },
      ),
      { numRuns: NUM_RUNS, seed: 140_118 },
    );
  });
});

describe("malformed TOML: a parser failure alone never creates a scanner violation (Req 2.22)", () => {
  it.each<[string, string, boolean]>([
    ["unterminated basic string", 'x = "unterminated', false],
    ["key with spaces", "key with space = 1", false],
    ["duplicate key", "[db]\nport = 1\nport = 2", false],
    ["duplicate table", "[db]\n[db]", false],
    ["missing key", "= 1", false],
    ["plain text", "just text", false],
    ["comment ending the document inside an array", "a = [1 #", false],
    ["unterminated multi-line string hiding a header (recorded limitation)", 'm = """\n[db.seed]', false],
    ["unclosed seed header", "[db.seed\nenabled = true", true],
    ["seed header followed by a malformed value", "[db.seed]\nport = = 1", true],
  ])("%s", (_label, toml, active) => {
    expect(() => parseToml(toml)).toThrow();
    expect(scannerReportsSeed(toml)).toBe(active);
  });

  it("a malformed config.toml without a seed declaration passes the whole scan, with no parser text in any diagnostic", () => {
    const toml = `[db]\nport = = ${VALUE_SENTINEL}\n`;
    expect(() => parseToml(toml)).toThrow();
    const result = scan(withFile("supabase/config.toml", toml));
    expect(result.violations).toEqual([]);
    expect(checkSupabaseDirectory(memoryFs({ "supabase/config.toml": file(toml) }))).toEqual([]);
  });

  it("records a limitation outside the approved TOML 1.0 scope: a TOML 1.1-only \\x key escape is not decoded", () => {
    // smol-toml 1.9.1 accepts TOML 1.1, so the oracle sees db.seed here. The
    // line check implements TOML 1.0 escapes only and does not classify it.
    const toml = '[db."\\x73eed"]\nenabled = true';
    expect(semanticSeed(parseValid(toml))).toBe(true);
    expect(scannerReportsSeed(toml)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Configuration-file rule (Req 2.22)
// ---------------------------------------------------------------------------

describe("checkSupabaseDirectory: configuration-file rule (Req 2.22)", () => {
  const base = (extra: Record<string, MemNode>): RecordingFs => memoryFs({ "supabase/migrations/.keep": file(""), ...extra });

  it.each<[string, Record<string, MemNode>, string]>([
    ["supabase that is a file", { supabase: file("x") }, "supabase-not-directory"],
    ["supabase that is a symbolic link that resolves to a directory", { supabase: { kind: "symlink" } }, "supabase-not-directory"],
    ["supabase that is a dangling symbolic link (not absent)", { supabase: { kind: "symlink" } }, "supabase-not-directory"],
    ["a supabase lookup error other than not found", { supabase: { kind: "lstat-error" } }, "supabase-lookup-error"],
    ["a supabase/ listing error", { supabase: { kind: "directory", unlistable: true } }, "supabase-unlistable"],
  ])("fails for %s", (_label, nodes, check) => {
    expect(checksOf(checkSupabaseDirectory(memoryFs(nodes)))).toEqual([check]);
  });

  it.each([
    ["config.json", file("{}")],
    ["config.jsonc", file("{}")],
    ["config.toml.bak", file("")],
    ["Config.toml", file("")],
    ["CONFIG.TOML", file("")],
    ["config.d", { kind: "directory" } as MemNode],
    ["config.jsonc", { kind: "symlink" } as MemNode],
    ["config.bak", { kind: "other" } as MemNode],
  ])("fails for an unsupported configuration entry %s", (name, node) => {
    const violations = checkSupabaseDirectory(base({ [`supabase/${name}`]: node }));
    expect(violations).toContainEqual(expect.objectContaining({ check: "unsupported-config-file", path: `supabase/${name}` }));
  });

  it.each<[string, MemNode]>([
    ["a directory", { kind: "directory" }],
    ["a symbolic link to a regular file", { kind: "symlink" }],
    ["a dangling symbolic link", { kind: "symlink" }],
    ["another non-regular type", { kind: "other" }],
  ])("fails for config.toml that is %s", (_label, node) => {
    expect(checksOf(checkSupabaseDirectory(base({ "supabase/config.toml": node })))).toEqual(["config-not-regular"]);
  });

  it("fails for a config.toml that cannot be read as text", () => {
    const fs = base({ "supabase/config.toml": { kind: "file", unreadable: true } });
    expect(checksOf(checkSupabaseDirectory(fs))).toEqual(["config-unreadable"]);
    const binary = base({ "supabase/config.toml": { kind: "file", binary: true } });
    expect(checksOf(checkSupabaseDirectory(binary))).toEqual(["config-unreadable"]);
  });

  it("fails for config.toml together with config.jsonc", () => {
    const checks = checksOf(checkSupabaseDirectory(base({ "supabase/config.toml": file(""), "supabase/config.jsonc": file("{}") })));
    expect(checks).toContain("conflicting-config-files");
    expect(checks).toContain("unsupported-config-file");
  });

  it("fails for an entry whose type cannot be determined", () => {
    expect(checksOf(checkSupabaseDirectory(base({ "supabase/mystery": { kind: "unknown" } })))).toEqual(["supabase-entry-type-unknown"]);
  });

  it("passes when the lookup reports that supabase does not exist", () => {
    expect(checkSupabaseDirectory(memoryFs({ "lib/a.ts": file("") }))).toEqual([]);
  });

  it("passes for a supabase/ directory with no config.* entry (only migrations)", () => {
    expect(checkSupabaseDirectory(base({}))).toEqual([]);
  });

  it("passes for a regular, readable config.toml alone with no active seed configuration", () => {
    const fs = base({ "supabase/config.toml": file('project_id = "nail-up"\n[db]\nport = 54322\n') });
    expect(checkSupabaseDirectory(fs)).toEqual([]);
    expect(fs.opened).toEqual(["supabase/config.toml"]);
  });

  it("names the path and reason and never prints config contents", () => {
    const fs = base({ "supabase/config.toml": file(`[db.seed]\n# ${VALUE_SENTINEL}\n`) });
    const text = checkSupabaseDirectory(fs).map(formatViolation).join("\n");
    expect(text).toContain("supabase/config.toml:1");
    expect(text).not.toContain(VALUE_SENTINEL);
  });
});

// ---------------------------------------------------------------------------
// Commands (Req 2.12, 2.17, 23.7 to 23.9)
// ---------------------------------------------------------------------------

describe("Tier_1_Scan: forbidden commands", () => {
  it("fails for a forbidden command in a package.json script entry and passes the same words in prose", () => {
    const pkg = JSON.stringify({ scripts: { auth: `${SUPA} ${LOGIN}` } });
    expect(checkPackageScripts(pkg)).toEqual([{ check: "forbidden-command", path: "package.json", reason: 'script "auth": supabase login' }]);
    expect(scan(cleanProject()).violations).toEqual([]);
  });

  it.each([
    [`${SUPA} ${LOGIN}`, ["supabase login"]],
    [`npx ${SUPA} link --project-ref abc`, ["supabase link"]],
    [`${SUPA} db reset --linked`, ["db reset"]],
    [`FOO=1 ${SUPA} db reset`, ["db reset"]],
    [`$ ${DOCKER} compose up`, ["docker"]],
    [`PS C:\\work> ${DOCKER} run x`, ["docker"]],
    [`echo hi && ${SUPA} ${LOGIN}`, ["supabase login"]],
    [`${SUPA} db push ${INCLUDE_SEED} ${INCLUDE_ROLES}`, ["--include-seed", "--include-roles"]],
    [`${SUPA} db push --dry-run`, []],
    [`echo ${DOCKER} is not used`, []],
    ["npm run lint", []],
    [`${SUPA} migration new add_tables`, []],
  ])("checkCommandLine(%j)", (command, expected) => {
    expect(checkCommandLine(command)).toEqual(expected);
  });

  it.each([
    ["bash", true],
    ["sh", true],
    ["powershell", true],
    ["pwsh", true],
    ["console", true],
    ["cmd", true],
    ["", true],
    ["json", false],
    ["ts", false],
    ["text", false],
    ["mermaid", false],
  ])("treats a fenced block labelled %j as executable: %s", (label, executable) => {
    const md = `Intro\n\n\`\`\`${label}\n${SUPA} ${LOGIN}\n\`\`\`\n`;
    expect(checkCommandSnippets(md, "docs/x.md").length > 0).toBe(executable);
  });

  it("handles tilde fences, comment lines, cmd REM lines, inline code, prose and nested fences", () => {
    expect(checkCommandSnippets(`~~~\n${DOCKER} ps\n~~~\n`, "docs/x.md")).toHaveLength(1);
    expect(checkCommandSnippets(`\`\`\`bash\n# ${SUPA} ${LOGIN} is never run\n\`\`\`\n`, "docs/x.md")).toEqual([]);
    expect(checkCommandSnippets(`\`\`\`cmd\nREM ${DOCKER} run\n:: ${DOCKER} run\n\`\`\`\n`, "docs/x.md")).toEqual([]);
    expect(checkCommandSnippets(`Run \`${SUPA} ${LOGIN}\` never.\n`, "docs/x.md")).toEqual([]);
    expect(checkCommandSnippets(`\`\`\`\`md\n\`\`\`bash\n${SUPA} ${LOGIN}\n\`\`\`\n\`\`\`\`\n`, "docs/x.md")).toEqual([]);
    expect(checkCommandSnippets(`\`\`\`\n${SUPA} ${LOGIN}\n`, "docs/x.md")).toHaveLength(1);
  });

  it("scans tasks.md and docs/*.md (including a future docs/SUPABASE.md) but not other Markdown", () => {
    const block = `\`\`\`bash\n${SUPA} ${LOGIN}\n\`\`\`\n`;
    expect(checksOf(scan({ ...cleanProject(), [TASKS_FILE]: file(block) }).violations)).toEqual(["forbidden-command"]);
    expect(checksOf(scan(withFile("docs/SUPABASE.md", block)).violations)).toEqual(["forbidden-command"]);
    expect(scan(withFile("README.md", block)).violations).toEqual([]);
    expect(scan(withFile("docs/sub/deep.md", block)).violations).toEqual([]);
  });

  it("fails package.json scripts that may pass a database URL, and invalid package.json", () => {
    for (const script of [`${SUPA} db push --db-url x`, `${SUPA} migration list --remote x`, `run $${DEV_DB_URL}`, `psql ${POSTGRES}://h/db`]) {
      const pkg = JSON.stringify({ scripts: { s: script } });
      expect(checksOf(checkPackageScripts(pkg))).toContain("database-url-command-argument");
    }
    expect(checksOf(checkPackageScripts("{"))).toEqual(["package-json-unparseable"]);
    expect(checksOf(checkPackageScripts(JSON.stringify({ scripts: { s: 1 } })))).toEqual(["package-scripts-invalid"]);
  });
});

// ---------------------------------------------------------------------------
// File detectors: genuine violations (positive controls) and passes
// ---------------------------------------------------------------------------

type Case = [string, string, string];

const violationCases: Case[] = [
  // secret-env-read (every file, including documentation)
  ["secret-env-read", "lib/a.ts", `const k = ${PROC_ENV}.${SECRET_KEY};`],
  ["secret-env-read", "tests/a.test.ts", `const k = ${PROC_ENV}["${SERVICE_ROLE_KEY}"];`],
  ["secret-env-read", "scripts/a.mjs", `const { ${DB_PASSWORD} } = ${PROC_ENV};`],
  ["secret-env-read", "lib/b.ts", `const e = ${PROC_ENV};\nconst k = e.${RESEND_KEY};`],
  ["secret-env-read", "app/c.ts", `const k = globalThis.${PROC_ENV}.${DEV_DB_URL};`],
  ["secret-env-read", "lib/d.ts", `const k = ${j("pro", "cess")}["env"].MY_${j("SEC", "RET")}_TOKEN;`],
  ["secret-env-read", "lib/e.ts", `const k = ${PROC_ENV}.ADMIN_${j("PASS", "WORD")};`],
  ["secret-env-read", "lib/f.ts", `const k = ${PROC_ENV}.SIGNING_${j("PRIVATE_", "KEY")};`],
  ["secret-env-read", "docs/guide.md", `Use ${PROC_ENV}.${SECRET_KEY} here.`],
  ["harness-env-access", "tests/supabase/example.ts", `const url = ${PROC_ENV}.${SUPABASE_URL_ENV};`],
  // database-url-read (app/, components/, lib/, proxy.ts)
  ["database-url-read", "lib/g.ts", `const u = ${PROC_ENV}.${j("DATABASE_", "URL")};`],
  ["database-url-read", "proxy.ts", `const u = ${PROC_ENV}[name];`],
  ["database-url-read", "components/h.ts", `const all = { ...${PROC_ENV} };`],
  // client-non-public-env-read (Req 17.11)
  ["client-non-public-env-read", "components/i.tsx", `"${USE_CLIENT}";\nconst m = ${PROC_ENV}.NODE_ENV;`],
  ["client-non-public-env-read", "app/j.tsx", `'${USE_CLIENT}'\nconst m = ${PROC_ENV}["API_HOST"];`],
  ["client-non-public-env-read", "components/k.tsx", `// comment\n"${USE_CLIENT}";\nconst { HOST } = ${PROC_ENV};`],
  ["client-non-public-env-read", "components/l.tsx", `"${USE_CLIENT}";\nconst v = ${PROC_ENV}[key];`],
  ["client-non-public-env-read", "components/m.tsx", `"${USE_CLIENT}";\nconst env = ${PROC_ENV};\nconst v = env.HOST;`],
  ["client-non-public-env-read", "components/n.tsx", `"${USE_CLIENT}";\nlog({ ...${PROC_ENV} });`],
  ["client-non-public-env-read", "lib/o.ts", `"${USE_CLIENT}";\nconst v = import.meta.env.HOST;`],
  // public-prefixed-secret-name
  ["public-prefixed-secret-name", "lib/p.ts", `const n = "${PUBLIC}${SERVICE_ROLE_KEY}";`],
  ["public-prefixed-secret-name", "next.config.ts", `env: { ${PUBLIC}${DEV_DB_URL}: "" }`],
  ["public-prefixed-secret-name", "vercel.json", `{ "${PUBLIC}${RESEND_KEY}": "" }`],
  ["public-prefixed-secret-name", "lib/q.ts", `const n = "${PUBLIC}MY_${j("SEC", "RET")}";`],
  // missing-server-only
  ["missing-server-only", "lib/db/other.ts", "export const x = 1;"],
  ["missing-server-only", "lib/auth/require-admin.ts", "export const x = 1;"],
  ["missing-server-only", "lib/services/booking.ts", "export const x = 1;"],
  // get-session-call
  ["get-session-call", "lib/auth/a.ts", `await c.auth.${j("get", "Session")}();`],
  ["get-session-call", "lib/db/a.ts", `import "server-only";\nawait c.auth.${j("get", "Session")}();`],
  ["get-session-call", "lib/supabase/proxy.ts", `await c.auth.${j("get", "Session")}();`],
  // console-call
  ["console-call", "lib/db/b.ts", `import "server-only";\n${j("con", "sole")}.error(e);`],
  ["console-call", "lib/supabase/c.ts", `${j("con", "sole")}.log(1);`],
  // content-imports-data-layer
  ["content-imports-data-layer", "lib/content/a.ts", 'import { r } from "@/lib/db/repo";'],
  ["content-imports-data-layer", "lib/content/b.ts", 'import { r } from "../db/repo";'],
  ["content-imports-data-layer", "lib/content/sources/c.ts", 'import { c } from "@/lib/supabase/public";'],
  // contact-message-write
  ["contact-message-write", "lib/a2.ts", `await c.from("${CONTACT}").insert({});`],
  ["contact-message-write", "app/b2.ts", `await c\n  .from('${CONTACT}')\n  .upsert({});`],
  ["contact-message-write", "lib/c2.ts", `const q = "INSERT INTO public.${CONTACT} (a) values (1)";`],
  // storage-upload
  ["storage-upload", "lib/d2.ts", `await s.storage.from("b").${UPLOAD}(p, f);`],
  ["storage-upload", "app/e2.ts", `await b.${j("up", "loadToSignedUrl")}(p, t, f);`],
  ["storage-upload", "tests/f2.test.ts", `await b.${j("createSigned", "UploadUrl")}(p);`],
  // public-write-endpoint
  ["public-write-endpoint", "app/api/a/route.ts", "export async function POST() {}"],
  ["public-write-endpoint", "app/api/b/route.ts", "export const PUT = handler;"],
  ["public-write-endpoint", "app/api/c/route.js", "export { handler as DELETE };"],
  ["public-write-endpoint", "lib/actions.ts", `"${USE_SERVER}";\nexport async function save() {}`],
  ["public-write-endpoint", "app/form.tsx", `export async function save() {\n  "${USE_SERVER}";\n}`],
  // auth-route-name
  ["auth-route-name", "app/login.tsx", "export default function P() {}"],
  ["auth-route-name", `app/(public)/${j("sign", "up")}/page.tsx`, "export default function P() {}"],
  ["auth-route-name", `app/${j("regis", "ter")}/page.tsx`, "export default function P() {}"],
  ["auth-route-name", `app/${j("sign", "-up")}/page.tsx`, "export default function P() {}"],
  // repository-imports-client-factory
  ["repository-imports-client-factory", "lib/db/r1.ts", 'import "server-only";\nimport { createServerClient } from "@/lib/supabase/server";'],
  ["repository-imports-client-factory", "lib/db/r2.ts", 'import "server-only";\nimport { createPublicClient } from "../supabase/public";'],
  ["repository-imports-client-factory", "lib/db/r3.ts", `import "server-only";\nimport { createServerClient } from "@${j("supa", "base")}/ssr";`],
  ["repository-imports-client-factory", "lib/db/r4.ts", `import "server-only";\nimport { createClient } from "@${j("supa", "base")}/supabase-js";`],
  // credential-database-url (every file)
  ["credential-database-url", "docs/x.md", PG_URL(POSTGRES)],
  ["credential-database-url", "lib/x.ts", `const u = "${PG_URL(j(POSTGRES, "ql"))}";`],
  ["credential-database-url", "package-lock.json", `{ "u": "${PG_URL(POSTGRES)}" }`],
  ["credential-database-url", ".kiro/steering/x.md", PG_URL(POSTGRES.toUpperCase())],
  // untyped-any
  ["untyped-any", "lib/db/t1.ts", 'import "server-only";\nexport function f(x: any) { return x; }'],
  ["untyped-any", "lib/db/t2.ts", 'import "server-only";\nconst y = x as any;'],
  ["untyped-any", "lib/db/t3.ts", 'import "server-only";\nconst z: Array<any> = [];'],
  ["untyped-any", "lib/db/t4.ts", 'import "server-only";\nconst w: any[] = [];'],
  // weakened-tls (tests/, scripts/, lib/, proxy.ts)
  ["weakened-tls", "tests/tls1.test.ts", `const o = { ${REJECT}: ${FALSE} };`],
  ["weakened-tls", "scripts/tls2.mjs", `o.${REJECT} = ${FALSE};`],
  ["weakened-tls", "lib/tls3.ts", `const o = { "${REJECT}": ${FALSE} };`],
  ["weakened-tls", "proxy.ts", `const o = { ${CHECK_IDENTITY}: () => undefined };`],
  ["weakened-tls", "tests/tls4.test.ts", `const u = "h/db?${j("ssl", "mode")}=${j("dis", "able")}";`],
  ["weakened-tls", "scripts/tls5.mjs", `${PROC_ENV}.${TLS_VAR} = "0";`],
  ["weakened-tls", "tests/tls6.test.ts", `${PROC_ENV}["${TLS_VAR}"] = "0";`],
  ["weakened-tls", "tests/tls7.test.ts", `vi.stubEnv("${TLS_VAR}", "0");`],
  ["weakened-tls", "tests/tls8.json", `{ "${TLS_VAR}": "0" }`],
  // database-connection-outside-helper (tests/ except tests/supabase/support/db.ts)
  ["database-connection-outside-helper", "tests/p1.test.ts", `import pg from "${PG}";`],
  ["database-connection-outside-helper", "tests/p2.test.ts", `import { ${CLIENT_CTOR} } from '${PG}';`],
  ["database-connection-outside-helper", "tests/p3.test.ts", `const pg = require("${PG}");`],
  ["database-connection-outside-helper", "tests/p4.test.ts", `const pg = await import("${PG}");`],
  ["database-connection-outside-helper", "tests/p5.test.ts", `const c = new ${CLIENT_CTOR}({});`],
  ["database-connection-outside-helper", "tests/p6.test.ts", `const c = new pg.${POOL_CTOR}({});`],
  ["database-connection-outside-helper", "tests/p7.test.ts", `import "${PG}";`],
  ["database-connection-outside-helper", "tests/p8.test.ts", `import sql from "${POSTGRES}";`],
  ["database-connection-outside-helper", "tests/p9.test.ts", `const s = ${j("ne", "t")}.connect(5432);`],
  ["database-connection-outside-helper", "tests/supabase/support/db.tsx", `import pg from "${PG}";`],
  ["database-connection-outside-helper", "tests/supabase/support/db2.ts", `import pg from "${PG}";`],
  ["database-connection-outside-helper", "tests/supabase/db.ts", `import pg from "${PG}";`],
  // transaction-control-in-supabase-tests
  ["transaction-control-in-supabase-tests", "tests/supabase/a.supabase.spec.ts", `await q("${j("COM", "MIT")}");`],
  ["transaction-control-in-supabase-tests", "tests/supabase/support/b.ts", `await q("${j("trun", "cate")} t");`],
  ["transaction-control-in-supabase-tests", "tests/supabase/c.supabase.spec.ts", `await q("${j("DR", "OP")} TABLE t");`],
  ["transaction-control-in-supabase-tests", "tests/supabase/d.supabase.spec.ts", `set ${j("auto", "commit")} on`],
  // database-url-command-argument (scripts/)
  ["database-url-command-argument", "scripts/a.mjs", `run("${SUPA} db push --${j("db", "-url")} x");`],
  ["database-url-command-argument", "scripts/b.mjs", `run("${SUPA} migration list --${j("re", "mote")} x");`],
  ["database-url-command-argument", "scripts/c.mjs", `spawn("${SUPA}", ["x", ${PROC_ENV}.${j("DATABASE_", "URL")}]);`],
];

const passCases: Case[] = [
  ["secret-env-read", "docs/prose.md", `The ${SECRET_KEY} variable is never read.`],
  ["secret-env-read", "tests/stub.test.ts", `vi.stubEnv("${PUBLIC}SUPABASE_URL", "x");`],
  ["secret-env-read", "lib/public.ts", `const u = ${PROC_ENV}.${PUBLIC}SUPABASE_URL;`],
  ["harness-env-access", "tests/supabase/ok.ts", "export const ok = true;"],
  ["database-url-read", "tests/u.test.ts", `const u = ${PROC_ENV}.${j("DATABASE_", "URL")};`],
  ["client-non-public-env-read", "components/ok.tsx", `"${USE_CLIENT}";\nconst u = ${PROC_ENV}.${PUBLIC}SITE_URL;`],
  ["client-non-public-env-read", "lib/server.ts", `const m = ${PROC_ENV}.NODE_ENV;`],
  ["client-non-public-env-read", "components/text.tsx", `const s = "say ${USE_CLIENT}";\nconst m = ${PROC_ENV}.NODE_ENV;`],
  ["public-prefixed-secret-name", "lib/r.ts", `const n = "${PUBLIC}SUPABASE_URL";`],
  ["public-prefixed-secret-name", "docs/s.md", `Never create ${PUBLIC}${SERVICE_ROLE_KEY}.`],
  ["missing-server-only", "lib/db/result.ts", "export const ok = 1;"],
  ["missing-server-only", "lib/db/errors.ts", "export const e = 1;"],
  ["missing-server-only", "lib/db/repo.ts", "import 'server-only';\nexport const r = 1;"],
  ["missing-server-only", "lib/content/x.ts", "export const x = 1;"],
  ["get-session-call", "lib/supabase/server.ts", `await c.auth.${j("get", "Session")}();`],
  ["get-session-call", "lib/auth/claims.ts", 'import "server-only";\nawait c.auth.getClaims();'],
  ["console-call", "lib/content/z.ts", `${j("con", "sole")}.log(1);`],
  ["content-imports-data-layer", "lib/content/ok.ts", 'import { S } from "@/lib/validation/service";'],
  ["content-imports-data-layer", "lib/content/type.ts", 'import type { R } from "@/lib/db/result";'],
  ["contact-message-write", "lib/read.ts", `await c.from("${CONTACT}").select("id");`],
  ["contact-message-write", "lib/update.ts", `await c.from("${CONTACT}").update({ status: "read" });`],
  ["storage-upload", "lib/download.ts", 'await s.storage.from("b").download(p);'],
  ["public-write-endpoint", "app/api/ok/route.ts", "export async function GET() {}"],
  ["public-write-endpoint", "tests/action.test.ts", `"${USE_SERVER}";`],
  ["auth-route-name", "app/admin/login/page.tsx", "export default function P() {}"],
  ["auth-route-name", "components/login-form.tsx", "export function F() {}"],
  ["repository-imports-client-factory", "lib/db/ok.ts", `import "server-only";\nimport type { SupabaseClient } from "@${j("supa", "base")}/supabase-js";`],
  ["repository-imports-client-factory", "lib/db/env.ts", 'import "server-only";\nimport { getSupabasePublicEnv } from "@/lib/supabase/env";'],
  ["credential-database-url", "docs/host.md", `${POSTGRES}://example.test/db`],
  ["credential-database-url", "docs/user.md", `${POSTGRES}://user@example.test/db`],
  ["credential-database-url", "docs/https.md", "https://user:pw@example.test/"],
  ["untyped-any", "lib/db/ok1.ts", 'import "server-only";\n// Justified: external payload is untyped.\nconst v: any = x;'],
  ["untyped-any", "lib/db/ok2.ts", 'import "server-only";\nconst v = x as any; // Justified: test double'],
  ["untyped-any", "lib/db/ok3.ts", 'import "server-only";\nconst company = anything;'],
  ["untyped-any", "lib/content/any.ts", "const v: any = 1;"],
  ["weakened-tls", "tests/ok1.test.ts", `const o = { ${REJECT}: true };`],
  ["weakened-tls", "tests/ok2.test.ts", `if (${PROC_ENV}.${TLS_VAR} === "0") stop();`],
  ["weakened-tls", "app/ok3.ts", `const o = { ${REJECT}: ${FALSE} };`],
  ["database-connection-outside-helper", "tests/supabase/support/db.ts", `import pg from "${PG}";`],
  ["database-connection-outside-helper", "tests/fake.test.ts", "const fake = { connect: () => undefined };\nfake.connect();"],
  ["database-connection-outside-helper", "lib/x.ts", `import pg from "${PG}";`],
  ["transaction-control-in-supabase-tests", "tests/supabase/ok.supabase.spec.ts", 'await q("BEGIN");\nawait q("ROLLBACK");'],
  ["transaction-control-in-supabase-tests", "tests/other.test.ts", `await q("${j("COM", "MIT")}");`],
  ["database-url-command-argument", "lib/cli.ts", `run("--${j("db", "-url")} x");`],
];

describe("file detectors: genuine violations are detected (positive controls)", () => {
  it.each(violationCases)("%s fails for %s", (id, path, text) => {
    expect(checksOf(scanFileText(path, text))).toContain(id);
  });

  it("every detector is covered by at least one violation case and one pass case", () => {
    const ids = FILE_DETECTORS.map((d) => d.id).sort();
    expect(Array.from(new Set(violationCases.map((c) => c[0]))).sort()).toEqual(ids);
    expect(Array.from(new Set(passCases.map((c) => c[0]))).sort()).toEqual(ids);
  });

  it("each detector detects its own built-in positive control", () => {
    for (const d of FILE_DETECTORS) {
      expect(checksOf(scanFileText(d.control.path, d.control.text)), d.id).toContain(d.id);
    }
  });

  it("reports the line number of each violation", () => {
    const text = `const a = 1;\nconst b = 2;\nconst k = ${PROC_ENV}.${SECRET_KEY};\n`;
    expect(scanFileText("lib/a.ts", text)).toEqual([{ check: "secret-env-read", path: "lib/a.ts", line: 3, reason: "prohibited pattern" }]);
  });
});

describe("file detectors: compliant inputs pass", () => {
  it.each(passCases)("%s passes for %s", (id, path, text) => {
    expect(checksOf(scanFileText(path, text))).not.toContain(id);
  });
});

describe("harness-env-access: the single Supabase environment boundary", () => {
  const boundaryPath = "tests/supabase/support/environment.ts";

  it("scopes the detector to the designated Supabase paths", () => {
    const detector = FILE_DETECTORS.find((entry) => entry.id === "harness-env-access");
    expect(detector).toBeDefined();
    if (!detector) return;
    for (const path of [
      "tests/supabase/a.test.ts",
      boundaryPath,
      "vitest.supabase.config.ts",
      "tests/fixtures/approved-project-allowlist.ts",
    ]) {
      expect(detector.appliesTo(path)).toBe(true);
    }
    for (const path of [
      "tests/supabaseish/a.test.ts",
      "vitest.config.ts",
      "tests/fixtures/approved-project-allowlist-copy.ts",
      "tests/fixtures/approved-project-allowlist.tsx",
    ]) {
      expect(detector.appliesTo(path)).toBe(false);
    }
    expect(detector.appliesTo("tests/supabase/a.test.tsx")).toBe(true);
  });

  it.each([
    boundaryPath,
    "./tests/supabase/support/environment.ts",
    "tests\\supabase\\support\\environment.ts",
    ".\\tests\\supabase\\support\\environment.ts",
  ])("permits only the approved reads at the normalized boundary path %s", (path) => {
    expect(scanFileText(path, validEnvironmentBoundarySource())).toEqual([]);
  });

  it.each([
    "tests/supabase/support/environment-copy.ts",
    "tests/supabase/support/environment.tsx",
    "tests/supabase/support/sub/environment.ts",
    "tests/supabase/supporting/environment.ts",
    "tests\\supabase\\support\\environment-copy.ts",
    "tests/supabase/support/../support/environment.ts",
    "tests/Supabase/support/environment.ts",
    "tests/supabase-other/support/environment.ts",
    "C:\\workspace\\tests\\supabase\\support\\environment.ts",
  ])("does not grant the secret-read exception to lookalike or sibling path %s", (path) => {
    const findings = scanFileText(path, `${PROC_ENV}.${DEV_DB_URL};`);
    expect(checksOf(findings)).toContain("secret-env-read");
    if (path.replace(/\\/g, "/").startsWith("tests/supabase/")) {
      expect(checksOf(findings)).toContain("harness-env-access");
    } else {
      expect(checksOf(findings)).not.toContain("harness-env-access");
    }
  });

  it("does not exempt the approved database URL at any other path", () => {
    const findings = scanFileText("lib/other.ts", `${PROC_ENV}.${DEV_DB_URL};`);
    expect(checksOf(findings)).toContain("secret-env-read");
    expect(checksOf(findings)).toContain("database-url-read");
  });

  it("rejects other secret variables at the exact boundary", () => {
    const findings = scanFileText(
      boundaryPath,
      `${validEnvironmentBoundarySource()}\nconst other = ${PROC_ENV}.${SECRET_KEY};`,
    );
    expect(checksOf(findings)).toContain("secret-env-read");
    expect(checksOf(findings)).toContain("harness-env-access");
  });

  it("permits a literal bracket read but not unresolved, optional, aliased or whole-object access", () => {
    const allowedBracketRead = `${PROC_ENV}["${SUPABASE_URL_ENV}"]`;
    expect(
      checksOf(scanFileText(boundaryPath, `${validEnvironmentBoundarySource()}\nconst secondUrl = ${allowedBracketRead};`)),
    ).not.toContain("harness-env-access");

    const forbiddenAccesses = [
      `${PROC_ENV}.UNAPPROVED_VALUE`,
      `${PROC_ENV}[name]`,
      `${PROC_ENV}?.${SUPABASE_URL_ENV}`,
      `const { VALUE } = ${PROC_ENV};`,
      `const env = ${PROC_ENV};\nconst value = env.${SUPABASE_URL_ENV};`,
      `const proc = ${j("pro", "cess")};\nconst value = proc.env.${SUPABASE_URL_ENV};`,
      `let proc;\nproc = ${j("pro", "cess")};\nconst value = proc.env.${SUPABASE_URL_ENV};`,
      `const root = globalThis;\nconst value = root.process.env.${SUPABASE_URL_ENV};`,
      `const { process: proc } = globalThis;\nconst value = proc.env.${SUPABASE_URL_ENV};`,
      `const [proc] = [${j("pro", "cess")}];\nconst value = proc.env.${SUPABASE_URL_ENV};`,
      `const whole = { ...${PROC_ENV} };`,
      `Object.entries(${PROC_ENV});`,
      `Object.values(${PROC_ENV});`,
      `Object.keys(${PROC_ENV});`,
      `import { env } from "${j("node:", "process")}";`,
      `const proc = require("${j("pro", "cess")}");`,
      `const value = import.meta.env.${SUPABASE_URL_ENV};`,
      `const value = ${j("pro", "cess")}[name];`,
      `const value = (0, ${j("pro", "cess")});`,
      `const value = ${j("pro", "cess")}.cwd();`,
      `const value = globalThis.process.env.${SUPABASE_URL_ENV};`,
      `const value = globalThis?.process.env.${SUPABASE_URL_ENV};`,
    ];

    for (const access of forbiddenAccesses) {
      const findings = scanFileText(boundaryPath, `${validEnvironmentBoundarySource()}\n${access}`);
      expect(checksOf(findings), access).toContain("harness-env-access");
    }
  });

  it("requires exactly one name-only, case-insensitive PGSSL prefix enumeration", () => {
    expect(checksOf(scanFileText(boundaryPath, validEnvironmentBoundarySource()))).not.toContain("harness-env-access");
    expect(
      checksOf(scanFileText(boundaryPath, validEnvironmentBoundarySource().replace(pgsslNamesEnumeration(), ""))),
    ).toContain("harness-env-access");
    expect(
      checksOf(
        scanFileText(boundaryPath, `${validEnvironmentBoundarySource()}\n${pgsslNamesEnumeration()}`),
      ),
    ).toContain("harness-env-access");
    const withoutEnumeration = validEnvironmentBoundarySource().replace(pgsslNamesEnumeration(), "");
    expect(
      checksOf(scanFileText(boundaryPath, `${withoutEnumeration}\n// ${pgsslNamesEnumeration()}`)),
    ).toContain("harness-env-access");
    expect(
      checksOf(scanFileText(boundaryPath, `${withoutEnumeration}\nconst note = "${OBJECT_KEYS_PROCESS_ENV}";`)),
    ).toContain("harness-env-access");
    const regexLookalike = `const pattern = /${pgsslNamesEnumeration()}/;`;
    expect(
      checksOf(scanFileText(boundaryPath, `${withoutEnumeration}\n${regexLookalike}`)),
    ).toContain("harness-env-access");
    const controlFlowLookalikes = [
      `if (condition) /${pgsslNamesEnumeration()}/.test(input);`,
      `while (condition) /${pgsslNamesEnumeration()}/.test(input);`,
      `for (;;) /${pgsslNamesEnumeration()}/.test(input);`,
      `with (value) /${pgsslNamesEnumeration()}/.test(input);`,
    ];
    for (const lookalike of controlFlowLookalikes) {
      expect(
        checksOf(scanFileText(boundaryPath, `${withoutEnumeration}\n${lookalike}`)),
        lookalike,
      ).toContain("harness-env-access");
    }

    const blockContextLookalikes = [
      `while (condition) {\nbreak\n/${pgsslNamesEnumeration()}/.test(input);\n}`,
      `while (condition) {\ncontinue\n/${pgsslNamesEnumeration()}/.test(input);\n}`,
      `debugger\n/${pgsslNamesEnumeration()}/.test(input);`,
      `outer: while (condition) {\ncontinue outer\n/${pgsslNamesEnumeration()}/.test(input);\n}`,
      `if (condition) {} else /${pgsslNamesEnumeration()}/.test(input);`,
      `do /${pgsslNamesEnumeration()}/.test(input); while (condition);`,
      `if (condition) {}\n/${pgsslNamesEnumeration()}/.test(input);`,
      `{}\n/${pgsslNamesEnumeration()}/.test(input);`,
      `function f() {}\n/${pgsslNamesEnumeration()}/.test(input);`,
    ];
    for (const lookalike of blockContextLookalikes) {
      expect(
        checksOf(scanFileText(boundaryPath, `${withoutEnumeration}\n${lookalike}`)),
        lookalike,
      ).toContain("harness-env-access");
    }
    // Beside a genuine enumeration, a fake after an ambiguous slash is still
    // detected because the normal and conservative masks disagree about it.
    expect(
      checksOf(
        scanFileText(
          boundaryPath,
          `${validEnvironmentBoundarySource()}\n{}\n/${pgsslNamesEnumeration()}/.test(input);`,
        ),
      ),
    ).toContain("harness-env-access");

    for (const [declaration, name] of [
      [`const databaseUrl = ${PROC_ENV}.${DEV_DB_URL};`, DEV_DB_URL],
      [`const supabaseUrl = ${PROC_ENV}.${SUPABASE_URL_ENV};`, SUPABASE_URL_ENV],
      [`const tlsOverride = ${PROC_ENV}.${TLS_VAR};`, TLS_VAR],
    ] as const) {
      const withoutRead = validEnvironmentBoundarySource().replace(declaration, "");
      for (const prefix of [
        "if (condition) {} else ",
        "do ",
        "{}\n",
        "if (condition) {}\n",
        "while (condition) {\nbreak\n",
        "while (condition) {\ncontinue\n",
        "debugger\n",
        "outer: while (condition) {\ncontinue outer\n",
      ]) {
        const fakeRead = `${prefix}/${PROC_ENV}.${name}/.test(input);`;
        expect(
          checksOf(scanFileText(boundaryPath, `${withoutRead}\n${fakeRead}`)),
          fakeRead,
        ).toContain("harness-env-access");
      }
    }

    const permittedReads = [
      [`const databaseUrl = ${PROC_ENV}.${DEV_DB_URL};`, DEV_DB_URL],
      [`const supabaseUrl = ${PROC_ENV}.${SUPABASE_URL_ENV};`, SUPABASE_URL_ENV],
      [`const tlsOverride = ${PROC_ENV}.${TLS_VAR};`, TLS_VAR],
    ];
    for (const [declaration, name] of permittedReads) {
      const withoutRead = validEnvironmentBoundarySource().replace(declaration, "");
      const fakeRead = `if (condition) /${PROC_ENV}.${name}/.test(input);`;
      expect(
        checksOf(scanFileText(boundaryPath, `${withoutRead}\n${fakeRead}`)),
        name,
      ).toContain("harness-env-access");
    }

    const divisionExpressions = [
      "const quotient = (numerator + denominator) / divisor;",
      "const ratio = numerator / denominator;",
      "if (condition) numerator / denominator;",
    ];
    expect(
      checksOf(scanFileText(boundaryPath, `${validEnvironmentBoundarySource()}\n${divisionExpressions.join("\n")}`)),
    ).not.toContain("harness-env-access");
    const withoutSupabaseUrlRead = validEnvironmentBoundarySource().replace(
      `const supabaseUrl = ${PROC_ENV}.${SUPABASE_URL_ENV};`,
      "",
    );
    const divisionWithPermittedRead = `const ratio = (numerator) / ${PROC_ENV}.${SUPABASE_URL_ENV};`;
    expect(
      checksOf(scanFileText(boundaryPath, `${withoutSupabaseUrlRead}\n${divisionWithPermittedRead}`)),
    ).not.toContain("harness-env-access");

    // Fail-closed documented limitation: `(a) / X / c` is genuine division, but
    // the conservative mask treats `/ X /` as a regex, so the read is rejected.
    expect(
      checksOf(
        scanFileText(
          boundaryPath,
          `${withoutSupabaseUrlRead}\nconst ratio = (a) / ${PROC_ENV}.${SUPABASE_URL_ENV} / c;`,
        ),
      ),
    ).toContain("harness-env-access");

    const nonNameEnumerations = [
      `Object.values(${PROC_ENV});`,
      `Object.entries(${PROC_ENV});`,
      `const all = { ...${PROC_ENV} };`,
      `const values = Object.keys(${PROC_ENV}).map((name) => ${PROC_ENV}[name]);`,
    ];
    for (const access of nonNameEnumerations) {
      expect(
        checksOf(scanFileText(boundaryPath, `${validEnvironmentBoundarySource()}\n${access}`)),
        access,
      ).toContain("harness-env-access");
    }
  });

  it("does not treat member names spelled like keywords as statement keywords", () => {
    const hidden = `const v = globalThis.process.env.${SUPABASE_URL_ENV};`;
    for (const member of ["object.default", "object?.continue", "object.break", "object?.debugger", "object . else"]) {
      // Real division on both sides must not mask the forbidden access between.
      const source = `${validEnvironmentBoundarySource()}\nconst a = ${member} / 2; ${hidden} const b = c / 2;`;
      expect(checksOf(scanFileText(boundaryPath, source)), member).toContain("harness-env-access");
    }
    // Genuine keyword statements still hide a fake regex.
    const withoutEnumeration = validEnvironmentBoundarySource().replace(pgsslNamesEnumeration(), "");
    for (const statement of ["break", "continue", "debugger"]) {
      const fake = `while (condition) {\n${statement}\n/${pgsslNamesEnumeration()}/.test(input);\n}`;
      expect(checksOf(scanFileText(boundaryPath, `${withoutEnumeration}\n${fake}`)), statement).toContain(
        "harness-env-access",
      );
    }
    expect(checksOf(scanFileText(boundaryPath, validEnvironmentBoundarySource()))).not.toContain(
      "harness-env-access",
    );
  });

  it("does not exempt any other scanner detector at the boundary", () => {
    const text = [
      validEnvironmentBoundarySource(),
      `const tls = { ${REJECT}: ${FALSE} };`,
      `import pg from "${PG}";`,
      `await query("${j("COM", "MIT")}");`,
    ].join("\n");
    const findings = scanFileText(boundaryPath, text);
    expect(checksOf(findings)).not.toContain("secret-env-read");
    expect(checksOf(findings)).toContain("weakened-tls");
    expect(checksOf(findings)).toContain("database-connection-outside-helper");
    expect(checksOf(findings)).toContain("transaction-control-in-supabase-tests");
  });
});

describe("missing-server-only: the two named exceptions (Task 14.1 decision note)", () => {
  it("exempts exactly lib/db/result.ts and lib/db/errors.ts", () => {
    expect([...SERVER_ONLY_EXCEPTIONS].sort()).toEqual(["lib/db/errors.ts", "lib/db/result.ts"]);
    for (const path of SERVER_ONLY_EXCEPTIONS) expect(scanFileText(path, "export const x = 1;\n")).toEqual([]);
  });

  it.each([
    "lib/db/other.ts",
    "lib/db/Result.ts",
    "lib/db/ERRORS.ts",
    "lib/db/result.tsx",
    "lib/db/results.ts",
    "lib/db/errors.test.ts",
    "lib/db/result.ts.ts",
    "lib/db/sub/result.ts",
    "lib/db/result/index.ts",
    "lib/auth/result.ts",
    "lib/services/errors.ts",
    "lib\\db\\other.ts",
    "./lib/db/other.ts",
    "lib//db/other.ts",
    "lib/db/../db/result.ts",
  ])("still fails %s without server-only (no bypass through path variations)", (path) => {
    expect(checksOf(scanFileText(path, "export const x = 1;\n"))).toContain("missing-server-only");
  });

  it("treats an alternate separator for the same named file as that file", () => {
    expect(scanFileText("lib\\db\\result.ts", "export const x = 1;\n")).toEqual([]);
  });
});

describe("extractEnvReads", () => {
  it("resolves names in direct, bracket, destructuring and alias forms, and marks dynamic forms unresolved", () => {
    const text = [
      `a(${PROC_ENV}.ONE);`,
      `a(${PROC_ENV}["TWO"]);`,
      `const { THREE, FOUR: four, ...rest } = ${PROC_ENV};`,
      `const env = ${PROC_ENV};`,
      "a(env.FIVE);",
      `a(${PROC_ENV}[key]);`,
      `a(Object.keys(${PROC_ENV}));`,
    ].join("\n");
    expect(extractEnvReads(text)).toEqual([
      { name: "ONE", line: 1 },
      { name: "TWO", line: 2 },
      { name: "THREE", line: 3 },
      { name: "FOUR", line: 3 },
      { name: null, line: 3 },
      { name: "FIVE", line: 5 },
      { name: null, line: 6 },
      { name: null, line: 7 },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Client import graph
// ---------------------------------------------------------------------------

describe("checkClientImportGraph", () => {
  const client = (body: string): string => `"${USE_CLIENT}";\n${body}\n`;

  it.each([
    ['import { r } from "@/lib/db/repo";'],
    ['import { r } from "@/lib/auth/require-admin";'],
    ['import { v } from "@/lib/services/upload-validator";'],
    ['import { c } from "@/lib/supabase/server";'],
    ['import { r } from "../lib/db/repo";'],
    ['const m = await import("@/lib/db/repo");'],
    ['const m = require("@/lib/services/x");'],
    ['export { r } from "@/lib/db/repo";'],
  ])("fails a client module that imports a server module directly: %s", (line) => {
    const files = new Map([["components/a.tsx", client(line)]]);
    expect(checksOf(checkClientImportGraph(files))).toEqual(["client-imports-server-module"]);
  });

  it("fails a client module that reaches a server module through other modules", () => {
    const files = new Map([
      ["components/a.tsx", client('import { b } from "./b";')],
      ["components/b.ts", 'import { c } from "@/lib/helpers/c";'],
      ["lib/helpers/c/index.ts", 'import { r } from "../../db/repo";'],
      ["lib/db/repo.ts", 'import "server-only";'],
    ]);
    expect(checkClientImportGraph(files)).toEqual([
      { check: "client-imports-server-module", path: "components/a.tsx", reason: "client module reaches a server-only module (lib/db/repo.ts)" },
    ]);
  });

  it("passes type-only imports, server modules, public-client imports and import cycles", () => {
    const files = new Map([
      ["components/a.tsx", client('import type { R } from "@/lib/db/result";\nimport { b } from "./b";')],
      ["components/b.ts", 'import { a } from "./a";\nimport { e } from "@/lib/supabase/env";'],
      ["app/page.tsx", 'import { r } from "@/lib/db/repo";'],
      ["lib/supabase/env.ts", "export const e = 1;"],
    ]);
    expect(checkClientImportGraph(files)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Detector health
// ---------------------------------------------------------------------------

describe("checkDetectorHealth: an empty or never-matching detector is a failure", () => {
  it("reports no failure for the real detectors", () => {
    expect(checkDetectorHealth()).toEqual([]);
  });

  it("reports an empty detector list", () => {
    expect(checksOf(checkDetectorHealth([]))).toContain("detector-health");
  });

  it("reports a detector that never matches, or whose control is outside its scope", () => {
    const real = FILE_DETECTORS[0] as FileDetector;
    const never: FileDetector = { ...real, id: "never", find: () => [] };
    const outOfScope: FileDetector = { ...real, id: "out-of-scope", appliesTo: () => false };
    const reasons = checkDetectorHealth([never, outOfScope]).map((v) => v.reason);
    expect(reasons).toEqual([
      'detector "never" did not detect its positive control',
      'detector "out-of-scope" did not detect its positive control',
    ]);
  });
});

// ---------------------------------------------------------------------------
// Self-match over the real scan files (no exclusion)
// ---------------------------------------------------------------------------

describe("self-match: the scan passes over its own files with no exclusion", () => {
  const real = nodeFsAccess(process.cwd());

  it.each(["tests/support/tier1-scan.ts", "tests/tier1-scan.test.ts"])("passes over %s", (path) => {
    const read = real.readText(path);
    expect(read.ok, `${path} must be readable`).toBe(true);
    if (!read.ok) return;
    expect(scanFileText(path, read.text).map(formatViolation)).toEqual([]);
  });

  it("passes over tests/supabase/support/ (absent today, so the check is vacuous)", () => {
    const info = real.lstat("tests/supabase/support");
    if (info.status === "absent") {
      expect(info.status).toBe("absent");
      return;
    }
    expect(info).toEqual({ status: "present", kind: "directory" });
    const listing = real.readDir("tests/supabase/support");
    expect(listing.ok).toBe(true);
    if (!listing.ok) return;
    for (const entry of listing.entries) {
      const path = `tests/supabase/support/${entry.name}`;
      const read = real.readText(path);
      expect(read.ok, path).toBe(true);
      if (read.ok) expect(scanFileText(path, read.text).map(formatViolation)).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------
// Required command sources are readable (data loss prevention check)
// ---------------------------------------------------------------------------

describe("required command sources are readable by Node", () => {
  const real = nodeFsAccess(process.cwd());

  it("reads package.json, tasks.md and every docs/*.md file", () => {
    const docs = real.readDir("docs");
    expect(docs.ok).toBe(true);
    const paths = ["package.json", TASKS_FILE, ...(docs.ok ? docs.entries.filter((e) => /\.md$/i.test(e.name)).map((e) => `docs/${e.name}`) : [])];
    const unreadable = paths.filter((p) => !real.readText(p).ok);
    expect(unreadable).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Real, link-aware file-system access (temporary directory outside the repository)
// ---------------------------------------------------------------------------

describe("nodeFsAccess: link-aware backing (Scratch_Fixtures in a temporary directory)", () => {
  function withTempDir(run: (dir: string) => void): void {
    const dir = nodeFs.mkdtempSync(nodePath.join(os.tmpdir(), "nailup-tier1-"));
    const relative = nodePath.relative(process.cwd(), dir);
    expect(relative.startsWith("..") || nodePath.isAbsolute(relative)).toBe(true);
    try {
      run(dir);
    } finally {
      nodeFs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("reports types, reads text, identifies binary content and refuses paths outside the root", () => {
    withTempDir((dir) => {
      nodeFs.writeFileSync(nodePath.join(dir, "a.txt"), "hello\n");
      nodeFs.writeFileSync(nodePath.join(dir, "bom.txt"), "\ufeffbom\n");
      nodeFs.writeFileSync(nodePath.join(dir, "zero.bin"), Uint8Array.from([0x68, 0x00, 0x69]));
      nodeFs.writeFileSync(nodePath.join(dir, "bad.txt"), Uint8Array.from([0xc3, 0x28]));
      nodeFs.mkdirSync(nodePath.join(dir, "sub"));
      const fs = nodeFsAccess(dir);

      expect(fs.lstat("a.txt")).toEqual({ status: "present", kind: "file" });
      expect(fs.lstat("sub")).toEqual({ status: "present", kind: "directory" });
      expect(fs.lstat("missing")).toEqual({ status: "absent" });
      expect(fs.readText("a.txt")).toEqual({ ok: true, text: "hello\n" });
      expect(fs.readText("bom.txt")).toEqual({ ok: true, text: "bom\n" });
      expect(fs.readText("zero.bin")).toEqual({ ok: false, reason: "binary" });
      expect(fs.readText("bad.txt")).toEqual({ ok: false, reason: "binary" });
      expect(fs.readText("sub")).toEqual({ ok: false, reason: "not-regular" });
      expect(fs.readText("missing")).toEqual({ ok: false, reason: "unreadable" });
      const listing = fs.readDir(".");
      expect(listing.ok && listing.entries.find((e) => e.name === "sub")?.kind).toBe("directory");
      expect(fs.readDir("missing")).toEqual({ ok: false });
      expect(() => fs.readText("../outside.txt")).toThrow("tier1-scan: path outside the workspace");
    });
  });

  // Symbolic-link behaviour is proved deterministically with the injected
  // FsAccess above. Real file symbolic links need extra privileges on this
  // Windows machine, so no real-symlink test is kept. A directory junction
  // needs no privileges, so the real backing is checked with one where the
  // platform supports junctions.
  it.runIf(process.platform === "win32")(
    "reports a real Windows junction as a symbolic link, so discovery fails closed and never descends into it",
    () => {
      withTempDir((dir) => {
        nodeFs.mkdirSync(nodePath.join(dir, "real"));
        nodeFs.writeFileSync(nodePath.join(dir, "real", "inside.txt"), `${VALUE_SENTINEL}\n`);
        nodeFs.symlinkSync(nodePath.join(dir, "real"), nodePath.join(dir, "junction"), "junction");
        nodeFs.symlinkSync(nodePath.join(dir, "gone"), nodePath.join(dir, "dangling-junction"), "junction");
        const fs = nodeFsAccess(dir);

        expect(fs.lstat("junction")).toEqual({ status: "present", kind: "symlink" });
        expect(fs.lstat("dangling-junction")).toEqual({ status: "present", kind: "symlink" });
        const listing = fs.readDir(".");
        expect(listing.ok).toBe(true);
        if (!listing.ok) return;
        expect(listing.entries.find((e) => e.name === "junction")?.kind).toBe("symlink");
        expect(listing.entries.find((e) => e.name === "dangling-junction")?.kind).toBe("symlink");
        expect(fs.readText("junction")).toEqual({ ok: false, reason: "not-regular" });

        const discovery = discoverFiles(fs);
        expect(discovery.violations).toEqual([
          { check: "symbolic-link", path: "dangling-junction", reason: "symbolic link is not followed or scanned" },
          { check: "symbolic-link", path: "junction", reason: "symbolic link is not followed or scanned" },
        ]);
        expect(discovery.files).toEqual(["real/inside.txt"]);
        expect(discovery.files).not.toContain("junction/inside.txt");
      });
    },
  );
});
