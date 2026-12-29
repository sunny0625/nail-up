// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  APPOINTMENT_TRANSITIONS,
  ARTWORK_TRANSITIONS,
  checkConfigToml,
  checkMigrationSet,
  checkMigrationText,
  isSecretLikeSegment,
  lexSql,
  runMigrationStaticCheck,
  splitStatements,
} from "./support/migration-static-check";
import { formatViolation, type DirEntry, type EntryKind, type FsAccess, type Violation } from "./support/tier1-scan";

/*
 * Tests for the Static_Migration_Check (nail-up-supabase-foundation, Task 16.1),
 * following the Task 16.1 decision note. All inputs are deterministic in-memory
 * fixtures; the only real-repository read is the final run over the actual
 * (currently absent) supabase/migrations directory. Credential-like URL text is
 * built from fragments (Req 24.23).
 */

const j = (...parts: string[]): string => parts.join("");
const SCHEME = j("post", "gres");
const SENTINEL = j("sentinel-", "value-", "do-not-print");

const HEADER = "-- Purpose: test migration.\n-- Requirements: 2.1, 2.2\n";
const NAME = "20270101000000_example.sql";
const sql = (body: string): string => HEADER + body + "\n";
const checksOf = (violations: Violation[]): string[] => violations.map((v) => v.check);
const checksIn = (body: string, name = NAME): string[] => checksOf(checkMigrationText(name, sql(body)).violations);

// ---------------------------------------------------------------------------
// Lexer
// ---------------------------------------------------------------------------

describe("lexSql", () => {
  it("keeps the code the same length and blanks comments, literal contents and bodies", () => {
    const text = "select 1; -- note\n/* a /* nested */ b */ select 'x''y', \"Col\", $f$ body $f$, $1;\n";
    const lex = lexSql(text);
    expect(lex.code).toHaveLength(text.length);
    expect(lex.code).not.toContain("note");
    expect(lex.code).not.toContain("nested");
    expect(lex.code).not.toContain("x");
    expect(lex.code).toContain(" Col ");
    expect(lex.code).not.toContain("body");
    expect(lex.code).toContain("$1");
    expect(lex.literals.map((l) => l.value)).toEqual(["x'y"]);
    expect(lex.bodies.map((b) => b.inner)).toEqual([" body "]);
    expect(lex.quotedIdentifiers).toHaveLength(1);
    expect(lex.problems).toEqual([]);
  });

  it("handles escape strings, doubled quotes in identifiers and empty dollar tags", () => {
    const lex = lexSql("select E'a\\'b', \"a\"\"b\", $$ x $$;");
    expect(lex.literals).toEqual([{ index: 8, value: "a'b", escape: true }]);
    expect(lex.bodies.map((b) => b.inner)).toEqual([" x "]);
    expect(lex.problems).toEqual([]);
  });

  it("does not treat an identifier ending in E or a parameter as special", () => {
    const lex = lexSql("select some'a\\'; select $1, a$b$;");
    expect(lex.literals[0]?.escape).toBe(false);
    expect(lex.bodies).toEqual([]);
  });

  it.each([
    ["block comment", "select 1; /* never closed"],
    ["nested block comment", "/* a /* b */ select 1;"],
    ["string literal", "select 'open;"],
    ["escape string", "select E'open\\';"],
    ["quoted identifier", 'select "open;'],
    ["dollar-quoted body", "do $tag$ begin null; end $other$;"],
  ])("reports an unterminated %s and never silently skips the rest", (_label, text) => {
    const lex = lexSql(text);
    expect(lex.problems.map((p) => p.check)).toEqual(["unterminated-lexical-construct"]);
    expect(lex.code).toHaveLength(text.length);
  });

  it("fails closed on U& literals and identifiers", () => {
    expect(lexSql("select U&'d\\0061t';").problems.map((p) => p.check)).toEqual(["unsupported-lexical-construct"]);
    expect(lexSql('select U&"d\\0061t";').problems.map((p) => p.check)).toEqual(["unsupported-lexical-construct"]);
  });

  it("splits statements only at top-level semicolons", () => {
    const lex = lexSql("select ';'; create function f() as $$ begin null; end $$; select 2");
    expect(splitStatements(lex.code).map((s) => s.norm)).toEqual(["select ' '", "create function f() as", "select 2"]);
  });
});

// ---------------------------------------------------------------------------
// File name and header
// ---------------------------------------------------------------------------

describe("file name (provisional pattern) and header comment", () => {
  it.each([NAME, "20270101000000_private_schema_and_helpers.sql", "20270101000000_x1.sql"])("accepts %s", (name) => {
    expect(checksIn("select 1;", name)).toEqual([]);
  });

  it.each([
    "2027010100000_example.sql",
    "202701010000000_example.sql",
    "20270101000000-example.sql",
    "20270101000000_Example.sql",
    "20270101000000_.sql",
    "20270101000000_example_.sql",
    "20270101000000_example.SQL",
    "example.sql",
  ])("rejects %s", (name) => {
    expect(checksIn("select 1;", name)).toEqual(["migration-filename"]);
  });

  it.each([
    ["no header", "select 1;\n"],
    ["Purpose only", "-- Purpose: x\nselect 1;\n"],
    ["Requirements without a reference", "-- Purpose: x\n-- Requirements: none\nselect 1;\n"],
    ["empty Purpose", "-- Purpose:\n-- Requirements: 2.1\nselect 1;\n"],
    ["header after a blank line", "\n-- Purpose: x\n-- Requirements: 2.1\nselect 1;\n"],
    ["block-comment header", "/* Purpose: x\n Requirements: 2.1 */\nselect 1;\n"],
  ])("rejects a migration with %s", (_label, text) => {
    expect(checkMigrationText(NAME, text).violations).toEqual([
      { check: "migration-header", path: `supabase/migrations/${NAME}`, line: 1, reason: "missing header comment with Purpose and Requirements" },
    ]);
  });

  it("accepts a range reference such as 10.1 to 10.5", () => {
    expect(checkMigrationText(NAME, "-- Purpose: admin registry.\n-- Requirements: 10.1 to 10.5\nselect 1;\n").violations).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Statement checks
// ---------------------------------------------------------------------------

type Case = [label: string, body: string, expected: string[]];

const statementCases: Case[] = [
  // RLS (Req 2.7)
  ["public table with RLS enabled", "create table public.t (id uuid primary key);\nalter table public.t enable row level security;", []],
  ["public table without RLS", "create table public.t (id uuid primary key);", ["rls-not-enabled"]],
  ["unqualified table treated as public", "create table t (id uuid);", ["rls-not-enabled"]],
  ["quoted names normalised", 'create table "public"."t" (id uuid);\nalter table only public.t enable row level security;', []],
  ["RLS enabled on a different table", "create table public.a (id uuid);\nalter table public.b enable row level security;", ["rls-not-enabled"]],
  ["private table needs no RLS check", "create table private.status_transitions (machine text, from_status text, to_status text);", []],
  // Policies (Req 11.3 to 11.5)
  ["wrapped policy", "create policy p on public.t for select to authenticated using (user_id = (select auth.uid()));", []],
  ["wrapped is_admin", "create policy p on public.t for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));", []],
  ["policy without to", "create policy p on public.t for select using (true);", ["policy-without-to"]],
  ["to inside the expression does not count", "create policy p on public.t for select using (x = 'to') with check (y to z);", ["policy-without-to"]],
  ["unwrapped auth.uid()", "create policy p on public.t for select to authenticated using (user_id = auth.uid());", ["policy-unwrapped-call"]],
  ["unwrapped is_admin()", "create policy p on public.t for select to authenticated using (private.is_admin());", ["policy-unwrapped-call"]],
  ["uid is null branch", "create policy p on public.t for select to anon using ((select auth.uid()) is null or true);", ["policy-uid-is-null"]],
  ["unwrapped uid is null", "create policy p on public.t for select to anon using (auth.uid() is null);", ["policy-uid-is-null", "policy-unwrapped-call"]],
  ["alter policy also checked", "alter policy p on public.t using (user_id = auth.uid());", ["policy-unwrapped-call"]],
  ["storage policy", "create policy p on storage.objects for select to authenticated using (bucket_id = 'a' and (select private.is_admin()));", []],
  ["function body is not a policy", "create function private.is_admin() returns boolean language sql security definer set search_path = '' as $$ select exists (select 1 from public.admin_users where user_id = auth.uid()) $$;", []],
  // user_metadata (Req 10.3)
  ["user_metadata in a comment", "-- never uses user_metadata\nselect 1;", []],
  ["user_metadata in code", "create policy p on public.t for select to authenticated using ((select auth.jwt()) ->> user_metadata = 'x');", ["user-metadata"]],
  ["user_metadata in a policy literal", "create policy p on public.t for select to authenticated using (((select auth.jwt()) -> 'user_metadata' ->> 'role') = 'a');", ["user-metadata"]],
  ["user_metadata in a comment on literal", "comment on table private.t is 'no user_metadata';", ["user-metadata"]],
  ["user_metadata in a quoted identifier", 'select "user_metadata" from private.t;', ["user-metadata"]],
  ["user_metadata in a function body", "create function private.f() returns text language sql as $$ select auth.jwt() -> 'user_metadata' $$;", ["user-metadata"]],
  // Inserts (Req 1.8, 6.6, 9.4)
  ["storage bucket insert", "insert into storage.buckets (id, name, public) values ('artwork-pending', 'artwork-pending', false);", []],
  ["quoted storage bucket insert", 'insert into "storage"."buckets" (id) values (\'a\');', []],
  ["insert into a public table", "insert into public.services (id) values ('x');", ["data-insert"]],
  ["insert into an unqualified table", "insert into settings (key) values ('x');", ["data-insert"]],
  ["insert inside a CTE", "with a as (select 1) insert into public.services select * from a;", ["data-insert"]],
  ["insert text inside a literal", "select 'insert into public.services values (1)';", []],
  // Data-destroying statements (Req 2.6)
  ["drop table", "drop table public.t;", ["destructive-statement"]],
  ["drop schema", "drop schema private cascade;", ["destructive-statement"]],
  ["truncate", "truncate public.t;", ["destructive-statement"]],
  ["delete from", "delete from public.t where true;", ["destructive-statement"]],
  ["update set", "update public.t set a = 1;", ["destructive-statement"]],
  ["update with alias", "update only public.t as x set a = 1;", ["destructive-statement"]],
  ["upsert on conflict do update", "insert into storage.buckets (id) values ('a') on conflict (id) do update set public = false;", ["destructive-statement"]],
  ["drop column", "alter table public.t drop column c;", ["destructive-statement"]],
  ["drop without the column keyword", "alter table public.t drop c;", ["destructive-statement"]],
  ["alter column type", "alter table public.t alter column c type text;", ["destructive-statement"]],
  ["alter column set data type", "alter table public.t alter c set data type text;", ["destructive-statement"]],
  ["marker does not permit drop table", "-- nailup:approved-restricted: review-1\ndrop table public.t;", ["destructive-statement", "unused-approved-marker"]],
  ["foreign key on update set null", "create table private.x (s uuid references private.y(id) on update set null on delete restrict);", []],
  ["policy for update", "create policy p on public.t for update to authenticated using ((select private.is_admin()));", []],
  ["column grant of update", "revoke all on public.t from authenticated;\ngrant update (status) on public.t to authenticated;", []],
  ["alter column drop not null", "alter table private.x alter column c drop not null, alter c drop default;", []],
  ["trigger definition", "create trigger t before insert or update on private.x for each row execute function private.set_updated_at();", []],
  // Restricted drops and the Approved_Marker (Req 2.11)
  ["marked drop policy", "-- nailup:approved-restricted: review-1\ndrop policy p on public.t;", []],
  ["marked drop trigger", "-- nailup:approved-restricted: review-2\ndrop trigger if exists t on private.x;", []],
  ["marked drop function", "-- nailup:approved-restricted: review-3\ndrop function private.f();", []],
  ["marked drop constraint", "-- nailup:approved-restricted: review-4\nalter table public.t drop constraint c;", []],
  ["drop policy without marker", "drop policy p on public.t;", ["restricted-without-marker"]],
  ["drop trigger without marker", "drop trigger t on private.x;", ["restricted-without-marker"]],
  ["drop function without marker", "drop function private.f();", ["restricted-without-marker"]],
  ["drop constraint without marker", "alter table public.t drop constraint c;", ["restricted-without-marker"]],
  ["marker separated by a blank line", "-- nailup:approved-restricted: review-1\n\ndrop policy p on public.t;", ["restricted-without-marker", "unused-approved-marker"]],
  ["marker without a space", "--nailup:approved-restricted: review-1\ndrop policy p on public.t;", ["restricted-without-marker"]],
  ["marker without a reference", "-- nailup:approved-restricted:\ndrop policy p on public.t;", ["restricted-without-marker"]],
  ["marker with another prefix", "-- nailup:approved: review-1\ndrop policy p on public.t;", ["restricted-without-marker"]],
  // Function bodies (decision note (c))
  ["trigger body assignment", "create function private.set_updated_at() returns trigger language plpgsql set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;", []],
  ["insert in a body", "create function private.f() returns void language plpgsql as $f$ begin insert into private.log values (1); end $f$;", ["function-body-statement"]],
  ["update in a body", "create function private.f() returns void language plpgsql as $$ begin update private.t set a = 1; end $$;", ["function-body-statement"]],
  ["delete in a body", "create function f() returns void language plpgsql as $f$ begin delete from public.t; end $f$;", ["function-body-statement"]],
  ["truncate in a body", "create function private.f() returns void language plpgsql as $$ begin truncate private.t; end $$;", ["function-body-statement"]],
  ["execute in a body", "create function private.f() returns void language plpgsql as $$ begin execute 'select 1'; end $$;", ["function-body-statement"]],
  ["DML split across lines in a body", "create function private.f() returns void language plpgsql as $$ begin\n  delete\n  from private.t; end $$;", ["function-body-statement"]],
  ["DML inside a body literal", "create function private.f() returns void language plpgsql as $$ begin perform private.run('delete from public.t'); end $$;", ["function-body-statement"]],
  ["single-quoted sql body", "create function private.f() returns void language sql as 'delete from public.t';", ["function-body-statement"]],
  ["do block with DML", "do $$ begin insert into public.services values (1); end $$;", ["do-statement", "function-body-statement"]],
  ["unterminated literal inside a body", "create function private.f() returns text language sql as $$ select 'open $$;", ["unterminated-lexical-construct"]],
  // Comments and literals are never statements
  ["prohibited text in comments", "-- drop table x; delete from y; insert into public.z\n/* truncate t; /* nested */ update public.t set a = 1; */\nselect 1;", []],
  ["prohibited text in a literal", "select 'drop table x; truncate t; update public.t set a = 1';", []],
  ["doubled quote in a default", "create table private.t (a text default 'it''s');", []],
  ["unterminated default literal", "create table private.t (a text default 'oops);", ["unterminated-lexical-construct"]],
  ["upper-case keywords", "CREATE TABLE PUBLIC.T (ID UUID);\nALTER TABLE PUBLIC.T ENABLE ROW LEVEL SECURITY;", []],
];

const unlistedDrops = ["view v", "materialized view v", "index i", "type t", "extension e", "sequence s", "role r", "owned by r", "procedure p()", "domain d"];

describe("migration statement checks", () => {
  it.each(statementCases)("%s", (_label, body, expected) => {
    expect(checksIn(body).sort()).toEqual([...expected].sort());
  });

  it.each(unlistedDrops)("fails drop %s with or without a marker", (object) => {
    expect(checksIn(`drop ${object};`)).toEqual(["unlisted-drop"]);
    expect(checksIn(`-- nailup:approved-restricted: review-1\ndrop ${object};`).sort()).toEqual(["unlisted-drop", "unused-approved-marker"]);
  });

  it("reports the line of each finding", () => {
    const body = "select 1;\n\ncreate policy p on public.t for select\n  to authenticated\n  using (user_id = auth.uid());\ndrop policy q on public.t;";
    const violations = checkMigrationText(NAME, sql(body)).violations;
    expect(violations.map((v) => [v.check, v.line])).toEqual([
      ["policy-unwrapped-call", 7],
      ["restricted-without-marker", 8],
    ]);
  });

  it("reports body findings at their own line", () => {
    const body = "create function private.f() returns void language plpgsql as $$\nbegin\n  null;\n  delete from private.t;\nend $$;";
    expect(checkMigrationText(NAME, sql(body)).violations).toEqual([
      { check: "function-body-statement", path: `supabase/migrations/${NAME}`, line: 6, reason: "data change, truncate or execute inside a function body" },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Grants and revokes (decision note (g))
// ---------------------------------------------------------------------------

const grantCases: Case[] = [
  ["column grant after revoke all", "revoke all on public.settings from anon;\ngrant select (key, value) on public.settings to anon;", []],
  ["revoke all privileges matches", "revoke all privileges on table public.t from anon, authenticated;\ngrant select, insert on table public.t to anon, authenticated;", []],
  ["grant without any revoke", "grant select on public.services to anon, authenticated;", ["grant-without-revoke", "grant-without-revoke"]],
  ["revoke for one grantee only", "revoke all on public.services from anon;\ngrant select on public.services to anon, authenticated;", ["grant-without-revoke"]],
  ["grant before revoke", "grant select on public.t to anon;\nrevoke all on public.t from anon;", ["grant-without-revoke"]],
  ["revoke of specific privileges", "revoke select on public.t from anon;\ngrant select on public.t to anon;", ["grant-without-revoke"]],
  ["column-level revoke", "revoke all (a) on public.t from anon;\ngrant select (a) on public.t to anon;", ["grant-without-revoke"]],
  ["revoke grant option for", "revoke grant option for all on public.t from anon;\ngrant select on public.t to anon;", ["grant-without-revoke"]],
  ["revoke on another table", "revoke all on public.a from anon;\ngrant select on public.b to anon;", ["grant-without-revoke"]],
  ["unqualified and quoted names match", 'revoke all on t from anon;\ngrant select on "public"."t" to anon;', []],
  ["multiple tables", "revoke all on public.a, public.b from anon;\ngrant select on public.a, public.b, public.c to anon;", ["grant-without-revoke"]],
  ["grant all privileges after revoke all", "revoke all on public.t from authenticated;\ngrant all privileges on public.t to authenticated;", []],
  ["table grant to public", "revoke all on public.t from public;\ngrant select on public.t to public;", ["grant-to-public"]],
  ["grant on all tables in schema", "grant select on all tables in schema public to anon;", ["grant-all-tables-in-schema"]],
  ["grant on all tables to public", "grant select on all tables in schema public to public;", ["grant-all-tables-in-schema"]],
  ["grant on all tables to another role", "grant select on all tables in schema public to service_role;", []],
  ["default privileges grant", "alter default privileges in schema public grant select on tables to anon;", ["default-privileges-grant"]],
  ["default privileges grant to public", "alter default privileges grant execute on functions to public;", ["default-privileges-grant"]],
  ["default privileges revoke", "alter default privileges in schema public revoke all on tables from anon;", []],
  ["function grant", "grant execute on function private.is_admin() to authenticated;", []],
  ["function revoke from public", "revoke all on function private.is_admin() from public, anon;", []],
  ["schema grant", "grant usage on schema private to authenticated;", []],
  ["schema revoke", "revoke all on schema private from public;", []],
  ["grant to another role", "grant select on public.t to service_role;", []],
  ["role membership grant of a protected role", "grant authenticated to someone;", ["role-membership-change"]],
  ["role membership grant between other roles", "grant reporting to analyst;", []],
];

describe("table grants and revokes", () => {
  it.each(grantCases)("%s", (_label, body, expected) => {
    expect(checksIn(body).sort()).toEqual([...expected].sort());
  });
});

// ---------------------------------------------------------------------------
// O6 transition rows (decision note (a))
// ---------------------------------------------------------------------------

const M4 = "20270104000000_scheduling_tables.sql";
const M5 = "20270105000000_appointments.sql";
const M6 = "20270106000000_artwork_submissions.sql";
const pairsOf = (rows: readonly string[]): [string, string, string][] => rows.map((r) => r.split(":") as [string, string, string]);
const insertRows = (rows: [string, string, string][]): string =>
  `insert into private.status_transitions (machine, from_status, to_status) values ${rows.map(([m, f, t]) => `('${m}', '${f}', '${t}')`).join(", ")};`;
const APPT = insertRows(pairsOf(APPOINTMENT_TRANSITIONS));
const ART = insertRows(pairsOf(ARTWORK_TRANSITIONS));
const setChecks = (files: [string, string][]): string[] =>
  checksOf(checkMigrationSet(files.map(([name, body]) => ({ name, text: sql(body) })))).sort();

describe("O6 transition rows across migrations", () => {
  it("passes with neither transition migration present", () => {
    expect(setChecks([[M4, "select 1;"]])).toEqual([]);
    expect(setChecks([])).toEqual([]);
  });

  it("passes with only migration 5 holding exactly the five appointment rows", () => {
    expect(setChecks([[M4, "select 1;"], [M5, APPT]])).toEqual([]);
  });

  it("passes with the rows split across statements and in upper-case keywords", () => {
    const rows = pairsOf(APPOINTMENT_TRANSITIONS);
    const body = [insertRows(rows.slice(0, 2)), insertRows(rows.slice(2)).replace("insert into", "INSERT INTO").replace(" values ", " VALUES ")].join("\n");
    expect(setChecks([[M5, body]])).toEqual([]);
  });

  it("passes with both migrations holding exactly the nine rows", () => {
    expect(setChecks([[M5, APPT], [M6, ART]])).toEqual([]);
  });

  it("fails migration 5 with no transition rows", () => {
    expect(setChecks([[M5, "select 1;"]])).toEqual(["missing-transition-row"]);
  });

  it("fails a missing appointment row", () => {
    expect(setChecks([[M5, insertRows(pairsOf(APPOINTMENT_TRANSITIONS).slice(1))]])).toEqual(["missing-transition-row"]);
  });

  it("fails an extra appointment row", () => {
    const rows = [...pairsOf(APPOINTMENT_TRANSITIONS), ["appointment", "completed", "pending"] as [string, string, string]];
    expect(setChecks([[M5, insertRows(rows)]])).toEqual(["extra-transition-row"]);
  });

  it("fails a same-status row", () => {
    const rows = [...pairsOf(APPOINTMENT_TRANSITIONS), ["appointment", "pending", "pending"] as [string, string, string]];
    expect(setChecks([[M5, insertRows(rows)]])).toEqual(["extra-transition-row", "same-status-transition-row"]);
  });

  it("fails a duplicate row within a file and across files", () => {
    expect(setChecks([[M5, `${APPT}\n${insertRows([["appointment", "pending", "confirmed"]])}`]])).toEqual(["duplicate-transition-row"]);
    expect(setChecks([[M5, `${APPT}\n${insertRows([["artwork", "pending", "approved"]])}`], [M6, ART]])).toEqual(["duplicate-transition-row", "extra-transition-row"]);
  });

  it("fails artwork rows in migration 5", () => {
    expect(setChecks([[M5, `${APPT}\n${ART}`]])).toEqual(["extra-transition-row"]);
  });

  it("fails migration 6 without migration 5", () => {
    expect(setChecks([[M6, ART]])).toEqual(["missing-transition-migration"]);
  });

  it("fails migration 6 with wrong rows", () => {
    expect(setChecks([[M5, APPT], [M6, insertRows(pairsOf(ARTWORK_TRANSITIONS).slice(0, 3))]])).toEqual(["missing-transition-row"]);
    const direct = [...pairsOf(ARTWORK_TRANSITIONS), ["artwork", "approved", "rejected"] as [string, string, string]];
    expect(setChecks([[M5, APPT], [M6, insertRows(direct)]])).toEqual(["extra-transition-row"]);
  });

  it("fails a transition insert in any other migration", () => {
    expect(setChecks([[M4, APPT]])).toEqual(["unauthorized-transition-insert"]);
    expect(setChecks([["20270107000000_fix_appointments.sql", APPT], [M5, APPT]])).toContain("unauthorized-transition-insert");
  });

  it("fails duplicate transition migration file names", () => {
    expect(setChecks([[M5, APPT], ["20270108000000_appointments.sql", APPT]])).toEqual(
      ["duplicate-transition-migration", "duplicate-transition-migration", "unauthorized-transition-insert", "unauthorized-transition-insert"],
    );
  });

  it.each([
    ["quoted identifiers", APPT.replace("private.status_transitions", '"private"."status_transitions"')],
    ["upper-case identifiers", APPT.replace("(machine,", "(MACHINE,")],
    ["another column order", APPT.replace("(machine, from_status, to_status)", "(from_status, machine, to_status)")],
    ["an extra column", APPT.replace("to_status)", "to_status, note)").replace(/'\)/g, "', 'x')")],
    ["a select source", "insert into private.status_transitions (machine, from_status, to_status) select 'appointment', 'pending', 'confirmed';"],
    ["on conflict", APPT.replace(/;$/, " on conflict do nothing;")],
    ["returning", APPT.replace(/;$/, " returning machine;")],
    ["a default value", APPT.replace("'confirmed')", "default)")],
    ["an escape string", APPT.replace("'appointment'", "E'appointment'")],
    ["spaces around the dot", APPT.replace("private.status_transitions", "private . status_transitions")],
  ])("fails a transition insert with %s", (_label, body) => {
    expect(setChecks([[M5, body]])).toEqual(["missing-transition-row", "transition-insert-form"]);
  });
});

// ---------------------------------------------------------------------------
// supabase/config.toml (decision note (f))
// ---------------------------------------------------------------------------

describe("checkConfigToml", () => {
  it.each([
    'secret = "env(SUPABASE_AUTH_SECRET)"',
    'openai_api_key = "env(OPENAI_API_KEY)"',
    "auth_token = 'env(TWILIO_TOKEN)'",
    "enable_refresh_token_rotation = true",
    "refresh_token_reuse_interval = 10",
    'jwt_secret = ""',
    "password_requirements = ''",
    'site_url = "http://127.0.0.1:3000"',
    'monkey = "banana"',
    'apikey = "abc"',
    'uri = "pg-functions://postgres/public/hook"',
    "minimum_password_length = 6",
    "token_expiry = 1979-05-27T07:32:00Z",
    "# secret = \"abc\"",
    '[auth.hook.custom_access_token]\nenabled = true\nuri = "pg-functions://postgres/public/custom_access_token_hook"',
  ])("passes %j", (toml) => {
    expect(checkConfigToml(toml)).toEqual([]);
  });

  it.each([
    ['secret = "abc123"', "config-secret-value"],
    ["Secret = 'x' # note", "config-secret-value"],
    ["password = hunter2", "config-secret-value"],
    ['apiKey = "x"', "config-secret-value"],
    ['service-role-key = "x"', "config-secret-value"],
    ['"db.password" = "x"', "config-secret-value"],
    ['secret = ["x"]', "config-secret-value"],
    ["secret = { v = 1 }", "config-secret-value"],
    ['secret = "env(lower)"', "config-secret-value"],
    ['secret = "env(A) "', "config-secret-value"],
    ['token = """\nabc\n"""', "config-secret-value"],
    ["db password = x", "config-unparsed-secret-line"],
    ["just a secret line", "config-unparsed-secret-line"],
  ])("fails %j", (toml, check) => {
    expect(checksOf(checkConfigToml(toml))).toEqual([check]);
  });

  it("fails PostgreSQL URL text in comments and values, with or without credentials", () => {
    const withCredentials = j(SCHEME, "ql://", "us", "er:", "pa", "ss@", "h/db");
    expect(checksOf(checkConfigToml(`# ${SCHEME}://h/db`))).toEqual(["config-database-url"]);
    expect(checksOf(checkConfigToml(`url = "${j(SCHEME, "ql")}://h/db"`))).toEqual(["config-database-url"]);
    expect(checksOf(checkConfigToml(`db_url = "${withCredentials}"`))).toEqual(["config-database-url"]);
    expect(checksOf(checkConfigToml(`x = "${SCHEME.toUpperCase()}://h"`))).toEqual(["config-database-url"]);
  });

  it("does not read lines inside a multi-line string as keys", () => {
    expect(checkConfigToml('note = """\nsecret = "abc"\n"""')).toEqual([]);
  });

  it("splits key segments into words exactly as recorded, including the concatenated-word limitation", () => {
    expect(["jwt_secret", "openai_api_key", "refresh_token_reuse_interval", "apiKey", "service-role-key", "SECRET"].every(isSecretLikeSegment)).toBe(true);
    expect(["monkey", "apikey", "keycloak", "secrets", "tokens", "passwords"].some(isSecretLikeSegment)).toBe(false);
  });

  it("never prints a value in a diagnostic", () => {
    const text = checkConfigToml(`secret = "${SENTINEL}"\npassword = ${SENTINEL}\n# ${SCHEME}://${SENTINEL}`).map(formatViolation).join("\n");
    expect(text).toContain("supabase/config.toml:1");
    expect(text).not.toContain(SENTINEL);
  });
});

// ---------------------------------------------------------------------------
// Security amendment (i), 2026-12-26
// ---------------------------------------------------------------------------

const plpgsql = (body: string): string => `create function private.f() returns void language plpgsql as $$ begin ${body} end $$;`;

const amendmentCases: Case[] = [
  // (i)(A) Procedural SQL
  ["top-level do", "do $$ begin null; end $$;", ["do-statement"]],
  ["do with a language clause", "do language plpgsql $$ begin null; end $$;", ["do-statement"]],
  ["do wrapping drop table", "do $$ begin drop table public.services; end $$;", ["do-statement", "function-body-ddl"]],
  ["do wrapping a grant", "do $$ begin grant select on public.t to anon; end $$;", ["do-statement", "function-body-ddl"]],
  ["body drop", plpgsql("drop table private.t;"), ["function-body-ddl"]],
  ["body grant", plpgsql("grant select on public.t to anon;"), ["function-body-ddl"]],
  ["body revoke", plpgsql("revoke all on public.t from anon;"), ["function-body-ddl"]],
  ["body alter", plpgsql("alter table public.t disable row level security;"), ["function-body-ddl"]],
  ["body create policy", plpgsql("create policy p on public.t to anon using (true);"), ["function-body-ddl"]],
  ["body create table", plpgsql("create table public.x (id int);"), ["function-body-ddl"]],
  ["body merge", plpgsql("merge into public.t using s on true when matched then do nothing;"), ["function-body-ddl"]],
  ["body copy", plpgsql("copy public.t from stdin;"), ["function-body-ddl"]],
  ["body comment", plpgsql("comment on table public.t is null;"), ["function-body-ddl"]],
  ["body security label", plpgsql("security label on table public.t is null;"), ["function-body-ddl"]],
  ["body reassign owned", plpgsql("reassign owned by anon to postgres;"), ["function-body-ddl"]],
  ["DDL words in a body literal pass", plpgsql("raise exception 'cannot alter, create, grant or drop this';"), []],
  ["DDL words in a body comment pass", plpgsql("-- drop table, grant, alter\n  null;"), []],
  ["identifiers containing DDL words pass", plpgsql("perform private.create_entry(); new.created_at := now();"), []],
  ["DDL inside a single-quoted sql body", "create function private.f() returns void language sql as 'drop table private.t';", ["function-body-ddl"]],
  ["query_to_xml call", "select query_to_xml('select 1', true, true, '');", ["sql-executing-function"]],
  ["query_to_xmlschema call", "select query_to_xmlschema('select 1', true, true, '');", ["sql-executing-function"]],
  ["query_to_xml_and_xmlschema call", "select query_to_xml_and_xmlschema('select 1', true, true, '');", ["sql-executing-function"]],
  ["cursor_to_xml call", "select cursor_to_xml(c, 1, true, true, '');", ["sql-executing-function"]],
  ["qualified dblink call", "select public.dblink('conn', 'select 1');", ["sql-executing-function"]],
  ["dblink_exec call", "select dblink_exec('conn', 'select 1');", ["sql-executing-function"]],
  ["SQL-executing names in comments and literals pass", "-- query_to_xml(\nselect 'dblink_exec(';", []],
  ["unlisted function is not added silently (limitation)", "select table_to_xml('public.t', true, true, '');", []],
  // (i)(B) MERGE and COPY
  ["merge", "merge into public.t using private.s on true when matched then delete;", ["merge-statement"]],
  ["merge after with", "with s as (select 1 as id) merge into public.t using s on true when not matched then insert values (1);", ["merge-statement"]],
  ["copy from", "copy public.services from stdin;", ["copy-statement"]],
  ["copy into transition table", "copy private.status_transitions from stdin;", ["copy-statement"]],
  ["copy to", "copy (select 1) to stdout;", ["copy-statement"]],
  ["merge and copy in literals pass", "select 'merge into x; copy t from stdin';", []],
  // (i)(C) Role privileges
  ["grant a role to anon", "grant service_role to anon;", ["role-membership-change"]],
  ["grant anon to a role", "grant anon to authenticator;", ["role-membership-change"]],
  ["grant with admin option", "grant authenticated to x with admin option;", ["role-membership-change"]],
  ["grant to public", "grant reporting to public;", ["role-membership-change"]],
  ["quoted protected role", 'grant "ANON" to x;', ["role-membership-change"]],
  ["revoke membership", "revoke authenticated from y;", ["role-membership-change"]],
  ["revoke admin option for", "revoke admin option for anon from x;", ["role-membership-change"]],
  ["alter role bypassrls", "alter role anon bypassrls;", ["alter-protected-role"]],
  ["alter role set statement_timeout", "alter role authenticated set statement_timeout = '5s';", ["alter-protected-role"]],
  ["alter user password", `alter user anon with password '${j("not-a-", "real-value")}';`, ["alter-protected-role"]],
  ["alter group public", "alter group public add user x;", ["alter-protected-role"]],
  ["alter role all", "alter role all set search_path = public;", ["alter-protected-role"]],
  ["alter quoted role rename", 'alter role "Authenticated" rename to x;', ["alter-protected-role"]],
  ["alter an unprotected role", "alter role reporting set statement_timeout = '5s';", []],
  ["table, column, function and schema grants keep (g)", "revoke all on public.t from anon;\ngrant select (a) on public.t to anon;\ngrant execute on function private.is_admin() to authenticated;\ngrant usage on schema private to authenticated;", []],
  // (i)(D) Metadata identifiers
  ["raw_user_meta_data in code", "create policy p on public.t for select to authenticated using (exists (select 1 from auth.users u where u.raw_user_meta_data is not null));", ["user-metadata"]],
  ["raw_user_meta_data in a literal", "select 'raw_user_meta_data';", ["user-metadata"]],
  ["raw_user_meta_data in a quoted identifier", 'select "RAW_USER_META_DATA" from private.t;', ["user-metadata"]],
  ["raw_user_meta_data in a body", plpgsql("perform raw_user_meta_data;"), ["user-metadata"]],
  ["raw_user_meta_data in a body literal", plpgsql("perform private.log('Raw_User_Meta_Data');"), ["user-metadata"]],
  ["raw_user_meta_data in a comment passes", "-- raw_user_meta_data is never used\nselect 1;", []],
  ["escaped raw_user_meta_data", "select E'raw\\x5fuser\\x5fmeta\\x5fdata';", ["user-metadata"]],
  // Correction (2): E-string decoding
  ["E-string hex escape of user_metadata", "select (select auth.jwt()) -> E'user\\x5fmetadata';", ["user-metadata"]],
  ["E-string unicode escape of user_metadata", "select (select auth.jwt()) -> E'user\\u005fmetadata';", ["user-metadata"]],
  ["E-string octal escape of user_metadata", "select E'user\\137metadata';", ["user-metadata"]],
  ["E-string escape inside a body literal", plpgsql("perform private.run(E'delete\\x20from public.t');"), ["function-body-statement"]],
  ["ordinary string backslashes are not escapes", "select 'user\\x5fmetadata';", []],
  // (i)(E) Row level security and triggers; correction (5)
  ["select into public", "select * into public.x from private.y;", ["select-into-public"]],
  ["select into unqualified", "select 1 as a into x;", ["select-into-public"]],
  ["select into unlogged public", "select 1 as a into unlogged public.x;", ["select-into-public"]],
  ["select into temp passes", "select 1 as a into temp x;", []],
  ["select into temporary table passes", "select 1 as a into temporary table x;", []],
  ["select into private passes", "select * into private.x from private.y;", []],
  ["with insert is not select into", "with a as (select 1) insert into public.t select * from a;", ["data-insert"]],
  ["disable RLS on public", "alter table public.t disable row level security;", ["rls-disabled"]],
  ["disable RLS on unqualified", "alter table only t disable row level security;", ["rls-disabled"]],
  ["enable then disable in one file", "create table public.t (id uuid);\nalter table public.t enable row level security;\nalter table public.t disable row level security;", ["rls-disabled"]],
  ["disable RLS on private passes", "alter table private.t disable row level security;", []],
  ["disable trigger on public", "alter table public.appointments disable trigger appointments_transition;", ["trigger-disabled"]],
  ["disable trigger all", "alter table public.t disable trigger all;", ["trigger-disabled"]],
  ["disable trigger user", "alter table t disable trigger user;", ["trigger-disabled"]],
  ["disable trigger on private passes", "alter table private.t disable trigger all;", []],
  ["enable trigger passes", "alter table public.t enable trigger all;", []],
  // (i)(F) Restricted drops; correction (7)
  ["marked drop with restrict", "-- nailup:approved-restricted: review-1\ndrop function private.f() restrict;", []],
  ["marked drop with cascade", "-- nailup:approved-restricted: review-1\ndrop function private.f() cascade;", ["restricted-cascade"]],
  ["marked drop constraint with cascade", "-- nailup:approved-restricted: review-1\nalter table public.t drop constraint c cascade;", ["restricted-cascade"]],
  ["two drops on the marked line", "-- nailup:approved-restricted: review-1\ndrop policy a on public.t; drop policy b on public.t;", ["restricted-without-marker", "restricted-without-marker"]],
  ["marked drop sharing its line", "-- nailup:approved-restricted: review-1\ndrop policy a on public.t; select 1;", ["restricted-without-marker"]],
  ["marked drop after other code on its line", "-- nailup:approved-restricted: review-1\nselect 1; drop policy a on public.t;", ["restricted-without-marker"]],
  ["marked drop of two functions", "-- nailup:approved-restricted: review-1\ndrop function private.a(), private.b();", ["restricted-multiple-objects"]],
  ["marked function with several arguments is one object", "-- nailup:approved-restricted: review-1\ndrop function private.f(integer, text);", []],
  ["two constraints in one marked statement", "-- nailup:approved-restricted: review-1\nalter table public.t drop constraint a, drop constraint b;", ["restricted-multiple-objects"]],
  ["unused marker", "-- nailup:approved-restricted: review-1\nselect 1;", ["unused-approved-marker"]],
  ["marker text after code is not a marker", "select 1; -- nailup:approved-restricted: review-1\ndrop policy a on public.t;", ["restricted-without-marker"]],
  ["marker text inside a dollar body is not a marker", "select $$\n-- nailup:approved-restricted: review-1\n$$;\ndrop policy a on public.t;", ["restricted-without-marker"]],
  ["two markers, two drops", "-- nailup:approved-restricted: review-1\ndrop policy a on public.t;\n-- nailup:approved-restricted: review-2\ndrop policy b on public.t;", []],
  // Correction (3): null-check variants
  ["isnull", "create policy p on public.t for select to anon using ((select auth.uid()) isnull);", ["policy-uid-is-null"]],
  ["is not distinct from null", "create policy p on public.t for select to anon using ((select auth.uid()) is not distinct from null);", ["policy-uid-is-null"]],
  ["null is not distinct from wrapped uid", "create policy p on public.t for select to anon using (null is not distinct from (select auth.uid()));", ["policy-uid-is-null"]],
  ["null is not distinct from unwrapped uid", "create policy p on public.t for select to anon using (null is not distinct from auth.uid());", ["policy-uid-is-null", "policy-unwrapped-call"]],
  ["is not null passes", "create policy p on public.t for select to authenticated using ((select auth.uid()) is not null);", []],
  // Correction (4)
  ["update with star", "update public.t * set a = 1;", ["destructive-statement"]],
  ["update with star and alias", "update public.t * as x set a = 1;", ["destructive-statement"]],
  ["body update with star", plpgsql("update private.t * set a = 1;"), ["function-body-statement"]],
  // Preserved approved behaviour
  ["storage.buckets insert still allowed", "insert into storage.buckets (id, name, public) values ('public-media', 'public-media', true);", []],
];

describe("security amendment (i) and corrections", () => {
  it.each(amendmentCases)("%s", (_label, body, expected) => {
    expect(checksIn(body).sort()).toEqual([...expected].sort());
  });

  it("keeps the approved O6 rows passing", () => {
    expect(setChecks([[M5, APPT], [M6, ART]])).toEqual([]);
  });

  it("fails two migrations that share a 14-digit version", () => {
    expect(setChecks([["20270101000000_a.sql", "select 1;"], ["20270101000000_b.sql", "select 1;"]])).toEqual([
      "duplicate-migration-version",
      "duplicate-migration-version",
    ]);
    expect(setChecks([["20270101000000_a.sql", "select 1;"], ["20270101000001_b.sql", "select 1;"]])).toEqual([]);
  });

  it("applies the public RLS and trigger rules across migrations", () => {
    expect(setChecks([
      [M4, "create table public.t (id uuid);\nalter table public.t enable row level security;"],
      [M5, `${APPT}\nalter table public.t disable row level security;\nalter table public.t disable trigger all;`],
    ])).toEqual(["rls-disabled", "trigger-disabled"]);
  });
});

describe("(i)(C) role-membership INHERIT and SET option forms", () => {
  it.each([
    ["grant with inherit true", "grant anon to analyst with inherit true;"],
    ["grant with inherit false", "grant authenticated to analyst with inherit false;"],
    ["grant with inherit option", "grant reporting to anon with inherit option;"],
    ["grant with set true", "grant authenticated to analyst with set true;"],
    ["grant with set false", "grant reporting to public with set false;"],
    ["grant with set option", "grant anon to analyst with set option;"],
    ["grant with inherit and granted by", "grant reporting to authenticated with inherit true granted by postgres;"],
    ["revoke inherit option for", "revoke inherit option for anon from analyst;"],
    ["revoke inherit option for, protected grantee", "revoke inherit option for reporting from authenticated;"],
    ["revoke set option for", "revoke set option for authenticated from analyst;"],
    ["revoke set option for, PUBLIC grantee, cascade", "revoke set option for reporting from public cascade;"],
  ])("fails %s involving a protected role", (_label, body) => {
    expect(checksIn(body)).toEqual(["role-membership-change"]);
  });

  it.each([
    ["grant with inherit true", "grant reporting to analyst with inherit true;"],
    ["grant with set false", "grant reporting to analyst with set false;"],
    ["grant with set option and granted by", "grant reporting to analyst with set option granted by postgres;"],
    ["revoke inherit option for", "revoke inherit option for reporting from analyst;"],
    ["revoke set option for with cascade", "revoke set option for reporting from analyst cascade;"],
  ])("passes %s between unprotected roles", (_label, body) => {
    expect(checksIn(body)).toEqual([]);
  });
});

describe("(i)(G) accepted limitations (documented behaviour, not security guarantees)", () => {
  it("a table named to can hide a missing to clause from the policy check (covered by review and Tier 2 policy-matrix tests)", () => {
    // Accepted limitation: the word "to" in the table name satisfies the to-clause check.
    expect(checksIn('create policy p on "to" using (true);')).toEqual([]);
    // Control: the same policy on an ordinary table name is rejected.
    expect(checksIn("create policy p on public.t using (true);")).toEqual(["policy-without-to"]);
  });

  it("a database URL split by a line-ending backslash in a multi-line string is not detected (covered by review and the Tier 1 scan)", () => {
    // Accepted limitation: TOML joins the two lines into one URL, but no single line contains the URL text.
    const toml = `note = """${SCHEME}:\\\n//example.test/db"""\n`;
    expect(checkConfigToml(toml)).toEqual([]);
    // Control: the undisguised form is detected.
    expect(checksOf(checkConfigToml(`note = """${SCHEME}://example.test/db"""\n`))).toEqual(["config-database-url"]);
  });

  it("a database URL written with \\u escapes is not detected (covered by review and the Tier 1 scan)", () => {
    // Accepted limitation: the escapes decode to URL text only when TOML is parsed.
    expect(checkConfigToml(`url = "${SCHEME}\\u003A//example.test/db"\n`)).toEqual([]);
    expect(checkConfigToml(`url = "\\u0070${SCHEME.slice(1)}://example.test/db"\n`)).toEqual([]);
    // Control: the undisguised form is detected.
    expect(checksOf(checkConfigToml(`url = "${SCHEME}://example.test/db"\n`))).toEqual(["config-database-url"]);
  });
});

describe("correction (1): secret-like keys inside TOML inline tables", () => {
  it.each([
    ['auth = { jwt_secret = "abc" }', 1],
    ['p = [{ secret = "x" }]', 1],
    ['a = { b = { password = "x" } }', 1],
    ['a = { my secret = "x" }', 1],
    ['providers = [\n  { name = "a" },\n  { name = "b", secret = "abc" }, # note\n]', 3],
    ['auth = {\n  token = "abc"\n}', 2],
  ])("fails %j", (toml, line) => {
    const violations = checkConfigToml(toml);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.line).toBe(line);
    expect(["config-secret-value", "config-unparsed-secret-line"]).toContain(violations[0]?.check);
  });

  it.each([
    'a = { secret = "env(A_SECRET)" }',
    "a = { token_ttl = 10, refresh_token_rotation = true }",
    'a = { note = "secret = x" }',
    'a = ["secret = x", "password"]',
    'providers = [\n  { name = "a", secret = "env(PROVIDER_SECRET)" },\n  { name = "b", key_rotation = false },\n]',
    'a = { password_hint = "" } # secret = "x"',
  ])("passes %j", (toml) => {
    expect(checkConfigToml(toml)).toEqual([]);
  });

  it("keeps the concatenated-word limitation inside inline tables", () => {
    expect(checkConfigToml('a = { apikey = "abc" }')).toEqual([]);
  });

  it("never prints inline values", () => {
    const text = checkConfigToml(`a = { secret = "${SENTINEL}" }\nb = [\n  { token = "${SENTINEL}" },\n]`).map(formatViolation).join("\n");
    expect(text).toContain("supabase/config.toml:1");
    expect(text).toContain("supabase/config.toml:3");
    expect(text).not.toContain(SENTINEL);
  });
});

// ---------------------------------------------------------------------------
// Follow-up amendment (H, J, K, L, M) and additional regression coverage
// ---------------------------------------------------------------------------

const MARK = "-- nailup:approved-restricted: review-1\n";
const MERGE_TAIL = "merge into public.t using private.s on true when matched then do nothing;";

const followUpCases: Case[] = [
  // H. Nested auth.uid() null checks
  ["H: doubly parenthesised wrapped uid is null", "create policy p on public.t for select to anon using (((select auth.uid())) is null);", ["policy-uid-is-null"]],
  ["H: null is not distinct from a parenthesised wrapped uid", "create policy p on public.t for select to anon using (null is not distinct from ((select auth.uid())));", ["policy-uid-is-null"]],
  ["H: parenthesised unwrapped uid isnull", "create policy p on public.t for select to anon using (((auth.uid())) isnull);", ["policy-uid-is-null", "policy-unwrapped-call"]],
  ["H: deeply parenthesised is not distinct from null", "create policy p on public.t for select to anon using ((( ( (select auth.uid()) ) )) is not distinct from null);", ["policy-uid-is-null"]],
  ["H: alter policy with a nested null check", "alter policy p on public.t using (((select auth.uid())) is null);", ["policy-uid-is-null"]],
  ["H: nested is not null passes", "create policy p on public.t for select to authenticated using (((select auth.uid())) is not null);", []],
  ["H: nested comparison passes", "create policy p on public.t for select to authenticated using (((select auth.uid())) = user_id);", []],
  // J. Indirect MERGE
  ["J: explain merge", `explain ${MERGE_TAIL}`, ["merge-statement"]],
  ["J: explain analyze merge", `explain analyze ${MERGE_TAIL}`, ["merge-statement"]],
  ["J: explain (analyze) merge", `explain (analyze) ${MERGE_TAIL}`, ["merge-statement"]],
  ["J: prepare as merge", `prepare p as ${MERGE_TAIL}`, ["merge-statement"]],
  ["J: merge into across lines and in upper case", "EXPLAIN\n  MERGE\n  INTO public.t USING private.s ON true WHEN MATCHED THEN DO NOTHING;", ["merge-statement"]],
  ["J: merge into in a literal passes", "select 'merge into x';", []],
  ["J: E-string text passes", "select E'merge into x';", []],
  ["J: merge into in a comment passes", "-- merge into x", []],
  ["J: explain analyze select passes", "explain analyze select 1;", []],
  ["J: SELECT merge INTO temp passes", "select merge into temp.x from t;", []],
  ["J: SELECT quoted merge INTO temp passes", 'select "merge" into temp.x from t;', []],
  ["J: SELECT merge INTO public fails through SELECT INTO", "select merge into public.x from t;", ["select-into-public"]],
  // K. Start of a marked restricted statement
  ["K: block comment before a marked drop", `${MARK}/* note */ drop policy p on public.t;`, ["restricted-without-marker"]],
  ["K: block comment before a marked drop constraint", `${MARK}/* note */ alter table public.t drop constraint c;`, ["restricted-without-marker"]],
  ["K: indented marker is not exact", `  ${MARK.trimEnd()}\ndrop policy p on public.t;`, ["restricted-without-marker"]],
  ["K: marker with trailing spaces is not exact", `${MARK.trimEnd()}   \ndrop policy p on public.t;`, ["restricted-without-marker"]],
  ["K: marked drop passes", `${MARK}drop policy p on public.t;`, []],
  ["K: marked drop indented with spaces passes", `${MARK}    drop policy p on public.t;`, []],
  ["K: marked drop indented with tabs passes", `${MARK}\t\tdrop policy p on public.t;`, []],
  ["K: marked drop indented with spaces and tabs passes", `${MARK} \t drop policy p on public.t;`, []],
  // L. Role membership through role creation
  ["L: create role in role anon", "create role x in role anon;", ["create-role-membership"]],
  ["L: create role role authenticated", "create role x role authenticated;", ["create-role-membership"]],
  ["L: create role admin quoted ANON", 'create role x admin "ANON";', ["create-role-membership"]],
  ["L: create user in group public", "create user x in group public;", ["create-role-membership"]],
  ["L: create group user anon", "create group x user anon;", ["create-role-membership"]],
  ["L: protected role later in a member list", "create role x with nologin in role reporting, authenticated;", ["create-role-membership"]],
  ["L: unusual quoted member before anon", 'create role x in role "a-b", anon;', ["create-role-membership"]],
  ["L: unquoted Unicode member before anon", "create role x in role café, anon;", ["create-role-membership"]],
  ["L: unusual quoted created role with anon member", 'create role "-x" in role anon;', ["create-role-membership"]],
  ["L: Unicode quoted created role with authenticated member", 'create role "é" in role authenticated;', ["create-role-membership"]],
  ["L: quoted attribute-like member does not hide anon", 'create role x in role "login", anon;', ["create-role-membership"]],
  ["L: comma inside quoted member is not a list separator", 'create role x in role "analytics, anon";', []],
  ["L: protected member after quoted comma member", 'create role x in role "analytics, anon", authenticated;', ["create-role-membership"]],
  ["L: doubled quotes remain inside one quoted member", 'create role x in role "analytics"" anon";', []],
  ["L: unquoted LOGIN attribute after member list", "create role x in role reporting LOGIN;", []],
  ["L: incomplete CONNECTION does not hide anon", "create role x in role reporting CONNECTION anon;", ["create-role-membership"]],
  ["L: incomplete VALID does not hide authenticated", "create role x in role reporting VALID authenticated;", ["create-role-membership"]],
  ["L: incomplete ENCRYPTED does not hide PUBLIC", "create role x in role reporting ENCRYPTED public;", ["create-role-membership"]],
  ["L: incomplete UNENCRYPTED does not hide anon", "create role x in role reporting UNENCRYPTED anon;", ["create-role-membership"]],
  ["L: CONNECTION LIMIT prefix does not hide anon", "create role x in role reporting CONNECTION LIMIT 5 anon;", ["create-role-membership"]],
  ["L: VALID UNTIL prefix does not hide authenticated", "create role x in role reporting VALID UNTIL 'infinity' authenticated;", ["create-role-membership"]],
  ["L: ENCRYPTED PASSWORD prefix does not hide PUBLIC", "create role x in role reporting ENCRYPTED PASSWORD 'x' public;", ["create-role-membership"]],
  ["L: UNENCRYPTED PASSWORD prefix does not hide anon", "create role x in role reporting UNENCRYPTED PASSWORD 'x' anon;", ["create-role-membership"]],
  ["L: malformed connection limit punctuation fails closed", "create role x in role reporting CONNECTION LIMIT 5.0 anon;", ["create-role-membership"]],
  ["L: malformed connection limit range fails closed", "create role x in role reporting CONNECTION LIMIT 2147483648 anon;", ["create-role-membership"]],
  ["L: multiple attributes do not hide protected role", "create role x in role reporting LOGIN CONNECTION LIMIT 5 anon;", ["create-role-membership"]],
  ["L: complete CONNECTION LIMIT passes", "create role x in role reporting CONNECTION LIMIT 5;", []],
  ["L: membership list followed by one valid attribute passes", "create role x in role reporting LOGIN;", []],
  ["L: membership list followed by multiple valid attributes passes", "create role x in role reporting LOGIN CONNECTION LIMIT 5 VALID UNTIL 'infinity' ENCRYPTED PASSWORD 'x';", []],
  ["L: minimum CONNECTION LIMIT passes", "create role x in role reporting CONNECTION LIMIT -1;", []],
  ["L: zero CONNECTION LIMIT passes", "create role x in role reporting CONNECTION LIMIT 0;", []],
  ["L: maximum CONNECTION LIMIT passes", "create role x in role reporting CONNECTION LIMIT 2147483647;", []],
  ["L: complete VALID UNTIL passes", "create role x in role reporting VALID UNTIL 'infinity';", []],
  ["L: complete ENCRYPTED PASSWORD passes", "create role x in role reporting ENCRYPTED PASSWORD 'x';", []],
  ["L: complete UNENCRYPTED PASSWORD passes", "create role x in role reporting UNENCRYPTED PASSWORD 'x';", []],
  ["L: PASSWORD with doubled single-quote passes", "create role x in role reporting PASSWORD 'x'' y';", []],
  ["L: ENCRYPTED PASSWORD with doubled single-quote passes", "create role x in role reporting ENCRYPTED PASSWORD 'x'' y';", []],
  ["L: UNENCRYPTED PASSWORD with doubled single-quote passes", "create role x in role reporting UNENCRYPTED PASSWORD 'x'' y';", []],
  ["L: ordinary PASSWORD literal passes", "create role x in role reporting PASSWORD 'secret';", []],
  ["L: empty PASSWORD literal passes", "create role x in role reporting PASSWORD '';", []],
  ["L: doubled single-quote password does not hide anon", "create role x in role reporting PASSWORD 'x'' y' anon;", ["create-role-membership"]],
  ["L: two membership clauses followed by an attribute pass", "create role x in role reporting role analytics connection limit 5;", []],
  ["L: protected member in second membership clause fails", "create user x in role reporting role anon connection limit 5;", ["create-role-membership"]],
  ["L: protected member in second clause comma list fails", "create role x in role reporting role analytics, authenticated;", ["create-role-membership"]],
  ["L: create role passes", "create role x;", []],
  ["L: create role in role reporting passes", "create role x in role reporting;", []],
  ["L: create role role analyst passes", "create role x role analyst;", []],
  ["L: unrelated role attributes pass", "create role x with nologin connection limit 5;", []],
  ["L: CREATE USER MAPPING is not role creation", "create user mapping for x server s;", []],
  ["L: CREATE USER MAPPING IF NOT EXISTS is not role creation", "create user mapping if not exists for x server s;", []],
  ["L: SYSID with an integer passes", "create role x sysid 5;", []],
  ["L: SYSID after a membership list passes", "create role x in role reporting sysid 5;", []],
  ["L: SYSID does not hide anon", "create role x in role reporting sysid 5 anon;", ["create-role-membership"]],
  ["L: protected member before SYSID fails", "create role x in role anon sysid 5;", ["create-role-membership"]],
  ["L: SYSID without a value fails closed", "create role x sysid;", ["create-role-membership"]],
  ["L: SYSID with a non-integer value fails closed", "create role x sysid abc;", ["create-role-membership"]],
  ["L: SYSID with a negative value fails closed", "create role x sysid -1;", ["create-role-membership"]],
  ["L: SYSID out of range fails closed", "create role x sysid 2147483648;", ["create-role-membership"]],
  ["L: unrecognised role option fails closed", "create role x frobnicate;", ["create-role-membership"]],
  // (i)(C) ALTER GROUP ... ADD USER / DROP USER membership targets
  ["C: alter group add user anon", "alter group reporting add user anon;", ["alter-protected-role"]],
  ["C: alter group drop user authenticated", "alter group reporting drop user authenticated;", ["alter-protected-role"]],
  ["C: alter group add user list containing public", "alter group reporting add user analytics, public;", ["alter-protected-role"]],
  ["C: alter group add user quoted ANON", 'alter group reporting add user "ANON";', ["alter-protected-role"]],
  ["C: alter group add user malformed list fails closed", "alter group reporting add user analytics, ;", ["alter-protected-role"]],
  ["C: alter group add unrelated user passes", "alter group reporting add user analytics;", []],
  ["C: alter group drop unrelated users pass", "alter group reporting drop user analytics, support;", []],
  ["C: alter group quoted comma member is one unrelated name", 'alter group reporting add user "analytics, anon";', []],
  ["C: alter group rename is not a membership change", "alter group reporting rename to reporters;", []],
  // M. session_replication_role
  ["M: set =", "set session_replication_role = replica;", ["session-replication-role"]],
  ["M: set local to quoted value", "set local session_replication_role to 'replica';", ["session-replication-role"]],
  ["M: E-string value", "set session_replication_role = E'replica';", ["session-replication-role"]],
  ["M: dollar-quoted value", "set session_replication_role = $$replica$$;", ["session-replication-role"]],
  ["M: set session to", "set session session_replication_role to replica;", ["session-replication-role"]],
  ["M: quoted upper-case name", 'set "SESSION_REPLICATION_ROLE" = REPLICA;', ["session-replication-role"]],
  ["M: alter database set", "alter database postgres set session_replication_role = replica;", ["session-replication-role"]],
  ["M: alter role set", "alter role reporting set session_replication_role to 'replica';", ["session-replication-role"]],
  ["M: alter user set", "alter user reporting in database postgres set session_replication_role = replica;", ["session-replication-role"]],
  ["M: function set clause", "create function private.f() returns void language sql set session_replication_role = replica as $$ select 1 $$;", ["session-replication-role"]],
  ["M: procedure set clause", "create procedure private.p() language sql set session_replication_role to 'replica' as $$ select 1 $$;", ["session-replication-role"]],
  ["M: top-level set_config", "select set_config('session_replication_role', 'replica', false);", ["session-replication-role"]],
  ["M: qualified set_config with spacing", "select pg_catalog.set_config ( 'SESSION_REPLICATION_ROLE' , 'Replica' , true );", ["session-replication-role"]],
  ["M: set_config with casts", "select set_config('session_replication_role'::text, cast('replica' as text), false);", ["session-replication-role"]],
  ["M: set_config with typed literals", "select set_config(text 'session_replication_role', text 'replica', false);", ["session-replication-role"]],
  ["M: named set_config arguments", "select set_config(setting_name => 'session_replication_role', new_value => E'replica', is_local => false);", ["session-replication-role"]],
  ["M: named set_config arguments inside a function body", plpgsql("perform set_config(setting_name => $setting$session_replication_role$setting$, new_value => $setting$replica$setting$, is_local => true);"), ["session-replication-role"]],
  ["M: set inside a function body", plpgsql("set session_replication_role = replica;"), ["session-replication-role"]],
  ["M: set_config inside a function body", plpgsql("perform set_config('session_replication_role', 'replica', true);"), ["session-replication-role"]],
  ["M: set origin passes", "set session_replication_role = origin;", []],
  ["M: set local value passes", "set session_replication_role = local;", []],
  ["M: set default passes", "set session_replication_role to default;", []],
  ["M: reset passes", "reset session_replication_role;", []],
  ["M: unrelated setting passes", "set statement_timeout = '5s';", []],
  ["M: set_config of origin passes", "select set_config('session_replication_role', 'origin', false);", []],
  ["M: set_config of local passes", "select set_config('session_replication_role', 'local', false);", []],
  ["M: set_config of default passes", "select set_config('session_replication_role', 'default', false);", []],
  // M. Cross-context literal-form coverage
  ["M: function set clause E-string", "create function private.f() returns void language sql set session_replication_role = E'replica' as $$ select 1 $$;", ["session-replication-role"]],
  ["M: function set clause dollar-quoted", "create function private.f() returns void language sql set session_replication_role = $v$replica$v$ as $$ select 1 $$;", ["session-replication-role"]],
  ["M: procedure set clause E-string", "create procedure private.p() language sql set session_replication_role to E'replica' as $$ select 1 $$;", ["session-replication-role"]],
  ["M: procedure set clause dollar-quoted", "create procedure private.p() language sql set session_replication_role to $v$replica$v$ as $$ select 1 $$;", ["session-replication-role"]],
  ["M: function set clause origin passes", "create function private.f() returns void language sql set session_replication_role = E'origin' as $$ select 1 $$;", []],
  ["M: procedure set clause unrelated setting passes", "create procedure private.p() language sql set statement_timeout to $v$replica$v$ as $$ select 1 $$;", []],
  ["M: alter database set E-string", "alter database postgres set session_replication_role = E'replica';", ["session-replication-role"]],
  ["M: alter database set dollar-quoted", "alter database postgres set session_replication_role to $v$replica$v$;", ["session-replication-role"]],
  ["M: alter role set E-string", "alter role reporting set session_replication_role = E'replica';", ["session-replication-role"]],
  ["M: alter role set dollar-quoted", "alter role reporting set session_replication_role to $v$replica$v$;", ["session-replication-role"]],
  ["M: alter user set E-string", "alter user reporting set session_replication_role to E'replica';", ["session-replication-role"]],
  ["M: alter user set dollar-quoted", "alter user reporting set session_replication_role = $v$replica$v$;", ["session-replication-role"]],
  ["M: alter database set E-string origin passes", "alter database postgres set session_replication_role = E'origin';", []],
  ["M: alter role set dollar-quoted default passes", "alter role reporting set session_replication_role to $v$default$v$;", []],
  ["M: top-level set_config dollar-quoted value", "select set_config('session_replication_role', $v$replica$v$, false);", ["session-replication-role"]],
  ["M: top-level set_config E-string setting name", "select set_config(E'session_replication_role', 'replica', false);", ["session-replication-role"]],
  ["M: named set_config with casts", "select set_config(setting_name => 'session_replication_role'::text, new_value => cast('replica' as text), is_local => false);", ["session-replication-role"]],
  ["M: named set_config with typed literals", "select set_config(setting_name => text 'session_replication_role', new_value => text 'replica', is_local => false);", ["session-replication-role"]],
  ["M: top-level set_config dollar-quoted origin passes", "select set_config('session_replication_role', $v$origin$v$, false);", []],
  ["M: named set_config unrelated setting passes", "select set_config(setting_name => text 'statement_timeout', new_value => text 'replica', is_local => false);", []],
  ["M: set E-string inside a function body", plpgsql("set session_replication_role = E'replica';"), ["session-replication-role"]],
  ["M: set dollar-quoted inside a function body", plpgsql("set session_replication_role to $v$replica$v$;"), ["session-replication-role"]],
  ["M: set inside a procedure body", "create procedure private.p() language plpgsql as $$ begin set session_replication_role = replica; end $$;", ["session-replication-role"]],
  ["M: set E-string inside a procedure body", "create procedure private.p() language plpgsql as $$ begin set session_replication_role = E'replica'; end $$;", ["session-replication-role"]],
  ["M: set dollar-quoted inside a procedure body", "create procedure private.p() language plpgsql as $$ begin set session_replication_role to $v$replica$v$; end $$;", ["session-replication-role"]],
  ["M: set_config inside a procedure body", "create procedure private.p() language plpgsql as $$ begin perform set_config('session_replication_role', 'replica', true); end $$;", ["session-replication-role"]],
  ["M: set_config E-string inside a function body", plpgsql("perform set_config(E'session_replication_role', E'replica', true);"), ["session-replication-role"]],
  ["M: set_config dollar-quoted inside a function body", plpgsql("perform set_config('session_replication_role', $v$replica$v$, true);"), ["session-replication-role"]],
  ["M: set_config casts inside a function body", plpgsql("perform set_config('session_replication_role'::text, cast('replica' as text), true);"), ["session-replication-role"]],
  ["M: set_config typed literals inside a function body", plpgsql("perform set_config(text 'session_replication_role', text 'replica', true);"), ["session-replication-role"]],
  ["M: named set_config casts inside a function body", plpgsql("perform set_config(setting_name => 'session_replication_role'::text, new_value => cast('replica' as text), is_local => true);"), ["session-replication-role"]],
  ["M: named set_config typed literals inside a function body", plpgsql("perform set_config(setting_name => text 'session_replication_role', new_value => text 'replica', is_local => true);"), ["session-replication-role"]],
  ["M: set origin inside a function body passes", plpgsql("set session_replication_role = E'origin';"), []],
  ["M: set_config origin inside a procedure body passes", "create procedure private.p() language plpgsql as $$ begin perform set_config('session_replication_role', 'origin', true); end $$;", []],
  ["M: unrelated set_config inside a function body passes", plpgsql("perform set_config('statement_timeout', $v$replica$v$, true);"), []],
  ["M: unrelated setting with replica passes", "select set_config('statement_timeout', 'replica', false);", []],
  // Additional regression coverage
  ["E-string eight-digit \\U escape of user_metadata", "select E'user\\U0000005Fmetadata';", ["user-metadata"]],
  ["E-string eight-digit \\U escape control", "select E'user\\U00000041metadata';", []],
  ["with ... select into a public table", "with a as (select 1 as v) select v into public.x from a;", ["select-into-public"]],
  ["with ... select into temp passes", "with a as (select 1 as v) select v into temp x from a;", []],
  ["with ... select without into passes", "with a as (select 1 as v) select v from a;", []],
];

describe("follow-up amendment (H, J, K, L, M) and additional regression coverage", () => {
  it.each(followUpCases)("%s", (_label, body, expected) => {
    expect(checksIn(body).sort()).toEqual([...expected].sort());
  });

  it("J: dollar-quoted text does not produce a merge-statement diagnostic", () => {
    expect(checksIn("select $tag$merge into x$tag$;")).not.toContain("merge-statement");
  });

  it("dotted keys inside TOML inline tables are validated without printing the value", () => {
    const violations = checkConfigToml(`a = { auth.jwt_secret = "${SENTINEL}" }`);
    expect(checksOf(violations)).toEqual(["config-secret-value"]);
    expect(violations.map(formatViolation).join("\n")).not.toContain(SENTINEL);
    expect(checkConfigToml('a = { auth.jwt_secret = "env(JWT_SECRET)" }')).toEqual([]);
    expect(checkConfigToml('a = { auth.site_url = "x" }')).toEqual([]);
  });

  const crlf = (text: string): string => text.replace(/\n/g, "\r\n");

  it("CRLF migration files report correct lines and keep the marker rules", () => {
    const unwrapped = crlf(sql("select 1;\ncreate policy p on public.t for select to authenticated using (user_id = auth.uid());"));
    expect(checkMigrationText(NAME, unwrapped).violations.map((v) => [v.check, v.line])).toEqual([["policy-unwrapped-call", 4]]);
    const unused = crlf(sql(`${MARK}select 1;`));
    expect(checkMigrationText(NAME, unused).violations.map((v) => [v.check, v.line])).toEqual([["unused-approved-marker", 3]]);
    expect(checkMigrationText(NAME, crlf(sql(`${MARK}drop policy p on public.t;`))).violations).toEqual([]);
  });

  it("a leading UTF-8 BOM does not shift lines or break the header", () => {
    const body = sql("select 1;\ncreate policy p on public.t for select to authenticated using (user_id = auth.uid());");
    const plain = checkMigrationText(NAME, body).violations;
    const withBom = checkMigrationText(NAME, "\uFEFF" + body).violations;
    expect(plain.map((v) => [v.check, v.line])).toEqual([["policy-unwrapped-call", 4]]);
    expect(withBom).toEqual(plain);
    expect(checkMigrationText(NAME, "\uFEFF" + sql("select 1;")).violations).toEqual([]);
  });

  it("new diagnostics contain no SQL values", () => {
    const role = SENTINEL.replace(/-/g, "_");
    const body = [
      `create role ${role} in role anon;`,
      `prepare ${role} as merge into public.${role} using private.s on true when matched then do nothing;`,
      `select set_config('session_replication_role', 'replica', '${SENTINEL}' = '');`,
      `create policy p on public.t for select to anon using (((select auth.uid())) is null and '${SENTINEL}' = '');`,
    ].join("\n");
    const violations = checkMigrationText(NAME, sql(body)).violations;
    expect(checksOf(violations).sort()).toEqual(["create-role-membership", "merge-statement", "policy-uid-is-null", "session-replication-role"]);
    const text = violations.map(formatViolation).join("\n");
    expect(text).not.toContain(SENTINEL);
    expect(text).not.toContain(role);
    for (const v of violations) expect(Object.keys(v).sort()).toEqual(["check", "line", "path", "reason"]);
  });
});

// ---------------------------------------------------------------------------
// Diagnostics never expose SQL values
// ---------------------------------------------------------------------------

describe("diagnostics", () => {
  it("contain only check, path, line and a fixed reason", () => {
    const body = [
      `insert into public.services (name) values ('${SENTINEL}');`,
      `comment on table private.t is 'user_metadata ${SENTINEL}';`,
      `create function private.f() returns void language plpgsql as $$ begin execute '${SENTINEL}'; end $$;`,
      `grant select on public.${SENTINEL.replace(/-/g, "_")} to anon;`,
      `alter role anon with password '${SENTINEL}';`,
      `copy public.t from '${SENTINEL}';`,
      `select query_to_xml('${SENTINEL}', true, true, '');`,
      `select E'raw\\x5fuser\\x5fmeta\\x5fdata ${SENTINEL}';`,
    ].join("\n");
    const violations = checkMigrationText(NAME, sql(body)).violations;
    expect(violations.length).toBeGreaterThan(0);
    const text = violations.map(formatViolation).join("\n");
    expect(text).not.toContain(SENTINEL);
    expect(text).not.toContain(SENTINEL.replace(/-/g, "_"));
    for (const v of violations) expect(Object.keys(v).sort()).toEqual(["check", "line", "path", "reason"]);
  });
});

// ---------------------------------------------------------------------------
// File-system handling
// ---------------------------------------------------------------------------

type Node = { kind: EntryKind; text?: string; unreadable?: boolean; binary?: boolean; unlistable?: boolean };

function memoryFs(nodes: Record<string, Node>, lookupError: string[] = []): FsAccess {
  const kindAt = (path: string): EntryKind | undefined => {
    if (nodes[path]) return nodes[path]?.kind;
    return Object.keys(nodes).some((p) => p.startsWith(path + "/")) ? "directory" : undefined;
  };
  return {
    lstat: (path) => {
      if (lookupError.includes(path)) return { status: "error" };
      const kind = kindAt(path);
      return kind === undefined ? { status: "absent" } : { status: "present", kind };
    },
    readDir: (path) => {
      if (kindAt(path) !== "directory" || nodes[path]?.unlistable) return { ok: false };
      const names = new Map<string, EntryKind>();
      for (const p of Object.keys(nodes)) {
        if (!p.startsWith(path + "/")) continue;
        const rest = p.slice(path.length + 1);
        const name = rest.split("/")[0] as string;
        names.set(name, rest.includes("/") ? "directory" : (nodes[p]?.kind as EntryKind));
      }
      const entries: DirEntry[] = Array.from(names, ([name, kind]) => ({ name, kind }));
      return { ok: true, entries };
    },
    readText: (path) => {
      const node = nodes[path];
      if (!node || node.unreadable) return { ok: false, reason: "unreadable" };
      if (node.binary) return { ok: false, reason: "binary" };
      return { ok: true, text: node.text ?? "" };
    },
  };
}

const file = (text: string): Node => ({ kind: "file", text });

describe("runMigrationStaticCheck", () => {
  it("passes vacuously when supabase/ or supabase/migrations/ is missing", () => {
    expect(runMigrationStaticCheck({ fs: memoryFs({ "lib/a.ts": file("") }) })).toEqual([]);
    expect(runMigrationStaticCheck({ fs: memoryFs({ "supabase/README.md": file("") }) })).toEqual([]);
  });

  it("checks every .sql migration and ignores other entries", () => {
    const fs = memoryFs({
      [`supabase/migrations/${M5}`]: file(sql(APPT)),
      "supabase/migrations/.gitkeep": file(""),
      "supabase/migrations/notes.md": file("drop table x;"),
      [`supabase/migrations/${M4}`]: file(sql("insert into public.services values (1);")),
    });
    expect(checksOf(runMigrationStaticCheck({ fs }))).toEqual(["data-insert"]);
  });

  it.each<[string, Record<string, Node>, string[], string]>([
    ["a migrations path that is a symbolic link", { "supabase/migrations": { kind: "symlink" } }, [], "migrations-not-directory"],
    ["a migrations lookup error", { "supabase/x": file("") }, ["supabase/migrations"], "migrations-lookup-error"],
    ["an unlistable migrations directory", { "supabase/migrations": { kind: "directory", unlistable: true } }, [], "migrations-unlistable"],
    ["a migration that is a symbolic link", { [`supabase/migrations/${NAME}`]: { kind: "symlink" } }, [], "migration-not-regular"],
    ["an unreadable migration", { [`supabase/migrations/${NAME}`]: { kind: "file", unreadable: true } }, [], "migration-unreadable"],
    ["a binary migration", { [`supabase/migrations/${NAME}`]: { kind: "file", binary: true } }, [], "migration-unreadable"],
    ["an unreadable config.toml", { "supabase/config.toml": { kind: "file", unreadable: true } }, [], "config-unreadable"],
  ])("fails closed on %s", (_label, nodes, errors, check) => {
    expect(checksOf(runMigrationStaticCheck({ fs: memoryFs(nodes, errors) }))).toEqual([check]);
  });

  it("checks supabase/config.toml when present", () => {
    const fs = memoryFs({ "supabase/config.toml": file('project_id = "nail-up"\n[auth]\njwt_secret = "abc"\n') });
    expect(runMigrationStaticCheck({ fs })).toEqual([
      { check: "config-secret-value", path: "supabase/config.toml", line: 3, reason: "secret-like key has a value other than env(NAME), empty, boolean, number or date-time" },
    ]);
  });

  it("correction (6): checks supabase/ itself first and reads nothing beneath a non-directory", () => {
    const reads: string[] = [];
    const base = memoryFs({ supabase: { kind: "symlink" }, [`supabase/migrations/${NAME}`]: file(sql("drop table public.t;")) });
    const fs: FsAccess = {
      lstat: (p) => {
        reads.push(`lstat:${p}`);
        return base.lstat(p);
      },
      readDir: (p) => {
        reads.push(`readDir:${p}`);
        return base.readDir(p);
      },
      readText: (p) => {
        reads.push(`readText:${p}`);
        return base.readText(p);
      },
    };
    expect(checksOf(runMigrationStaticCheck({ fs }))).toEqual(["supabase-not-directory"]);
    expect(reads).toEqual(["lstat:supabase"]);
    expect(checksOf(runMigrationStaticCheck({ fs: memoryFs({ "x/y": file("") }, ["supabase"]) }))).toEqual(["supabase-lookup-error"]);
  });

  it("ignores non-SQL files and subfolders in the migrations directory (recorded limitation)", () => {
    const fs = memoryFs({
      "supabase/migrations/readme.txt": file("drop table x;"),
      "supabase/migrations/old/20270101000000_x.sql": file("drop table x;"),
    });
    expect(runMigrationStaticCheck({ fs })).toEqual([]);
  });

  it("passes over the real repository (no supabase/migrations yet)", () => {
    expect(runMigrationStaticCheck({ root: process.cwd() }).map(formatViolation)).toEqual([]);
  });
});
