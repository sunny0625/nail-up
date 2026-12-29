# Requirements Document

## Introduction

This is **Feature Spec 04, "nail-up-supabase-foundation"**. It establishes the secure, reusable backend foundation for Nail Up on Supabase: the PostgreSQL schema and migrations, Row Level Security (RLS), Storage buckets and policies, the Supabase client factories, administrator authorization, a typed server-side data-access layer, generated database types, and the security tests that prove the access rules work. It corresponds to roadmap item 5, "Supabase foundation".

The foundation builds on the committed repository: Next.js 16.4.6 (App Router, with `proxy.ts` as the renamed Middleware), React 19.3.0, TypeScript 5.9.3 in strict mode, Tailwind CSS 4.3.5, Zod 4.6.7, Vitest 4.1.12 and fast-check 4.11.0. Spec 03 (`nail-up-public-pages`) already defines the public-page Data_Access_Layer in `lib/content/*.ts` with fixed function signatures, backed today by in-code demonstration content. This spec adds the layers beneath that Data_Access_Layer and does not replace it, and it does not change any public page.

**What the foundation implements:** migrations, RLS, Storage policies, client factories, session plumbing, administrator authorization, repository modules, typed results, generated types, upload-validation primitives and tests. **What later specs consume:** the admin dashboard and CMS (roadmap 7), wiring the public pages to Supabase data (roadmap 6), artwork upload and moderation screens (roadmap 8), the booking flow (roadmap 9), and the contact form and notifications (roadmap 10). Creating a table here never authorizes collecting data from the public. Collection starts only when the consuming spec is approved and its privacy copy is updated.

**Development workflow (decided by the user, OD-21).** The Supabase Dashboard and the user's personal Supabase account are used only on the user's Mac. Application development and Kiro IDE run on Windows. There is no Docker, no local Supabase stack, no `supabase login`, no `supabase link`, and no Supabase secret key on Windows. The only database this spec may ever target is the existing development project **nail-up-dev** (Canada Central, ca-central-1), through a Database_URL, and only one individually approved operation at a time, which Kiro executes from Windows after the user's explicit, operation-specific approval in the conversation. Dashboard verification of remote changes happens on the user's Mac. No production database operation is authorized. Destructive remote resets are never permitted.

**Unresolved decisions.** Several security and business decisions are not established by the repository or the user. They are recorded as Open_Decisions (OD-01 to OD-26) in `design.md`, each with why it matters and the decision needed. Requirements that depend on an Open_Decision are marked "(OD-nn)" and state the recommended default. Implementation of a dependent task is blocked until the user approves the decision. No unknown business fact (address, opening hours, prices, durations, artist details, reviews, retention periods) is invented.

### Out of Scope (future feature specs)

- A complete CMS or admin dashboard, including the `/admin/login` page and every admin screen.
- The complete appointment-booking flow, slot calculation, buffers and pending-hold expiry.
- The customer-facing artwork submission UI and the moderation UI.
- Testimonial-management and lookbook-management UIs.
- Email or notification delivery (Resend), payment processing and rate-limit infrastructure.
- Any operation against a production database or project, and any production data migration.
- Any remote operation against nail-up-dev that the user has not individually approved. Authorized operations against nail-up-dev are limited to the ones Requirement 23 defines.
- A public write path of any kind (guest appointment request, artwork upload, contact submission) and any privileged server client that uses a Supabase secret key. These need a separately reviewed security design and approval gate in a Consumer_Spec.
- Docker, a local Supabase stack, `supabase login` and `supabase link`.
- Replacing the in-code Content_Sources behind `lib/content/*.ts` with Supabase reads.

## Glossary

- **Supabase_Foundation**: The scope of this feature: migrations, RLS policies, Storage buckets and policies, client factories, session plumbing, administrator authorization, repositories, generated types and security tests.
- **Database**: The Supabase PostgreSQL database defined by the Migrations, including the `public` schema and the unexposed `private` schema.
- **Migration**: A versioned, timestamp-named SQL file in `supabase/migrations/`. It is the only way the Database schema changes.
- **Dev_Database**: The PostgreSQL database and Supabase services of the single Supabase project **nail-up-dev** in Canada Central (ca-central-1). It is the only remote target this spec may ever use. It must hold no real customer data. No production project exists in this spec, and none is authorized.
- **Approved_Project_Allowlist**: The strict set of values that identifies Dev_Database: the nail-up-dev project reference and its exact API and database host names. It is held in a committed test fixture that contains no secret. A target outside the set is refused.
- **Database_URL**: The direct PostgreSQL connection string of Dev_Database. It contains the database password. It is a secret held on the Windows development machine only in a user-managed credential file outside the repository and the workspace (OD-26), as a single line containing only the `NAILUP_DEV_DATABASE_URL` value, and loaded into one process for one approved operation. It is never in the repository, in any `.env*` file or in a `NEXT_PUBLIC_` variable, and Kiro never sees its value.
- **Remote_Operation**: Any command or test that sends a network request to Dev_Database, including `db push`, `migration list`, `gen types`, a database test and a Data API test. A file that the user downloads by hand from the Dashboard on the Mac is not a Remote_Operation under this definition. Its use needs the OD-26 decision and a recorded provenance, and it is never described as equivalent to a CLI operation.
- **Operation_Approval**: The user's explicit, written approval of one named Remote_Operation, given in the conversation before that operation runs. An approval covers that operation once and no other.
- **Test_Run**: One execution of the database or Data API tests against Dev_Database. Until a Tier 2b configuration and its checks are specified, approved and implemented by a later amendment, the only approved Test_Run in the current harness scope is Tier 2a. A Tier 2b execution is deferred, is not an approved Test_Run under this specification amendment, and SHALL NOT be reported as a completed Security_Test_Suite run.
- **Test_Run_Id**: A unique identifier generated for each Test_Run and attached to every row, object and user the run creates.
- **Restricted_Statement**: A Migration statement that can destroy or rewrite data or remove protection: `drop table`, `drop column`, `drop schema`, `truncate`, `delete from`, `update` on existing rows, `alter column ... type`, `drop policy`, `drop constraint`, `drop trigger`, `drop function`.
- **Approved_Marker**: A comment `-- nailup:approved-restricted: <reference>` on the line before a Restricted_Statement, valid only for `drop policy`, `drop constraint`, `drop trigger` and `drop function`, and only after the user has approved that statement individually.
- **Proposed_Rule**: A limit, status name or transition that the design proposes and the user has not confirmed as a business decision.
- **Content_Tables**: The tables `services`, `lookbook_items` and `testimonials`, which hold content that can be shown publicly once published.
- **Submission_Tables**: The tables `appointments`, `artwork_submissions` and `contact_messages`, which hold private customer data.
- **Scheduling_Tables**: The tables `availability` and `blocked_dates`.
- **Settings_Table**: The `settings` table, a key-value store with a per-row public flag.
- **Admin_Registry**: The `admin_users` table. A signed-in user is an Administrator if and only if the user's identifier is present in it.
- **Business_Tables**: Every table in the `public` schema, which is the Content_Tables, Submission_Tables, Scheduling_Tables, the Settings_Table and the Admin_Registry.
- **Anonymous_User**: A request carrying the Publishable_Key and no signed-in user. It maps to the Postgres role `anon`.
- **Authenticated_User**: A signed-in Supabase Auth user who is not in the Admin_Registry. It maps to the Postgres role `authenticated`. The foundation creates no customer accounts.
- **Administrator**: A signed-in Supabase Auth user present in the Admin_Registry.
- **RLS_Policy**: A Postgres Row Level Security policy on a Business_Table or on `storage.objects`.
- **Grant**: A Postgres privilege on a table, function or schema for a role. Grants and RLS_Policies are both required for access.
- **Published_Content**: A Content_Tables row whose `published` column is true. A published row must also satisfy that table's publication constraints.
- **Private_Data**: Any column or row not intended for the public: all Submission_Tables rows, Scheduling_Tables rows, the Admin_Registry, non-public settings, `admin_notes`, and every object in the Artwork_Bucket.
- **Pending_Artwork**: An `artwork_submissions` row and its stored image while the row `status` is `pending`.
- **Artwork_Bucket**: The private Storage bucket `artwork-pending`, holding customer-submitted images and retained original images, including the originals of approved or published submissions.
- **Public_Media_Bucket**: The public Storage bucket `public-media`, holding images that an Administrator has explicitly uploaded or published for public display, including separate copies of explicitly published artwork. Approval of a submission alone does not place an image in it.
- **Storage_Layer**: Supabase Storage, including both buckets and the RLS_Policies on `storage.objects`.
- **Publishable_Key**: The low-privilege Supabase key that is safe to ship to the browser. Its environment variable name is `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, approved at gate G1 (OD-05).
- **Secret_Key**: The elevated Supabase key that bypasses RLS (`sb_secret_...`, or the legacy `service_role` key). The Supabase_Foundation neither reads nor uses it, and it is never placed on the Windows development machine (OD-23, rejected by the user).
- **Server_Client**: The per-request Supabase client created in server code with the Publishable_Key and the request cookies, so RLS applies as the signed-in user.
- **Browser_Client**: The Supabase client created in a Client Component with the Publishable_Key. It exists only if a later spec needs one.
- **Public_Client**: A Supabase client created in server code with only the Publishable_Key, no cookies and no session. It reads Published_Content as the `anon` role.
- **Admin_Client**: A privileged Supabase client that uses the Secret_Key and bypasses RLS. The Supabase_Foundation does not provide one. The term names the capability that a Consumer_Spec may propose only through a separately reviewed security design and approval gate.
- **Session_Proxy**: The Next.js `proxy.ts` that refreshes the Supabase Auth session cookies for the routes it matches.
- **Repository**: A server-only module in `lib/db/` that reads or writes one Business_Table or bucket and returns a Result.
- **Result**: A discriminated union of `{ ok: true; data }` and `{ ok: false; error }` returned by Repositories and services.
- **App_Error**: The typed error in a failed Result, with a stable `code` and a safe `message` that holds no internal detail.
- **Generated_Types**: The TypeScript types that a generator produces from the Database schema and that are committed to the repository without manual editing. The approved generation mechanism is still subject to OD-26. Output from different generators, such as the Supabase CLI and the Dashboard, is not assumed to be equivalent.
- **Public_Page_DAL**: The existing page-facing modules `lib/content/services.ts`, `lookbook.ts`, `testimonials.ts` and `artist-profile.ts`, whose signatures are fixed by Spec 03.
- **Upload_Validator**: The server-side module that decides whether an uploaded file is acceptable, using size, declared type and the file's real content.
- **Upload_Size_Limit**: 8 MB, defined here as 8,388,608 bytes (8 x 1024 x 1024). The unit was decided at G3 (Task 5, OD-14(a)).
- **Allowed_Image_Types**: JPEG, PNG and WebP.
- **Security_Test_Suite**: The Vitest tests that verify permitted and denied access against Dev_Database. Database-level tests run inside rolled-back transactions using `pg`, `SET LOCAL ROLE` and simulated JWT claims. Data API tests use only the Publishable_Key.
- **Tier 2b scope clarification (2026-12-28):** The Data API tests remain future Security_Test_Suite requirements, but are deferred and are not implemented or covered by the current Tier 2a harness.
- **Static_Migration_Check**: A Vitest test that scans the Migration files as text, without a database, for required security statements.
- **Tier_1_Scan**: The shared source-level scan module (planned under `tests/support/`) that runs without a database and without a network. It checks the boundary rules of Requirements 2.14 to 2.18, 2.22, 24.12, 24.14 and 24.18, and the other source scans that task 14.1 lists. Each check reads only the paths that its own criterion names, and no check reads an environment or credential-bearing file. It is run by `npm test`, by a scan-only script, by an npm pre-hook of the Supabase test script, and by the global setup of the Supabase Vitest configuration.
- **Scratch_Fixture**: A deliberately violating or deliberately clean input that a Tier 1 or harness test creates inside a temporary directory outside the repository tree (or, where a scan reads fixed repository paths, supplies as in-memory text to the scan function), uses once, and removes afterwards. It never touches a real environment file, a real `supabase/` path, `package.json` or any application file. Every task that tests the Tier_1_Scan or the harness guards uses this one term and this one mechanism.
- **Local_Safety_Test**: A one-time local acceptance procedure, recorded in task notes, that checks guard behaviour using only Scratch_Fixtures, an explicitly injected environment map and a fake client. It has no real Database_URL, no credential, no network request and no database connection. It is not part of `npm test`, the default Vitest suite, any script entry that starts the remote Supabase runner, or any remote setup or global setup, and it never starts the remote runner. It is not a Remote_Operation and not a Security_Test_Suite run.
- **Open_Decision**: A decision not established by the repository or the user, recorded as OD-nn in `design.md`.
- **Consumer_Spec**: A later feature spec that uses the foundation.

## Requirements

### Requirement 1: Scope boundary and compatibility with the existing site

**User Story:** As the project owner, I want the foundation to add backend capability without changing the public site or building future features, so that completed work stays stable and each later spec has a clear starting point.

#### Acceptance Criteria

1. THE Supabase_Foundation SHALL leave the signatures of `getServices`, `getLookbookItems`, `getTestimonials` and `getArtistProfile` in the Public_Page_DAL unchanged.
2. THE Supabase_Foundation SHALL leave every file under `app/(public)/` and every file under `components/` unchanged.
3. THE Supabase_Foundation SHALL keep the in-code Content_Sources under `lib/content/sources/` as the only data source of the Public_Page_DAL.
4. WHEN `npm run build` runs with no Supabase environment variables set, THE Supabase_Foundation SHALL allow the build to complete successfully.
5. THE Supabase_Foundation SHALL NOT read an environment variable, create a client or open a network connection at module import time.
6. THE Supabase_Foundation SHALL NOT implement an admin screen, a booking flow, a customer upload form, a contact submission handler, an email sender or a payment feature.
7. THE Supabase_Foundation SHALL add no second page-facing data-access layer beside the Public_Page_DAL.
8. THE Supabase_Foundation SHALL seed no demonstration content, no placeholder testimonial and no invented business fact into any Migration.
9. THE Supabase_Foundation SHALL document, for each Business_Table and bucket, which future Consumer_Spec uses it.
10. THE Supabase_Foundation SHALL provide no endpoint, Server Action or function that accepts a guest appointment request, an artwork upload or a contact submission.
11. THE Supabase_Foundation SHALL document that no public artwork upload endpoint and no other public write endpoint may ship without rate limiting and abuse protection (OD-22).
12. THE Supabase_Foundation SHALL document that statically generated public pages can show stale content after an Administrator publishes a change, and that revalidation belongs to the Consumer_Spec that connects the pages to Supabase.

### Requirement 2: Migration management

**User Story:** As a developer, I want every schema change to be a reviewed, repeatable Migration, so that environments stay consistent and nothing is changed by hand.

#### Acceptance Criteria

1. THE Supabase_Foundation SHALL define every Database schema change as a Migration file in `supabase/migrations/`.
2. THE Supabase_Foundation SHALL name each Migration with a Supabase CLI timestamp prefix and a descriptive snake_case suffix.
3. THE Supabase_Foundation SHALL include in each Migration a header comment stating its purpose and the Requirements it implements.
4. WHEN the user has given an Operation_Approval and has personally run `supabase db push` for the one reviewed Migration that is pending (Requirements 2.19 to 2.21), THE Dev_Database SHALL apply that Migration with no error and SHALL record its version in its migration history. This criterion SHALL NOT be read as authorizing more than one pending Migration to be applied together.
5. WHEN the migration history of Dev_Database is listed with a read-only operation after a push, THE listing SHALL show every local Migration version as applied and no version that has no local file.
6. THE Supabase_Foundation SHALL provide no Migration that contains a data-destroying Restricted_Statement (`drop table`, `drop column`, `drop schema`, `truncate`, `delete from`, `update` on existing rows or `alter column ... type`).
7. IF a Migration contains `create table` for a `public` table, THEN THE Static_Migration_Check SHALL require that the same Migration enables RLS on that table.
8. THE Supabase_Foundation SHALL keep `supabase/config.toml` free of any secret value.
9. THE Supabase_Foundation SHALL document the workflow for creating, testing and promoting a Migration, and for generating Generated_Types, in a committed document.
10. THE Supabase_Foundation SHALL apply a Migration to no database other than Dev_Database, and SHALL apply it to Dev_Database only through an individually approved Remote_Operation (Requirement 23).
11. IF a Migration needs a `drop policy`, `drop constraint`, `drop trigger` or `drop function` statement, THEN THE Static_Migration_Check SHALL accept it only when the statement carries an Approved_Marker, and the user SHALL have approved that statement separately from the approval of the push.
12. THE Supabase_Foundation SHALL provide no command, npm script or documented step that runs `supabase db reset` against a remote target or any equivalent remote reset.
13. THE Supabase_Foundation SHALL document a recovery procedure for a faulty applied Migration that relies on a new forward-fix Migration and Dashboard backups, and SHALL NOT promise automatic rollback.
14. THE Supabase_Foundation SHALL NOT contain a `supabase/seed.sql` file or a `supabase/roles.sql` file, and SHALL NOT use the `--include-seed` or `--include-roles` option of `supabase db push`, unless a future, separately approved specification changes this restriction.
15. THE Supabase_Foundation SHALL treat `supabase db push` as an operation that the CLI documents as listing migrations, custom roles, seed files and vault secrets, and SHALL require the dry-run output to show only the expected Migration and no role, seed or vault change before any apply is approved.
16. THE Tier_1_Scan SHALL fail if `supabase/seed.sql` exists, if `supabase/roles.sql` exists, or if `supabase/config.toml` exists and contains an active seed configuration, and SHALL treat a line or trailing text commented with `#` as not active. An active seed configuration is a `[db.seed]` section header, a dotted key beginning with `db.seed` (for example `db.seed.enabled`), or an inline table assigned to `seed` under a `[db]` section or to `db` at the top level. For the seed checks of this criterion and the flag check of criterion 17, the scan SHALL read only `supabase/seed.sql`, `supabase/roles.sql`, `supabase/config.toml`, the `scripts` entries of `package.json`, the executable command snippets of the repository documents and, for criterion 22 only, the names and entry types (never the contents) of the entries directly inside `supabase/`. The other checks of the Tier_1_Scan read only the paths that their own criteria name, and no check reads an environment or credential-bearing file.
17. THE Tier_1_Scan SHALL fail on `--include-seed` or `--include-roles` in a `package.json` script entry and in an executable command snippet, and SHALL NOT fail on explanatory prose that names them as prohibited.
18. THE Tier_1_Scan SHALL detect seed configuration with a line-oriented text check of the three forms in criterion 16, and SHALL NOT claim full TOML syntax coverage. IF a form of seed configuration cannot be reliably detected by that check (for example a multi-line inline table), THEN the limitation SHALL be recorded in the task notes, and a verified TOML parsing approach SHALL be identified and approved before the scan is reported as complete.
19. THE Supabase_Foundation SHALL follow this lifecycle for every Migration, one Migration at a time, in Migration-number order: create the Migration file, review it, obtain the user's separate Operation_Approval for each remote step, apply it, verify its migration history and complete its required tests, and only then create the next Migration file.
20. THE Supabase_Foundation SHALL NOT create the file of Migration N+1 until Migration N was applied to Dev_Database, matched in the migration history and passed its required verification. The presence of Migration N's file, or the completion of an earlier Migration-creation task, SHALL NOT suffice. Until then, no file for Migration N+1 or any later Migration SHALL exist in `supabase/migrations/`. THE Supabase_Foundation SHALL NOT apply Migrations in parallel, together, or in a different order.
21. IF a dry run shows anything other than the single expected Migration, THEN THE Supabase_Foundation SHALL stop the procedure, and SHALL provide no workaround that applies more than one Migration in one operation. The task dependency graph schedules tasks only, cannot express this lifecycle, and SHALL NOT be read as authorizing the creation, review or application of a Migration out of sequence. Every remote step of the lifecycle needs its own Operation_Approval (Requirement 23.2).
22. THE Tier_1_Scan SHALL NOT silently ignore a Supabase configuration file. The only supported configuration file is a regular, readable `supabase/config.toml`, checked as in criteria 16 and 18. THE Tier_1_Scan SHALL determine the existence and type of `supabase`, of its direct entries and of `config.toml` without following symbolic links, so that a symbolic link is seen as a symbolic link and never as its target. THE Tier_1_Scan SHALL conclude that `supabase` is absent only when that lookup reports that the path does not exist, and SHALL treat any other lookup outcome, including an error, as a failure. THE Tier_1_Scan SHALL fail, with a diagnostic that names the path and the reason and never prints file contents, in each of these cases: (a) `supabase` exists but is not a directory (a symbolic link counts as not a directory, whether or not it resolves, and a dangling symbolic link is not absent); (b) `supabase/` exists but its entries cannot be listed; (c) a direct entry of `supabase/` whose name begins with `config.` (compared without regard to letter case) exists and is not an entry named exactly `config.toml`, whatever its type, including `config.json`, `config.jsonc`, `config.toml.bak`, `Config.toml`, a symbolic link, a directory and any other non-regular entry with such a name (unsupported configuration file); (d) an entry named exactly `config.toml` exists together with any entry of case (c) (conflicting configuration files, because which file the CLI uses is not documented in the sources read); (e) the entry named `config.toml` is not a regular file (a directory, a symbolic link, whether or not it resolves, or any other entry type counts as not regular), or cannot be read as text. IF the type of an entry cannot be determined as a regular file or a directory, THEN the Tier_1_Scan SHALL fail. The absence of `supabase/`, or a `supabase/` directory with no `config.*` entry, SHALL pass, and this criterion SHALL NOT require `supabase/` or `config.toml` to exist. The Tier_1_Scan does not validate TOML syntax (criterion 18): a readable `config.toml` that is syntactically malformed is not rejected for that reason, and that limitation is the one recorded under criterion 18. Support for another format SHALL be added only after a verified parsing approach for it has been identified and approved by the user (the approach of criterion 18).

### Requirement 3: Shared schema conventions

**User Story:** As a developer, I want every table to follow the same conventions for keys, timestamps and validation, so that the schema is predictable and safe.

#### Acceptance Criteria

1. THE Database SHALL give every Business_Table a primary key, using a `uuid` default of `gen_random_uuid()` except for the Settings_Table and the Admin_Registry.
2. THE Database SHALL give every Business_Table except the Admin_Registry a `created_at timestamptz not null default now()` column.
3. THE Database SHALL give every Business_Table that supports updates an `updated_at timestamptz not null` column.
4. WHEN a row in a table with `updated_at` is updated, THE Database SHALL set `updated_at` to the current transaction time through a trigger.
5. THE Database SHALL store every instant as `timestamptz` and every calendar date as `date`.
6. THE Database SHALL define each status and category column as `text` with a named `check` constraint listing the allowed values.
7. THE Database SHALL define `not null` on every column whose absence the Zod schemas in `lib/validation/` treat as invalid.
8. THE Database SHALL define a `check` constraint rejecting blank or whitespace-only values on every required free-text column.
9. THE Database SHALL define a maximum length `check` constraint on every free-text column that accepts input from the public.
10. THE Database SHALL define an index on every foreign key column and on every column used by an RLS_Policy filter or a documented list query.
11. THE Database SHALL define every foreign key with an explicit `on delete` behaviour.
12. THE Database SHALL define every function in the `private` schema with `set search_path = ''` and fully qualified object names.
13. THE Database SHALL expose no function in the `public` schema that is callable by the roles `anon` or `authenticated` unless the design lists it.

### Requirement 4: Published content tables

**User Story:** As the studio owner, I want services, lookbook items and testimonials stored so that only approved items can appear publicly, so that nothing unfinished or unconfirmed is shown to visitors.

#### Acceptance Criteria

1. THE Database SHALL define the `services` table with the columns of the Spec 03 Service schema: a stable `slug`, `title`, `description`, `category`, optional `price_cents`, optional `duration_minutes`, `authenticity`, `published`, a display order, and image path, width, height and alternative-text columns.
2. THE Database SHALL define the `lookbook_items` table with the columns of the Spec 03 LookbookItem schema: `category`, optional `caption`, `authenticity`, `published`, a display order, an image path, width, height and alternative-text columns, and an `alt` description.
3. THE Database SHALL define the `testimonials` table with the columns of the Spec 03 Testimonial schema: `quote`, `attribution`, `authenticity`, `featured`, `published`, an optional client photograph path, and the Permission_Coverage fields `permission_record_id`, `covers_text` and `covers_photograph`.
4. THE Database SHALL restrict `services.category` to the five Spec 03 Service_Categories and `lookbook_items.category` to the nine Spec 03 Lookbook_Categories.
5. THE Database SHALL restrict `authenticity` on the Content_Tables to the values defined by the Spec 03 schemas: `demonstration` or `confirmed` for services and lookbook items, and `demonstration` or `genuine` for testimonials.
6. THE Database SHALL default `published` to false on every Content_Tables row.
7. THE Database SHALL reject a row with `published = true` that lacks a non-blank image path, image dimensions and non-blank alternative text, in `services` and `lookbook_items`.
8. THE Database SHALL reject a `testimonials` row with `authenticity = 'genuine'`, whatever its `published` value, unless `permission_record_id` is non-blank and `covers_text` is true (OD-07b and OD-07c, decided at G2 (Task 4)).
9. THE Database SHALL reject a `testimonials` row with a client photograph path and `authenticity = 'genuine'`, whatever its `published` value, unless `covers_photograph` is true (OD-07b and OD-07c, decided at G2 (Task 4)).
10. THE Database SHALL reject a `testimonials` row with `authenticity = 'demonstration'` whose `attribution` is not exactly `Demonstration Client`.
11. THE Database SHALL reject a `testimonials` row with `authenticity = 'demonstration'` that has a client photograph path.
12. THE Database SHALL define `services.slug` as unique.
13. THE Database SHALL reject a negative `price_cents` and a `duration_minutes` that is not a positive integer.
14. THE Database SHALL store no price, duration or testimonial value that the business has not entered; those columns SHALL accept null where Spec 03 treats the value as absent.
15. WHEN an Administrator sets `published` to true on a Content_Tables row, THE Database SHALL record the time in a `published_at` column.
16. THE Database SHALL reject deleting a `services` row that an `appointments` row references.
17. THE Supabase_Foundation SHALL record in `design.md` that publication uses a common `published` boolean and no multi-state status (OD-06, decided at G2 (Task 4)), and that a testimonial has no separate `review_status` or approval step (OD-07a, decided at G2 (Task 4)).
18. THE Database SHALL restrict `testimonials.permission_record_id` to an opaque code of 1 to 64 characters from letters, digits, dots, underscores and hyphens, so that it can hold no name, email address or other personal detail (OD-07d, decided at G2 (Task 4): the format is retained).
19. THE Database SHALL require the width and height of every image in `services`, `lookbook_items` and the testimonial client photograph to be positive integers within the database integer range, and SHALL require both to be null together or both present where image metadata is optional (OD-07e, decided at G2 (Task 4)).

### Requirement 5: Appointments

**User Story:** As the studio owner, I want appointment requests stored with a controlled status lifecycle, so that no booking is ever confirmed without my approval.

#### Acceptance Criteria

1. THE Database SHALL define the `appointments` table with `service_id`, client name, client email, optional client phone, optional client notes, `starts_at`, `ends_at`, `status`, `admin_notes`, `created_at` and `updated_at` columns (OD-08 and OD-11, both decided at G2 (Task 4)).
2. THE Database SHALL restrict `appointments.status` to `pending`, `confirmed`, `completed`, `cancelled` and `no_show`.
3. THE Database SHALL default `appointments.status` to `pending`.
4. THE Database SHALL reject an `appointments` row where `ends_at` is not later than `starts_at`.
5. THE Database SHALL define `appointments.service_id` as a foreign key to `services` with `on delete restrict`.
6. WHEN an `appointments` row is updated, THE Database SHALL permit only these status transitions, decided at G2 (Task 4, OD-09): `pending` to `confirmed`, `pending` to `cancelled`, `confirmed` to `completed`, `confirmed` to `cancelled`, and `confirmed` to `no_show`.
7. IF an update changes `appointments.status` to a value outside the permitted transitions, THEN THE Database SHALL reject the update with an error.
8. THE Database SHALL treat `completed`, `cancelled` and `no_show` as terminal statuses whose `status` no update can change. An update that leaves `status` unchanged is not a status transition, SHALL NOT be rejected because the pair is absent from the permitted transitions, and SHALL remain permitted for the other updatable columns, including `admin_notes`, on a terminal row (OD-09).
9. THE Database SHALL reject any write that sets `appointments.status` to `confirmed` unless the writing user is an Administrator, whatever role or credential the write uses.
10. THE Database SHALL record `confirmed_at` when `status` becomes `confirmed`.
11. THE Database SHALL define an index on `appointments (starts_at)` and on `appointments (status, starts_at)`.
12. THE Supabase_Foundation SHALL NOT include an appointment overlap constraint, because OD-10 was decided at G2 (Task 4) as deferred to the future booking feature. This foundation therefore does not prevent overlapping `appointments` rows, and nothing in it implements conflict prevention. BEFORE any appointment-creation or booking feature ships, THE booking feature SHALL provide database-enforced, concurrency-safe conflict prevention. An application-level pre-check MAY supplement that database enforcement but SHALL NOT replace it. The booking design SHALL first establish artist or resource capacity, slot-holding statuses, pending-hold expiry, interval semantics and any applicable buffers, before the database constraint is chosen.
13. THE Database SHALL NOT enforce slot length, buffer time, pending-hold duration or opening hours, because those business values are unconfirmed.
14. THE Database SHALL store no `customers` table and no customer account link, because the foundation creates no customer accounts (OD-08).
15. THE Database SHALL NOT reject a change of `appointments.status` to `completed` or `no_show` solely because `starts_at` is in the future (OD-09).
16. THE Database SHALL grant no `delete` privilege and define no delete policy on `appointments` for any role, including Administrators, and THE Supabase_Foundation SHALL define no appointment retention period, no automatic cleanup, scheduled deletion or database job, no soft-delete column, anonymisation or deletion-history mechanism, and no application-level appointment deletion function (OD-17A, decided at G2 (Task 4)).
17. WHEN a feature that creates, books or administers appointments is proposed to ship, THE Consumer_Spec of that feature SHALL be separately reviewed and explicitly approved before the feature ships, and SHALL define the retention policy and any retention periods, who may delete appointment records and under what conditions, the deletion mechanism and expected behaviour, any required operational-history or audit treatment, the corresponding privacy-copy changes, and the security and authorization controls (OD-17A). This criterion does not authorize a guest booking path or any other deferred capability.

### Requirement 6: Availability and blocked dates

**User Story:** As the studio owner, I want weekly availability and blocked dates stored privately, so that the booking spec can use them without the foundation inventing opening hours.

#### Acceptance Criteria

1. THE Database SHALL define the `availability` table with `day_of_week`, `start_time`, `end_time`, `is_active`, `created_at` and `updated_at`, where times are local times in `America/Toronto` (OD-12, decided at G2 (Task 4)).
2. THE Database SHALL reject an `availability` row where `day_of_week` is outside 0 to 6 or `end_time` is not later than `start_time`.
3. THE Database SHALL define a unique constraint over `day_of_week`, `start_time` and `end_time` in `availability`.
4. THE Database SHALL define the `blocked_dates` table with `starts_on`, `ends_on`, optional `reason`, `created_at` and `updated_at`, where `ends_on` is an inclusive date.
5. THE Database SHALL reject a `blocked_dates` row where `ends_on` is earlier than `starts_on`.
6. THE Database SHALL insert no `availability` row and no `blocked_dates` row in any Migration.
7. THE Database SHALL grant the role `anon` no access to the Scheduling_Tables, and SHALL grant the role `authenticated` only the privileges the administrator RLS_Policies need, so that RLS_Policies alone decide which `authenticated` user gets any row (OD-12, decided at G2 (Task 4)).
8. THE Supabase_Foundation SHALL record in `design.md` how availability and blocked dates relate to appointments, including that the Database does not enforce that an appointment lies inside availability.

### Requirement 7: Artwork submissions

**User Story:** As the studio owner, I want client-submitted artwork to be stored privately and reviewed by me before anything is shown, so that no submission is ever published automatically.

#### Acceptance Criteria

1. THE Database SHALL define the `artwork_submissions` table with `client_name`, `image_path`, `image_mime_type`, `image_size_bytes`, `status`, `reviewed_by`, `reviewed_at`, `created_at` and `updated_at` columns (OD-13, decided at G2 (Task 4)).
2. THE Database SHALL restrict `artwork_submissions.status` to exactly `pending` (the submission awaits Administrator review), `approved` (the Administrator has approved the submission for potential use) and `rejected` (the Administrator has rejected the submission), as decided at G2 (Task 4, OD-13). Approval SHALL NOT by itself publish the artwork or make it publicly visible.
3. THE Database SHALL default `artwork_submissions.status` to `pending`.
4. THE Database SHALL restrict `image_mime_type` to `image/jpeg`, `image/png` and `image/webp`.
5. THE Database SHALL reject an `image_size_bytes` that is not positive or exceeds the Upload_Size_Limit.
6. THE Database SHALL define `artwork_submissions.image_path` as unique and `not null`.
7. THE Database SHALL define `reviewed_by` as a foreign key to `auth.users` with `on delete set null`.
8. WHEN an `artwork_submissions` row is updated, THE Database SHALL permit only these four status transitions, decided at G2 (Task 4, OD-13), and only for an Administrator: `pending` to `approved`, `pending` to `rejected`, `approved` to `pending` and `rejected` to `pending`. THE Database SHALL reject a direct transition between `approved` and `rejected` and every other transition that is not listed. An update that leaves the status unchanged SHALL be accepted as a no-op and is not a status transition.
9. IF an update changes `artwork_submissions.status` outside the permitted transitions of criterion 8 (including a direct change between `approved` and `rejected`), THEN THE Database SHALL reject the update with an error. An update that leaves the status unchanged SHALL NOT be rejected under this criterion, because it is accepted as a no-op.
10. THE Database SHALL NOT change any `artwork_submissions` row or Storage object to a public state when its status becomes `approved`.
11. THE Database SHALL store no client contact detail, free-text message or original file name in `artwork_submissions`.
12. THE Supabase_Foundation SHALL record in `design.md` how a reviewed image reaches the Public_Media_Bucket, namely only through an explicit Administrator publication that writes a separate copy (OD-13, OD-19(d)), and that valid, verified consent evidence is required before any future publication of client-submitted artwork under a future database-backed consent model (OD-19(e)). The current foundation does not store or enforce artwork consent evidence.
13. WHEN the `status` of an `artwork_submissions` row changes, THE Database SHALL set `reviewed_by` to the signed-in Administrator and `reviewed_at` to the current time, and SHALL ignore any client-supplied value for those columns. THE Database SHALL set `reviewed_by` and `reviewed_at` only on an actual permitted status transition. An update that leaves the status unchanged SHALL leave both columns unchanged, whatever value a client supplies for them. These two columns record only the latest review action: reopening a submission to `pending` and reviewing it again overwrites the previous reviewer and timestamp, and no review-history table, event log or other audit mechanism is part of this foundation.
14. THE Database SHALL allow an Administrator to update only the `status`, `reviewed_by` and `reviewed_at` columns of `artwork_submissions`.
15. THE Supabase_Foundation SHALL treat the `artwork_submissions` status as a review state only, and SHALL NOT use it to determine public visibility. Approval SHALL NOT publish the artwork or create a `lookbook_items` row, and rejecting a submission or reopening it to `pending` SHALL NOT automatically unpublish or delete an existing public `lookbook_items` row or `public-media` object. Publication, unpublishing and removal of a public Storage object remain separate Administrator actions, and there is no foreign key from `lookbook_items` to `artwork_submissions`.
16. THE Database SHALL grant no `delete` privilege and define no delete policy on `artwork_submissions` for any role, including Administrators, and THE Supabase_Foundation SHALL define no retention period for submission rows, no automatic cleanup, scheduled deletion or database job, no soft-delete column, anonymisation or deletion-history mechanism, and no application-level submission deletion function (OD-17B, decided at G2 (Task 4)). The Administrator `select` and the column-restricted `update` of criterion 14 are unchanged.
17. WHEN a feature that accepts artwork submissions or uploads is proposed to ship, THE Consumer_Spec of that feature SHALL be separately reviewed and explicitly approved before the feature ships, and SHALL define the retention policy and any retention periods, who may delete submission records and under what conditions, the relationship between submission-row deletion and storage-object deletion, the deletion sequence, consistency guarantees and failure handling, any required review-history or audit treatment, the corresponding privacy-copy changes, and the security and authorization controls (OD-17B). This criterion does not authorize an upload or submission feature.

### Requirement 8: Contact messages

**User Story:** As the studio owner, I want a defined private place for contact messages, so that a later contact feature can store them safely once I approve collecting them.

#### Acceptance Criteria

1. THE Database SHALL define the `contact_messages` table with `name`, `email`, `message`, `status`, `created_at` and `updated_at` columns. The table is retained as foundation infrastructure only, and its existence does not authorize or implement collection or submission of contact messages (OD-16, decided at G2: Option A, permit-only).
2. THE Database SHALL restrict `contact_messages.status` to exactly the values `new`, `read` and `archived`, which the user confirmed at gate G2 (OD-16).
3. THE Database SHALL default `contact_messages.status` to `new`.
4. THE Database SHALL apply the same length bounds as the Spec 03 ContactFormSchema: name 1 to 100, message 10 to 2,000 characters after trimming, and a syntactically plausible email of at most 254 characters.
5. THE Database SHALL grant the role `anon` no privilege on `contact_messages`, and SHALL grant the role `authenticated` only the `select` and column-restricted `update` privileges that the administrator RLS_Policy needs, so that no non-Administrator can read or change a contact message.
6. THE Supabase_Foundation SHALL write no contact message from any code path in this spec.
7. THE Supabase_Foundation SHALL leave the Contact_Form on `/contact` and the Privacy page unchanged, so that the statement that nothing is stored stays true until a Consumer_Spec changes it.
8. THE Supabase_Foundation SHALL record in `design.md` that no retention period, no `delete` privilege or delete policy (including for Administrators), no automatic cleanup, no soft-delete column, anonymisation or deletion-history mechanism and no application-level deletion function exist for contact messages (OD-17, decided at G2 (Task 4): R1).
9. WHEN a feature that collects contact messages is proposed to ship, THE Consumer_Spec of that feature SHALL be separately reviewed and explicitly approved before the feature ships, and SHALL define the retention policy, who can delete messages and under what conditions, the deletion mechanism and behaviour, any necessary privacy-copy changes, and the relevant security and authorization controls (OD-17, R1). This criterion does not authorize contact-message collection or submission.

### Requirement 9: Settings

**User Story:** As the studio owner, I want business settings stored with an explicit public or private flag, so that private values never reach the public site.

#### Acceptance Criteria

1. THE Database SHALL define the Settings_Table with `key`, `value jsonb`, `is_public`, `description`, `updated_at` and `updated_by`.
2. THE Database SHALL define `settings.key` as the primary key and restrict it to lower-case letters, digits, dots and underscores, starting with a letter.
3. THE Database SHALL default `settings.is_public` to false (OD-15: all settings are private by default).
4. THE Database SHALL insert no `settings` row in any Migration.
5. THE Supabase_Foundation SHALL define a Zod registry of known setting keys, their value schemas and their intended visibility in `lib/validation/`. The registry SHALL start empty and contain no placeholder or speculative entry. A future Consumer_Spec SHALL register each key it needs, with its value schema and intended visibility, and an Administrator controls the database `is_public` value. The settings repository SHALL reject an unknown key and a visibility mismatch (OD-15).
6. THE Supabase_Foundation SHALL document that no secret value is stored in the Settings_Table.
7. THE Supabase_Foundation SHALL record in `design.md` that no setting is public in this foundation, and that each future public key must be registered by a Consumer_Spec (OD-15, decided at G2: Option A).

### Requirement 10: Administrator identity and authorization

**User Story:** As the studio owner, I want a controlled way to define who is an administrator, so that only people I choose can change business data and no public signup exists.

#### Acceptance Criteria

1. THE Database SHALL define the Admin_Registry with `user_id` as a primary key referencing `auth.users` with `on delete cascade`, plus `created_at` and an optional `created_by` (OD-01).
2. THE Database SHALL define `private.is_admin()` as a `security definer` function that returns true if and only if the calling user's `auth.uid()` is present in the Admin_Registry.
3. THE Database SHALL base no authorization decision on `user_metadata` or on any claim a signed-in user can edit.
4. THE Database SHALL grant `execute` on `private.is_admin()` to the role `authenticated` and to no other role except the owner and `service_role`.
5. THE Database SHALL grant no `insert`, `update` or `delete` on the Admin_Registry to `anon` or `authenticated`, so that no request made with the Publishable_Key can create an Administrator.
6. WHILE a user is signed in and not in the Admin_Registry, THE Database SHALL treat that user as an Authenticated_User with no Administrator privilege.
7. THE Supabase_Foundation SHALL define no public signup route and no route that adds a row to the Admin_Registry.
8. THE Supabase_Foundation SHALL document a controlled, manual process to create the first Administrator, performed by the project owner in the Supabase Dashboard on the owner's Mac and outside the application and outside Kiro (OD-02).
9. THE Supabase_Foundation SHALL document that Supabase Auth public signups are disabled in every environment (OD-02).
10. WHEN a user is removed from the Admin_Registry, THE Database SHALL deny that user Administrator access on the next request, without waiting for token expiry.
11. THE Supabase_Foundation SHALL record in `design.md` whether Administrators must use multi-factor authentication (OD-03) and which sign-in method they use (OD-04).

### Requirement 11: RLS and grants on every Business_Table

**User Story:** As a security reviewer, I want deny-by-default access on every table, so that a missed policy can never expose data.

#### Acceptance Criteria

1. THE Database SHALL enable RLS on every Business_Table.
2. THE Database SHALL revoke all privileges on every Business_Table from the roles `anon` and `authenticated`, and then grant only the privileges the RLS policy matrix in `design.md` lists.
3. THE Database SHALL define each RLS_Policy with an explicit `to` role clause.
4. THE Database SHALL define no RLS_Policy containing an `auth.uid() is null` branch.
5. THE Database SHALL wrap `auth.uid()` and `private.is_admin()` calls in RLS_Policies as `(select ...)`.
6. THE Database SHALL define an `update` RLS_Policy with both a `using` and a `with check` clause.
7. IF a Business_Table has RLS enabled and no policy for a role, THEN THE Database SHALL return no rows to that role and reject its writes.
8. THE Supabase_Foundation SHALL include a Security_Test_Suite test that lists every table in the `public` schema and fails if any has RLS disabled.
9. THE Supabase_Foundation SHALL include a Security_Test_Suite test that lists the Grants of `anon` and `authenticated` on every Business_Table and fails if any differs from the policy matrix in `design.md`.
10. THE Database SHALL grant the role `anon` `select` on every column of the Content_Tables, which hold no internal column, and only on the columns `key`, `value`, `is_public` and `updated_at` of the Settings_Table, so that `description` and `updated_by` are not readable through the Data API by an Anonymous_User. The Settings_Table grant and its public-read policy are preserved for future public keys registered by a Consumer_Spec (OD-15). While no row is public, they expose no row.
11. THE Database SHALL grant `usage` on the `private` schema to the role `authenticated` and to no other API role, and the Security_Test_Suite SHALL show that every RLS_Policy that calls `private.is_admin()` evaluates without a permission error for `authenticated` and is never evaluated for `anon`.

### Requirement 12: Anonymous access

**User Story:** As a visitor, I want to see only approved public content, so that private business and customer data is never reachable without signing in.

#### Acceptance Criteria

1. WHEN an Anonymous_User selects from a Content_Tables table, THE Database SHALL return only rows where `published` is true.
2. WHEN an Anonymous_User selects from `settings`, THE Database SHALL return only rows where `is_public` is true, and therefore no row while no setting is public, as in this foundation (OD-15).
3. WHEN an Anonymous_User selects from `appointments`, `artwork_submissions`, `contact_messages`, `availability`, `blocked_dates` or the Admin_Registry, THE Database SHALL return no rows or a permission error, and never any row data.
4. IF an Anonymous_User attempts `insert`, `update` or `delete` on any Business_Table, THEN THE Database SHALL reject the operation and change no row.
5. WHEN an Anonymous_User downloads an object from the Public_Media_Bucket by its public URL, THE Storage_Layer SHALL serve the object.
6. IF an Anonymous_User lists the Public_Media_Bucket, THEN THE Storage_Layer SHALL return no object names.
7. IF an Anonymous_User requests any object in the Artwork_Bucket, THEN THE Storage_Layer SHALL deny the request.
8. IF an Anonymous_User attempts to upload, replace, move or delete any Storage object, THEN THE Storage_Layer SHALL deny the operation.

### Requirement 13: Authenticated customer access

**User Story:** As a signed-in non-administrator, I want to have no more access than a visitor, so that holding an account never grants business or customer data.

#### Acceptance Criteria

1. WHILE a user is an Authenticated_User, THE Database SHALL give that user the same read access as an Anonymous_User on the Content_Tables and the Settings_Table.
2. WHILE a user is an Authenticated_User, THE Database SHALL return no row from the Submission_Tables, the Scheduling_Tables or the Admin_Registry.
3. IF an Authenticated_User attempts `insert`, `update` or `delete` on any Business_Table, THEN THE Database SHALL reject the operation and change no row.
4. IF an Authenticated_User requests an object in the Artwork_Bucket, THEN THE Storage_Layer SHALL deny the request.
5. IF an Authenticated_User attempts to upload, replace, move or delete any Storage object, THEN THE Storage_Layer SHALL deny the operation.
6. IF an Authenticated_User inserts a row into the Admin_Registry for themselves, THEN THE Database SHALL reject the insert.

### Requirement 14: Administrator access and unauthorized attempts

**User Story:** As the studio owner, I want administrators to manage business data and everyone else to be refused, so that authorization is enforced by the database and not only by the interface.

#### Acceptance Criteria

1. WHILE a user is an Administrator, THE Database SHALL permit that user to select, insert, update and delete rows in the Content_Tables, the Scheduling_Tables and the Settings_Table.
2. WHILE a user is an Administrator, THE Database SHALL permit that user to select and update rows in the Submission_Tables and to insert rows in `appointments` (OD-08), within the status transitions of Requirements 5, 7 and 8 and the column limits of Requirements 7 and 8.
3. WHILE a user is an Administrator, THE Database SHALL permit that user to select rows in the Submission_Tables and SHALL NOT permit that user to delete rows in `appointments`, `artwork_submissions` or `contact_messages`, because the design lists deletion as allowed for none of them (OD-17, decided at G2 (Task 4)).
4. WHILE a user is an Administrator, THE Database SHALL permit that user to select rows in the Admin_Registry and SHALL NOT permit that user to insert, update or delete them through the Data API.
5. IF a request for a privileged operation carries no valid session, THEN THE Supabase_Foundation SHALL return an `unauthenticated` App_Error.
6. IF a request for a privileged operation carries a valid session of a user who is not an Administrator, THEN THE Supabase_Foundation SHALL return a `forbidden` App_Error.
7. IF a Server_Client write is rejected by an RLS_Policy and affects zero rows, THEN THE Repository SHALL return a failed Result and not a success.
8. THE Supabase_Foundation SHALL provide a server-only `requireAdmin` function that verifies the session with `getClaims()` and then confirms membership in the Admin_Registry before returning.
9. THE Supabase_Foundation SHALL NOT use `getSession()` to make an authorization decision in server code.
10. THE Supabase_Foundation SHALL NOT treat the Session_Proxy, a hidden control or route protection as a replacement for RLS_Policies.

### Requirement 15: Storage buckets and policies

**User Story:** As the studio owner, I want client images kept private until I explicitly publish them and a clearly separate public bucket for published images, so that neither an upload nor an approval alone can make an image public and a separate explicit publication action is always required.

#### Acceptance Criteria

1. THE Storage_Layer SHALL define the Artwork_Bucket as private, with the Upload_Size_Limit as its file size limit and the Allowed_Image_Types as its allowed MIME types.
2. THE Storage_Layer SHALL define the Public_Media_Bucket as public, with the same file size limit and allowed MIME types as the Artwork_Bucket.
3. THE Storage_Layer SHALL define on `storage.objects` no policy that allows `anon`, or an `authenticated` user who is not an Administrator, to `insert`, `update` or `delete` in either bucket. The Administrator policies defined in criteria 4 to 6 are not prohibited by this criterion.
4. THE Storage_Layer SHALL define on `storage.objects` a `select` policy for Administrators on the Artwork_Bucket and the Public_Media_Bucket.
5. THE Storage_Layer SHALL define on `storage.objects` `insert`, `update` and `delete` policies for Administrators on the Public_Media_Bucket.
6. THE Storage_Layer SHALL define on `storage.objects` a `delete` policy for Administrators on the Artwork_Bucket and no `insert` or `update` policy on the Artwork_Bucket for any browser-reachable role. These existing Administrator `delete` policies on both buckets are preserved by OD-17C and are not approval of a new deletion workflow, retention schedule or automatic cleanup.
7. THE Storage_Layer SHALL NOT move, copy or change the visibility of an object in the Artwork_Bucket as a result of a status change in `artwork_submissions`.
8. THE Supabase_Foundation SHALL document, as a workflow rule for a future publication workflow (OD-19(d), decided at G3), that only an artwork submission whose status is `approved` may be explicitly published, that approval and publication are separate actions so that changing a submission to `approved` does not make its image public, and that an explicit Administrator publication action writes a separate image copy to the Public_Media_Bucket, creates the corresponding `lookbook_items` row and leaves the original in the Artwork_Bucket. The `approved` status is a prerequisite for the publication action and not a continuing condition of visibility, so a later reopening or rejection of the submission does not automatically unpublish a published item (OD-13). The current foundation implements and enforces no publication workflow and does not check or enforce a submission's approval status.
9. WHEN an Administrator views an Artwork_Bucket object, THE Supabase_Foundation SHALL use a signed URL that expires within 60 seconds, the fixed signed-URL lifetime decided at G3 (OD-14(b)) and held in the configuration value `SIGNED_URL_TTL_SECONDS`. The lifetime SHALL NOT be silently extended, and any change to it SHALL be an explicit decision.
10. THE Supabase_Foundation SHALL document that nothing derived from a customer submission enters the Public_Media_Bucket except through the explicit publish action (OD-19(d), decided at G3).
11. THE Supabase_Foundation SHALL define the buckets only in a committed Migration that has passed the Remote Operation review sequence of Requirement 23.4, and SHALL NOT create or change a bucket by an unreviewed manual action, by a command that needs Supabase account authentication, or by any step outside that sequence.
12. THE Supabase_Foundation SHALL document that it contains no database model that stores or enforces consent evidence for client-submitted artwork, that a future publication workflow MUST require valid, verified consent evidence before client-submitted artwork is published, and that the evidence model and its enforcement are to be defined in a separately reviewed and explicitly approved artwork Consumer_Spec (OD-19(e), decided at G3).
13. THE Storage_Layer SHALL define exactly two buckets, `artwork-pending` and `public-media`, SHALL NOT define a separate private draft bucket, and SHALL NOT use bucket names to represent approval, review or publication status (OD-19(f), decided at G3).

### Requirement 16: Upload validation and object naming

**User Story:** As the studio owner, I want uploaded files checked on the server and named safely, so that spoofed, oversized or malicious files are refused.

#### Acceptance Criteria

1. THE Upload_Validator SHALL accept a file only if its size is greater than zero and not more than the Upload_Size_Limit.
2. THE Upload_Validator SHALL accept a file only if its real content type, determined from the file's leading bytes, is one of the Allowed_Image_Types.
3. IF the declared MIME type or the file extension differs from the real content type, THEN THE Upload_Validator SHALL reject the file.
4. IF the file is empty, oversized, or of a type outside the Allowed_Image_Types, THEN THE Upload_Validator SHALL reject the file with a typed `validation` App_Error.
5. THE Upload_Validator SHALL generate the object name from a random UUID and an extension derived from the verified content type, and SHALL NOT use any part of the client-supplied file name.
6. THE Upload_Validator SHALL generate Artwork_Bucket object paths in the form `submissions/{submission_id}/{uuid}.{ext}`.
7. THE Upload_Validator SHALL run only in server code.
8. THE Supabase_Foundation SHALL NOT upload any object, in application code or in the Security_Test_Suite, and SHALL NOT provide an artwork upload endpoint, because customer uploads belong to a Consumer_Spec that needs its own reviewed security design.
9. THE Supabase_Foundation SHALL record in `design.md` that image re-encoding and EXIF metadata stripping are deliberately deferred, so that originals are not modified by an image-processing pipeline in this foundation, no image-processing dependency is added, the deferral is not a finding that EXIF metadata is harmless, and a future upload feature MUST assess and decide this before release (OD-14(c), decided at G3), and that no retention period is defined for pending, rejected, approved-but-unpublished or published images, with no automatic cleanup, scheduled deletion or new deletion workflow (OD-17C, decided at G2 (Task 4)).
10. THE Supabase_Foundation SHALL document that deleting an `artwork_submissions` row does not delete its Storage object and deleting a Storage object does not delete its row, so that neither operation provides coordinated deletion, and SHALL NOT delete objects through direct SQL against `storage.objects` (OD-17C).
11. THE Supabase_Foundation SHALL NOT delete or move the original object when a submission is approved, and SHALL document that a future publication workflow, when an Administrator explicitly publishes an approved submission, creates a separate Public_Media_Bucket copy and preserves the original, and that this foundation neither implements nor enforces that workflow (OD-17C, OD-19(d)).
12. THE Supabase_Foundation SHALL record in `design.md` as unresolved future behaviour whether and when a `public-media` object is removed after its artwork is unpublished or withdrawn (OD-17C).
13. WHEN a feature that uploads images, administers artwork or withdraws published artwork is proposed to ship, THE Consumer_Spec of that feature SHALL be separately reviewed and explicitly approved before the feature ships, and SHALL define the retention policy for each image class, who may delete each object and under what conditions, the coordination between submission metadata and Storage objects, the deletion order, consistency guarantees and partial-failure handling, the behaviour when published artwork is unpublished or withdrawn including whether and when its `public-media` object is removed, the corresponding privacy-copy changes, and the security and authorization controls (OD-17C). This criterion does not authorize an upload or deletion feature.

### Requirement 17: Supabase clients, environment and secrets

**User Story:** As a developer, I want clearly separated clients and validated environment configuration, so that the Secret_Key cannot reach the browser and RLS applies by default.

#### Acceptance Criteria

1. THE Supabase_Foundation SHALL provide a Server_Client factory in `lib/supabase/server.ts` that creates a new client on every call using the Publishable_Key and the request cookies.
2. THE Supabase_Foundation SHALL NOT provide an Admin_Client factory, and SHALL NOT read `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY` or any other Secret_Key in any application module, test, script or configuration file (OD-23).
3. WHERE a Consumer_Spec needs a Browser_Client, THE Supabase_Foundation SHALL provide a Browser_Client factory in `lib/supabase/client.ts` using only the Publishable_Key.
4. THE Supabase_Foundation SHALL mark every server-only module in `lib/db/`, `lib/auth/` and `lib/services/` with the `server-only` package import.
5. THE Supabase_Foundation SHALL read `NEXT_PUBLIC_SUPABASE_URL` and the Publishable_Key variable, using the name approved at gate G1 (OD-05): `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, by literal name so that Next.js can inline them where a Browser_Client is used.
6. THE Supabase_Foundation SHALL read only `NEXT_PUBLIC_SUPABASE_URL` and the Publishable_Key variable approved at gate G1 in application runtime code, and no other Supabase environment variable.
7. THE Supabase_Foundation SHALL validate the environment variables with Zod when a client is first created and not at import time.
8. IF a required environment variable is missing or malformed when a client is created, THEN THE Supabase_Foundation SHALL throw a configuration error that names the variable and never includes a secret value.
9. THE Supabase_Foundation SHALL NOT prefix the Secret_Key or any other privileged value with `NEXT_PUBLIC_`.
10. WHEN the user approves the environment variable names at gate G1, THE Supabase_Foundation SHALL update `.env.example` with names and empty or obviously fake placeholder values only, with no real value and with no Database_URL entry, and SHALL keep real values out of the repository, `supabase/config.toml` and Migrations (OD-05).
11. THE Supabase_Foundation SHALL include a test that fails if any file in the repository contains the names `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` as a read from `process.env`, or if any file with `"use client"` reads a non-`NEXT_PUBLIC_` environment variable. No file or category, including the test itself and documentation, SHALL be excluded from that scan. The test, its detector and its fixtures SHALL construct the prohibited names and patterns at run time (Requirement 24.23), and documentation that names a variable in prose is not a read from `process.env` and is not matched.
12. THE Supabase_Foundation SHALL include a test that builds the application with a known dummy value for each non-public variable name the design lists, including the Database_URL variable, and fails if the files under `.next/static` contain a dummy value or one of those variable names.
13. THE Supabase_Foundation SHALL include a test that fails if any module under `app/`, `components/`, `lib/` or the root `proxy.ts` reads the Database_URL variable.
14. THE Supabase_Foundation SHALL NOT log any key, token, session cookie or request body.
15. THE Supabase_Foundation SHALL provide a Public_Client factory in `lib/supabase/public.ts` that uses only the Publishable_Key, reads no cookies and persists no session, so that a page reading Published_Content can stay statically rendered.

### Requirement 18: Session plumbing

**User Story:** As a developer, I want Supabase Auth sessions refreshed safely on server-rendered routes, so that later admin pages keep users signed in without affecting the public site.

#### Acceptance Criteria

1. THE Supabase_Foundation SHALL provide a Session_Proxy in `proxy.ts` that refreshes the Supabase Auth session by calling `getClaims()` on the routes it matches.
2. THE Session_Proxy SHALL match only `/admin` and `/auth` route paths and no public page path.
3. THE Session_Proxy SHALL return the response object that carries the refreshed cookies and cache headers, with the cache headers applied.
4. THE Session_Proxy SHALL make no authorization decision other than an optional redirect, and SHALL NOT replace `requireAdmin` or RLS_Policies.
5. WHEN a request to a public page path is served, THE Session_Proxy SHALL NOT run.
6. THE Supabase_Foundation SHALL create no `/admin` page, no login page and no auth callback route.
7. THE Supabase_Foundation SHALL document the cache rule that responses carrying `Set-Cookie` for a session must not be cached by a shared cache.

### Requirement 19: Data-access layer and typed results

**User Story:** As a developer, I want type-safe data access with consistent errors, so that features can use the database without duplicating logic or leaking internals.

#### Acceptance Criteria

1. THE Supabase_Foundation SHALL provide Repository modules in `lib/db/`, one per Business_Table that a Consumer_Spec needs, each importing no React and no `next/*` UI module.
2. THE Repository SHALL type every query with the Generated_Types.
3. THE Repository SHALL validate every row it reads with a Zod schema from `lib/validation/` before returning it.
4. THE Repository SHALL return a Result and SHALL NOT throw for an expected failure such as a validation error, a conflict, a missing row or a denied operation.
5. THE Repository SHALL map Postgres and PostgREST errors to an App_Error with one of the codes `validation`, `unauthenticated`, `forbidden`, `not_found`, `conflict`, `storage`, `database` and `config`.
6. THE Repository SHALL put no raw database error message, SQL, table detail or internal identifier in an App_Error message that can reach a user.
7. THE Repository SHALL read only published rows for public reads, by relying on RLS and by also filtering on `published` explicitly.
8. THE Supabase_Foundation SHALL give every module that serves a read of Published_Content the Public_Client.
9. THE Repository SHALL receive its Supabase client as a function parameter and SHALL NOT import a client factory.
10. THE Supabase_Foundation SHALL provide a mapper for each Content_Tables row that produces the same type as the matching Spec 03 Zod schema, including `RecordImage`.
11. THE Supabase_Foundation SHALL import no Repository, Zod schema or Supabase client from a Client Component.
12. THE Supabase_Foundation SHALL document how a Consumer_Spec replaces a Content_Source behind a Public_Page_DAL function without changing its signature.
13. THE Supabase_Foundation SHALL make each Content_Tables mapper return a `validation` App_Error, and never truncate, normalise, round or rewrite the value, for a `permission_record_id` that is valid under Spec 03 but outside the database format (OD-07d) and for an image width or height that is zero, negative, `-0`, fractional, NaN, infinite or outside the database integer range (OD-07e).

### Requirement 20: Generated types and type safety

**User Story:** As a developer, I want database types generated from the real schema, so that code and schema cannot drift unnoticed.

#### Acceptance Criteria

1. THE Supabase_Foundation SHALL commit the Generated_Types in `types/database.types.ts`.
2. THE Supabase_Foundation SHALL NOT provide an automated command, npm script or wrapper that generates the Generated_Types from Dev_Database until OD-26 has a recorded decision that names the mechanism for obtaining the Generated_Types, and then only by that mechanism. A mechanism that passes the Database_URL as a command-line argument is permitted only if the OD-26 record explicitly accepts that exposure for that use, and it never takes the form of a script or wrapper (Requirement 25.9).
3. THE Supabase_Foundation SHALL NOT provide a drift check for the Generated_Types until the OD-26 decision is recorded, and SHALL record that type generation and drift checking are blocked in the meantime.
4. THE Supabase_Foundation SHALL NOT edit the Generated_Types by hand.
5. WHEN `npm run typecheck` runs, THE Supabase_Foundation SHALL complete with zero type errors.
6. THE Supabase_Foundation SHALL NOT use `any` in the Repository modules without a justifying comment.
7. WHEN the user records an OD-26 decision that approves a type-obtaining mechanism, THE Supabase_Foundation SHALL treat a drift check as mandatory for the Generated_Types, because the data-access layer tasks that follow (30.1 onward) depend on the committed file matching the schema, and the drift check SHALL be defined for that approved mechanism only.
8. THE drift check SHALL use a documented deterministic comparison, SHALL pass when the freshly obtained file equals the committed baseline, and SHALL fail when a Scratch_Fixture copy of the baseline, altered in the temporary location only, is compared.
9. IF the approved mechanism is a CLI generation, THEN THE drift check SHALL compare the CLI output with the committed file. IF the approved mechanism is a Dashboard download, THEN THE drift check SHALL compare the downloaded file with the committed file and SHALL record who downloaded it, when, and from which project. THE Supabase_Foundation SHALL NOT assume that CLI output and Dashboard output are byte-identical.
10. THE drift check SHALL NOT modify the committed Generated_Types, any application source file, or any file outside its temporary location.

### Requirement 21: Verification and security testing

**User Story:** As a security reviewer, I want automated tests that prove both permitted and denied access, so that the security design is shown to work instead of assumed.

#### Acceptance Criteria

1. THE Security_Test_Suite SHALL begin each approved Test_Run by asserting that the Migrations in `supabase/migrations/` match the applied history of Dev_Database, and SHALL stop without running any other test if they do not.
2. THE Security_Test_Suite SHALL, for each Business_Table and each of the three actors (Anonymous_User, Authenticated_User and Administrator, simulated inside a rolled-back transaction with `SET LOCAL ROLE` and simulated JWT claims), assert every permitted operation succeeds and every denied operation fails or returns no rows, according to the policy matrix in `design.md`.
3. THE Security_Test_Suite SHALL assert an Anonymous_User cannot read any row of the Submission_Tables, the Scheduling_Tables or the Admin_Registry.
4. THE Security_Test_Suite SHALL assert an Anonymous_User and an Authenticated_User cannot read an unpublished Content_Tables row.
5. THE Security_Test_Suite SHALL assert an Authenticated_User who is not an Administrator cannot read or write Private_Data.
6. THE Security_Test_Suite SHALL assert that an Authenticated_User cannot add themselves to the Admin_Registry.
7. THE Security_Test_Suite SHALL assert, with the Publishable_Key only, that an anonymous request for an Artwork_Bucket object path through the public URL pattern and through the authenticated download endpoint is denied, and SHALL assert at the policy level, inside a rolled-back transaction, that `storage.objects` rows of the Artwork_Bucket are invisible to `anon` and to a non-Administrator `authenticated` user.
8. THE Security_Test_Suite SHALL assert, inside a rolled-back transaction, that changing an `artwork_submissions` row to `approved` changes no `storage.objects` row and no bucket setting.
9. THE Security_Test_Suite SHALL assert at the policy level, inside a rolled-back transaction, that inserts, updates and deletes on `storage.objects` by `anon` and by a non-Administrator `authenticated` user are denied in both buckets, and SHALL assert with the Publishable_Key only that an anonymous upload request is denied.
10. THE Security_Test_Suite SHALL assert at the policy level, inside a rolled-back transaction, that an Administrator can insert into and delete from `storage.objects` for the Public_Media_Bucket and can select and delete `storage.objects` rows of the Artwork_Bucket, and SHALL record that HTTP-level Storage behaviour for a signed-in user is outside automated coverage until OD-25 is decided.
11. THE Security_Test_Suite SHALL assert that the appointment status transitions in Requirement 5 are accepted and every other change of status is rejected, and that an update that leaves the status unchanged is accepted as a no-op (OD-09).
12. THE Security_Test_Suite SHALL assert that removing a user from the Admin_Registry removes that user's access on the next request.
13. THE Security_Test_Suite SHALL assert that every CHECK constraint in Requirements 4 to 9 rejects an invalid row and accepts a valid one.
14. THE Supabase_Foundation SHALL run the Upload_Validator tests, the Static_Migration_Check, the mapper tests and the environment tests in `npm test` with no network access, no Database_URL and no Dev_Database.
15. THE Supabase_Foundation SHALL run the Security_Test_Suite against Dev_Database only through a separate command that Kiro runs after the user gives an Operation_Approval naming that run, so that `npm test` sends no request to Dev_Database and needs no container runtime. A Local_Safety_Test is not a Security_Test_Suite run and not a Remote_Operation, needs no Operation_Approval, and may be run under the go-ahead of its own task, but only under the conditions of Requirement 24.21.
16. THE Supabase_Foundation SHALL include property-based tests with at least 100 iterations for the Upload_Validator, the row-to-schema mappers, the status-transition function and the App_Error mapping.
17. THE Supabase_Foundation SHALL treat a task as incomplete if a required test has not passed.
18. THE Supabase_Foundation SHALL NOT describe the security design as production-secure until the Security_Test_Suite has passed against Dev_Database, the user has completed the final security review, and the limits of Dev_Database testing are stated.
19. IF the Approved_Project_Allowlist is absent, empty, malformed or unreadable, or IF the target host, project reference or Database_URL host is missing, malformed or does not exactly match an allowlist entry, THEN THE Security_Test_Suite SHALL abort before opening a connection or sending a request, and SHALL have no fallback, default or permissive mode.
20. IF the target is a project that is not nail-up-dev, THEN THE Security_Test_Suite SHALL abort, so that a production project can never be tested even if its URL is supplied.
21. THE Security_Test_Suite SHALL include a Tier 2b check, made with the Publishable_Key only, that an anonymous Data API request with the `Accept-Profile: private` header cannot call a `private` function or read a `private` table.
22. THE Supabase_Foundation SHALL require a separate, user-performed Supabase Dashboard check on the owner's Mac that `private` is not among the project's exposed Data API schemas, approved as its own operation, and Kiro SHALL NOT execute it.
23. THE Security_Test_Suite SHALL assert, inside a rolled-back transaction, that `anon` has no `select` policy on the `public-media` rows of `storage.objects`, and SHALL assert with the Publishable_Key only that an anonymous list request on `public-media` returns an error or no names, creating no object and recording that an empty result cannot by itself distinguish a denial from an empty bucket.

**Tier 2a-first scope clarification (2026-12-28).** Requirement 21.1's automatic migration-history assertion applies to every approved Tier 2a Test_Run. Tier 2b is deferred, not exempted: no Tier 2b configuration, script or run is specified or approved by this amendment. A Tier 2b Test_Run SHALL NOT be approved until a later user-approved amendment defines how Requirement 21.1 is satisfied without making the Database_URL available to the Tier 2b process. The Publishable_Key-only assertions in Requirements 21.7, 21.9 and 21.23 remain required but are deferred with Tier 2b; their Tier 2a policy-level assertions remain in scope. Requirement 21.21 is also deferred and SHALL NOT be reported as covered until its approved Tier 2b check has run. Until all required checks, including the deferred Tier 2b assertions, have passed and the remaining conditions of Requirement 21.18 are met, a passing Tier 2a run SHALL NOT be described as the Security_Test_Suite having passed or as production-secure.

### Requirement 22: Documentation and decision records

**User Story:** As the project owner, I want the open decisions, risks and operating procedures written down, so that I can approve or change them knowingly.

#### Acceptance Criteria

1. THE Supabase_Foundation SHALL record every Open_Decision in `design.md` with why it matters, the options, a recommendation and the decision needed.
2. THE Supabase_Foundation SHALL record, with the date checked, the official documentation URLs used for the design in `design.md`.
3. THE Supabase_Foundation SHALL document the environment variables, their visibility and where each is set, in the README or a committed document.
4. THE Supabase_Foundation SHALL document the first-Administrator process, the Auth signup setting, and the response to a leaked Publishable_Key or Database_URL (reset the database password and rotate keys in the Dashboard on the owner's Mac).
5. THE Supabase_Foundation SHALL document the deployment and environment plan, including that production receives Migrations only through an approved, reviewed process.
6. WHEN a task changes an interface or configuration, THE Supabase_Foundation SHALL update the matching document in the same task.

### Requirement 23: Remote operation governance for Dev_Database

**User Story:** As the project owner, I want every operation against my development database to be reviewed and approved one at a time and run by me, so that nothing changes remotely because a credential happens to be available.

#### Acceptance Criteria

1. THE Supabase_Foundation SHALL treat nail-up-dev as the only database a Remote_Operation may target.
2. THE Supabase_Foundation SHALL NOT allow any Remote_Operation to run without its own Operation_Approval, which the user gives explicitly in the conversation for that operation, and an Operation_Approval SHALL cover only the one operation it names. Kiro MAY execute an approved operation. Kiro MAY write local command text with placeholders before an approval, because writing text sends no request.
3. IF the Database_URL is available in an environment, THEN THE Supabase_Foundation SHALL NOT treat that availability as an Operation_Approval.
4. THE Supabase_Foundation SHALL require this review sequence for every Migration applied to Dev_Database: inspect the SQL, pass the Static_Migration_Check, obtain an Operation_Approval for the dry run and let Kiro run `supabase db push --dry-run`, review its output, obtain a separate Operation_Approval for the apply, which names the exact Migration and the `--yes` flag, and let Kiro execute the push, then obtain a further Operation_Approval for a read-only migration history check, and, where the Migration has tests, a separate Operation_Approval for the test run (Approval D), which no earlier approval grants and which is not granted by this document. An Operation_Approval for a dry run never authorizes an apply, and an Operation_Approval for one apply never authorizes the apply of a different Migration.
5. THE Supabase_Foundation SHALL require that Kiro executes a Remote_Operation that needs the Database_URL only after an Operation_Approval naming that operation, that Kiro reports its output with every credential form redacted, and that Kiro never runs such an operation because a credential is available.
6. THE Supabase_Foundation SHALL document no Supabase CLI command as supported for a Database_URL until the command and its flags are checked against the installed CLI version's built-in help and the official CLI reference, and SHALL label any command not yet checked as unverified.
7. THE Supabase_Foundation SHALL NOT require `supabase login`, `supabase link`, a personal access token or Management API access on Windows for any Dev_Database workflow.
8. THE Supabase_Foundation SHALL NOT require Docker, a container runtime or a local Supabase stack for any required workflow or as a fallback.
9. THE Supabase_Foundation SHALL NOT provide or document a remote reset, a remote drop of a schema, a truncate, or a delete of every row of a table as part of any workflow or test.
10. IF `NODE_TLS_REJECT_UNAUTHORIZED` is set to `0` in the environment, THEN THE Supabase_Foundation SHALL abort every Node.js Remote_Operation, every dependency installation and every package version check before any network request is made.
11. THE Supabase_Foundation SHALL NOT use `NODE_TLS_REJECT_UNAUTHORIZED=0` for any network operation, and SHALL NOT modify the user's Windows environment variables.
12. THE Supabase_Foundation SHALL NOT re-verify package versions or documentation through Node.js while the TLS precondition in criterion 10 fails.
13. THE Supabase_Foundation SHALL route privileged account provisioning, including the first Administrator, through the Supabase Dashboard on the owner's Mac only.
14. THE Supabase_Foundation SHALL list the following as unverified assumptions and SHALL probe or verify each one before relying on it: whether the hosted `postgres` role can create policies on `storage.objects`, whether it can insert into `storage.buckets` from a Migration, whether it can read `supabase_migrations.schema_migrations` as Requirement 21.1 needs, and whether `private` is excluded from the project's exposed Data API schemas.
15. IF a documented CLI command accepts the Database_URL only as a command-line argument, THEN THE Supabase_Foundation SHALL NOT run that command in any workflow until OD-26 has a recorded decision that identifies the approved mechanism and its security implications, and a deferred or open OD-26 SHALL NOT count as approval.
16. THE OD-26 decision record SHALL state, for each CLI use of the Database_URL (`db push --dry-run`, `db push`, `migration list`, `migration repair`, `db query`, `db advisors` and `gen types`), whether it is permitted and by which mechanism, whether the Database_URL or its password may appear in a command-line argument, and that exposure's accepted security implications and limitations. It SHALL also state the outcome for type generation (task 28.1) and the drift-check mechanism (task 28.2). IF the record does not cover a use, THEN that use SHALL stay blocked. The record SHALL state which uses Kiro may execute, and that each execution still needs its own Operation_Approval. The record itself SHALL NOT count as an Operation_Approval for any run. A Dashboard-types outcome applies to type generation only: it SHALL NOT authorize or replace any CLI migration operation and SHALL NOT settle how a CLI command may receive the Database_URL, so CLI-dependent migration tasks stay blocked unless the record also supports them. The drift-check mechanism SHALL be stated and approved explicitly in the record and SHALL NOT be inferred from the type-generation outcome.

### Requirement 24: Remote test isolation and cleanup

**User Story:** As the project owner, I want tests against my development project to leave no trace and never touch my other data, so that testing is safe even though the database is shared.

#### Acceptance Criteria

1. THE Security_Test_Suite SHALL generate a Test_Run_Id for every Test_Run and SHALL put it in every row, object path and identifier the run creates.
2. THE Security_Test_Suite SHALL run every database-level test inside a transaction that it rolls back at the end, so that a passing or failing test leaves no row in Dev_Database.
3. THE Security_Test_Suite SHALL create no Supabase Auth user through the Auth API, no Auth user outside a rolled-back transaction, and no Storage object. A synthetic `auth.users` row MAY exist only inside a transaction that the suite rolls back, and only where a foreign key to `auth.users` needs one.
4. THE Security_Test_Suite SHALL simulate roles and users only with `SET LOCAL ROLE` and simulated JWT claims inside a rolled-back transaction.
5. IF a Test_Run creates a row that survives its transaction, THEN THE Security_Test_Suite SHALL fail and SHALL report the table and Test_Run_Id without printing row contents.
6. THE Security_Test_Suite SHALL rely on transaction rollback as its primary isolation and cleanup control, so that a test statement, including a `DELETE` or `UPDATE` that tests an expected denial, needs no Test_Run_Id predicate while it runs inside a transaction that the suite rolls back. The Test_Run_Id remains the marker for the no-leftover check in criterion 5.
7. THE Security_Test_Suite SHALL run its test files serially.
8. THE Security_Test_Suite SHALL use only synthetic values, such as the `.test` top-level domain and the text `nailup-test`, and SHALL use no real customer data.
9. THE Security_Test_Suite SHALL contain no test that requires a Secret_Key, a personal Supabase account, a signed-in user's password or a service-role connection.
10. WHERE `pg` is used, THE Supabase_Foundation SHALL use it only in tests and scripts, never in application runtime code (OD-24).
11. THE Supabase_Foundation SHALL document that these behaviours are untested by automated tests until the user decides how to verify them (OD-25): real signed-in sessions, `requireAdmin()` with a real session, signed Storage URLs, bucket size and MIME enforcement over HTTP, uploading an object, and downloading an existing object. THE Supabase_Foundation SHALL NOT state or imply that simulated-role tests prove real-session behaviour, and SHALL document the manual Dashboard validation on the owner's Mac as the alternative.
12. THE Supabase_Foundation SHALL make a Tier 1 source scan of `tests/supabase/` and its support files, which finds no `COMMIT`, no `TRUNCATE`, no `DROP`, no autocommit setting and no statement run outside the transaction helper that begins with `BEGIN` and always ends with `ROLLBACK`, a mandatory check in both `npm test` and the Supabase test command. For `npm test`, the Tier_1_Scan runs as one of its tests, so a violation fails the run. For the Supabase test command, the Tier_1_Scan SHALL run before any connection can be opened and SHALL abort the run on a violation, whether the command is started through `npm run` or by invoking Vitest directly with the Supabase configuration (Requirement 24.17).
13. THE Security_Test_Suite SHALL verify the server certificate chain and the server hostname on every `pg` connection. THE Security_Test_Suite SHALL NOT set `rejectUnauthorized: false`, SHALL NOT supply a `checkServerIdentity` override that disables or weakens hostname verification, SHALL NOT use an `sslmode` of `disable`, and SHALL NOT use any other client option that disables or weakens certificate or hostname validation. IF a CA certificate file is needed, THEN the Dashboard-supplied CA-file approach SHALL remain marked unverified until it is confirmed.
14. THE Tier_1_Scan SHALL fail on disabled or weakened TLS verification in `tests/`, `scripts/`, `lib/` and `proxy.ts`, meaning `rejectUnauthorized` set to false, a `checkServerIdentity` override, `sslmode=disable`, or an assignment to `NODE_TLS_REJECT_UNAUTHORIZED`. The scan SHALL use no exclusion of any test file or directory. THE Tier_1_Scan and the harness guards (the files `tests/support/tier1-scan.ts` and everything under `tests/supabase/support/`) SHALL construct their detector patterns at run time from harmless string fragments, and THE Security_Test_Suite SHALL construct every negative TLS input of its own tests at run time in the same way, so that no prohibited literal appears in any scanned file, including the scan's own source and its fixtures. A test SHALL show that the scan passes over those files, that the same detectors still detect a genuine violation supplied as a Scratch_Fixture in a scanned location, and that no detector has silently become empty. IF a narrowly scoped fixture exclusion nevertheless proves technically necessary, THEN it SHALL be presented to the user separately with its exact path, its rationale, its residual risk and the test that proves it cannot hide an insecure configuration elsewhere, and it SHALL NOT exist before the user approves it.
15. THE Security_Test_Suite SHALL send no email and SHALL create no real customer account, and SHALL call no Auth API endpoint.
16. IF the operator-supplied Database_URL cannot be parsed as a PostgreSQL connection URL, or names an explicitly disabled TLS mode such as `sslmode=disable`, or contains any TLS-related option that is not on a list verified against the installed `pg` version, or IF any environment variable whose name begins with `PGSSL` is set, or IF the effective TLS configuration cannot be established, THEN THE Security_Test_Suite SHALL abort before creating a connection, SHALL NOT silently replace or weaken the supplied TLS configuration, and SHALL NOT log or print the URL or its credentials. The list of verified TLS options SHALL be empty until the implementation-time review of the installed `pg` version has confirmed its behaviour. The blanket rejection of `PGSSL*` variables is a deliberately conservative policy that avoids unknown environment-based TLS overrides. It does not claim that every such variable is insecure, and it SHALL NOT be weakened without an explicit user decision.
17. THE Supabase_Foundation SHALL run the Tier_1_Scan from one shared module through these separate entries, and no script SHALL invoke `npm test` or the Supabase test script, and the pre-hook SHALL invoke only the scan-only script: (a) `npm test` includes the scan as a test; (b) a scan-only script runs the scan; (c) an npm pre-hook of the Supabase test script runs the scan-only script as an additional safeguard; (d) the global setup of the Supabase Vitest configuration runs the same module in-process before any guard that can open a connection. THE Supabase_Foundation SHALL NOT rely on the npm pre-hook alone, because npm can run with `--ignore-scripts`, and SHALL treat the behaviour of the Vitest global setup and of the pre-hook as implementation-time verification items until the installed versions are available. No local-only test SHALL invoke the Supabase test script or the remote runner, directly or through another script.
18. THE Tier_1_Scan SHALL fail if any file under `tests/` other than the designated database-test helper (`tests/supabase/support/db.ts`, the one file that task 17.1 creates for this purpose) imports `pg`, constructs a `pg` `Client` or `Pool`, or opens a database connection by any other means. Other test files SHALL use only the helper's approved transaction interface. IF an exception becomes unavoidable, THEN it SHALL be documented, named by exact path and approved by the user before it exists, and SHALL NOT be ignored silently. The scan's own detectors and the fixtures that exercise the `pg` check (an import, a `Client` or `Pool`, a connection) SHALL be constructed at run time from harmless fragments in the same way as Requirement 24.14, and tests of the guards SHALL use an injected fake client and SHALL NOT import `pg`. Only the exact path `tests/supabase/support/db.ts` is permitted to import `pg`, and that permission is part of this criterion and not a scan exclusion.
19. WHEN the harness has connected, THE Security_Test_Suite SHALL obtain evidence that the established connection is encrypted and that its certificate was authorized, using only a mechanism that the selected client documents and that the implementation-time review confirms. IF the client cannot provide that evidence, THEN THE Security_Test_Suite SHALL fail closed and SHALL run no test statement.
20. THE Security_Test_Suite SHALL treat URL parsing, TLS option precedence, certificate-chain validation, hostname verification and post-connect inspection as implementation-time verification items, and SHALL NOT pass a harness test merely because some TLS option was supplied.
21. WHEN a Scratch_Fixture that violates the Tier_1_Scan exists, THE Supabase test command SHALL abort before it opens any database connection or sends any network request. Verification of this behaviour before any Operation_Approval SHALL be a Local_Safety_Test. It SHALL be a one-time local acceptance procedure recorded in task notes, and SHALL NOT be part of `npm test`, the default Vitest suite, any script that starts the remote Supabase runner, or any remote setup or global setup. It SHALL use only Scratch_Fixtures, an explicitly injected environment map (it SHALL read no real environment value, so a Database_URL present in the real environment cannot affect it) and a fake client, SHALL make no network request and no database connection, and SHALL NOT import `pg`. It SHALL demonstrate that each unsafe condition is rejected before the fake client's connect function is called, including when the scan is forced to report success. It SHALL cover the pre-hook-skipped case by calling the shared gate function directly with no hook involved, and the direct-Vitest case by reading the Supabase configuration as data and showing that its setup entry calls the same gate function first, and SHALL NOT start `npm run test:supabase`, run Vitest with the Supabase configuration, or run the real runner with `--ignore-scripts`. The end-to-end behaviour of those invocations SHALL be recorded as unverified until Kiro runs the Supabase test command under an Operation_Approval that names that run. Kiro MAY run the Local_Safety_Test under the go-ahead of the task that requires it, and it needs no Operation_Approval because it performs no Remote_Operation. It SHALL NOT weaken the requirement that every run of the Security_Test_Suite against Dev_Database and every other Remote_Operation needs its own explicit, operation-specific Operation_Approval in the conversation before Kiro runs it, that Kiro reports the results with every credential form redacted, and that the user verifies the reported migration version and changed objects in the Supabase Dashboard on the Mac. Kiro SHALL NOT start the remote runner without that approval or because a credential is available.
22. THE Security_Test_Suite SHALL run these pre-connection guards in this exact order, each failing closed before any connection is opened: (1) the Tier_1_Scan; (2) the `NODE_TLS_REJECT_UNAUTHORIZED` check; (3) the rejection of any `PGSSL*` variable (criterion 16); (4) the Approved_Project_Allowlist fixture being present, well formed, non-empty and holding a nail-up-dev entry (Requirement 21.19), with no approval reminder token (OD-26, O2), because the explicit, operation-specific approval in the conversation is the authorization control; (5) the Database_URL being present and parseable, and then its host and the Supabase URL host each matching an allowlist entry exactly, a match that follows the parse only because it needs the parsed host; (6) the TLS-configuration validation of criterion 16, including certificate-chain and hostname verification on, no weakening and no silent replacement of the supplied configuration, and the construction of the harness's own explicit TLS options; and (7) the remaining pre-connection checks, where any unexpected condition aborts. Only after all seven pass SHALL the harness establish the connection (8). After the connection is opened and before any test statement, it SHALL verify the evidence of criterion 19 (9), and it SHALL fail closed if that evidence is missing or cannot be verified (10). THE Supabase_Foundation SHALL NOT describe the post-connection evidence as a pre-connection guard.
23. THE Tier_1_Scan, its tests and the harness guards SHALL construct at run time, from harmless string fragments, every prohibited pattern that they use as a detector or as a negative fixture, including TLS options, `pg` imports and connection constructors, credential-bearing `postgres://` and `postgresql://` URLs, secret-key reads from `process.env` and any other prohibited literal that a Tier_1_Scan check scans for in `tests/`, so that no scanned file contains a prohibited literal and no clause needs to exclude the test itself or any other category. THE Tier_1_Scan SHALL keep its full repository-wide scope. Three controls SHALL be verified: the scan passes over its own detector file, its guard files and its own tests; each detector detects a genuine prohibited literal supplied as a Scratch_Fixture in a scanned location; and an empty or never-matching detector is reported as a failure. No exclusion SHALL exist unless the user separately approves it with its exact path, rationale, residual risk and proving test.
24. IF the Database_URL is missing, THEN THE Security_Test_Suite guard for the database-level tests (Tier 2a) SHALL reject before any connection attempt, whatever the Tier_1_Scan reported, including when the scan has been bypassed or has failed. THE guard for the separate anonymous Data API test configuration (Tier 2b) SHALL reject before any request IF the Database_URL variable is set. No approval reminder token is used (OD-26, O2): the explicit, operation-specific approval in the conversation is the authorization control.

**Tier 2b deferral clarification (2026-12-28).** The Tier 2b guard requirement in criterion 24 remains a future requirement and has no implementation in the current Tier 2a harness. Deferral does not waive or satisfy that requirement.

25. THE Tier 2a harness SHALL confine real process-environment reads to `tests/supabase/support/environment.ts` (the environment boundary). Its typed snapshot SHALL contain exactly the values of `NAILUP_DEV_DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `NODE_TLS_REJECT_UNAUTHORIZED`, plus the names (never values) of variables whose names begin with `PGSSL`, compared case-insensitively. The boundary SHALL read the three values using literal named access and SHALL enumerate environment names using exactly one `Object.keys(process.env)` expression; it SHALL NOT copy or return any environment values obtained through that enumeration. The Supabase URL value SHALL be supplied to the Tier 2a command through the existing `NEXT_PUBLIC_SUPABASE_URL` variable; the allowlist fixture SHALL remain an independent host reference and SHALL NOT substitute for that value.

The global setup SHALL obtain its own snapshot, run the Tier_1_Scan and the pre-connection checks before workers start, and SHALL NOT write to `process.env`. Each worker SHALL obtain its own snapshot through the boundary. Before opening a connection, `db.ts` SHALL apply the snapshot-driven environment checks for `NODE_TLS_REJECT_UNAUTHORIZED`, `PGSSL*`, allowlist, URL parsing, host matching and TLS configuration. The Database_URL SHALL NOT be passed through Vitest `provide`, `inject` or `test.env`, a file, or a command-line argument. Guards and the gate SHALL accept injected snapshots and SHALL NOT read the real environment; the Local_Safety_Test SHALL use only an injected snapshot.

The Tier_1_Scan SHALL permit exactly one exception to `secret-env-read`: a resolved read of `NAILUP_DEV_DATABASE_URL` in the exact normalized path `tests/supabase/support/environment.ts`, using exact path equality inside that detector's `find` function. No whole-file, directory, prefix or other-detector exemption is permitted. Notwithstanding Requirement 24.23, the boundary's three approved variable names are literal so the reads remain resolvable. A `harness-env-access` detector SHALL cover code under `tests/supabase/`, `vitest.supabase.config.ts` and `tests/fixtures/approved-project-allowlist.ts`; it SHALL reject unresolved or indirect environment access, including computed, destructured, aliased, spread and whole-object access, as well as `import.meta.env` and imports or requires of `process` or `node:process`. Within the boundary only the three named reads and the single name-only enumeration are permitted. The detector SHALL validate that enumeration by its source expression and location, not by treating `name: null` as a general exception. These scanner rules are lexical and do not prove the absence of every obfuscated or indirect access form; the independent pre-connection guards in Requirement 24.22 remain mandatory. The exception SHALL be implemented only with the regression tests specified in the Task 14.2 scanner-hardening task.

### Requirement 25: Database_URL handling

**User Story:** As the project owner, I want the database connection string kept out of every file and every runtime, so that a credential that can change my whole database is never exposed.

#### Acceptance Criteria

1. THE Supabase_Foundation SHALL restrict the Database_URL to approved database tests, and to approved Supabase CLI operations only where Requirement 23.15 and OD-26 allow them, executed by Kiro from Windows after an Operation_Approval naming that operation.
2. THE Supabase_Foundation SHALL NOT read the Database_URL in Next.js runtime code, browser code, the Session_Proxy, Server Actions or Route Handlers.
3. THE Supabase_Foundation SHALL NOT place the Database_URL in Vercel environment settings, in a variable with a `NEXT_PUBLIC_` prefix, in `.env.example`, in any `.env` file, in `supabase/config.toml`, in a Migration, in a document or in a commit.
4. THE Supabase_Foundation SHALL document that the Database_URL is loaded from the user-managed credential file outside the workspace into one process for one approved operation and removed from that process afterwards, and SHALL document that no persisted User-level or Machine-level Windows environment variable is used for it.
5. THE Supabase_Foundation SHALL prevent exposure of the Database_URL to the AI agent by requiring that Kiro never prints, displays, quotes, copies or reports the Database_URL or its password, never opens or reads the credential file with an agent tool, and never prints environment variables. A command that Kiro runs for an approved operation MAY load the credential file in its own shell process.
6. THE Supabase_Foundation SHALL require that the Security_Test_Suite and any CLI wrapper script refuse to print the Database_URL or its password in logs, errors or test output.
7. THE Supabase_Foundation SHALL require that the Database_URL host belongs to the Approved_Project_Allowlist before any connection is opened.
8. THE Supabase_Foundation SHALL document that a direct connection may need IPv6 and that the session-mode pooler string from the Dashboard is the IPv4-compatible alternative, and SHALL NOT record either string.
9. THE Supabase_Foundation SHALL NOT provide a script, npm script or wrapper that passes the Database_URL to another program as a command-line argument. A Kiro-typed, individually approved CLI command is permitted only where the OD-26 record accepts that argument exposure, and it is never an npm script or reusable wrapper.
10. THE Supabase_Foundation SHALL NOT print, log, persist or display the Database_URL or its password in any specification example, test output or document. The user-managed credential file outside the workspace approved in OD-26 is the only permitted store and is not a document under this criterion.

### Supplemental execution-boundary amendment (2026-12-29; controlling user instruction)

This dated supplement preserves the historical OD-21, OD-26 and earlier Mac-only boundary wording. For future work, it controls wherever those earlier statements conflict about the development machine or who may execute an individually approved operation. It does not itself authorize a Remote_Operation.

1. Wipro-managed Windows SHALL be the primary Nail Up development machine. The user MAY configure the Supabase application client and its required public development environment there only after confirming that applicable Wipro policy permits personal project development, Supabase development-project access, local storage of the required development credentials, and use of the chosen terminal and IDE. This policy compatibility has not been independently verified and SHALL remain a precondition, not an assumption.
2. Subject to criterion 1, Wipro Windows MAY access only nail-up-dev for approved development operations. The user MAY personally run an approved operation, or Kiro/Copilot MAY execute it from Wipro Windows only after the user gives a separate, explicit Operation_Approval naming that individual operation and target. Credential availability is never approval. Each Remote_Operation, including read-only checks and dry runs, requires its own approval. The Approved_Project_Allowlist remains restricted to nail-up-dev.
3. This supplement supersedes the phrase “personally run” in Requirement 2, acceptance criterion 4, only as to the executor: the user may run the approved operation personally, or Kiro/Copilot may run it under criterion 2. All other conditions in Requirement 2 and the migration lifecycle remain in force. It also supersedes any earlier statement that the personal Mac is the mandatory location for all Remote_Operations. The personal Mac remains an available alternative, not a required execution location.
4. No production project access or production database operation is authorized. No TLS verification bypass, security-control bypass or DLP circumvention is permitted. Database credentials SHALL NOT be printed, pasted into chat, committed, or exposed in logs; Requirements 23 and 25 remain in force, including the recorded OD-26 process-argument exposure and its limitations.
5. Applied migrations SHALL never be edited or silently repaired. A correction requires a new forward-fix migration and the existing review and approval process. Nothing in this supplement authorizes `migration repair`, a reset, or any operation prohibited elsewhere in this specification.
6. This supplement does not change Requirement 23, acceptance criterion 13: privileged account provisioning, including the first Administrator, remains a Dashboard task on the owner's Mac. It does not change the no-production rule, the per-operation approval requirement, or any existing project allowlist restriction.
7. **Proposed, pending the user's separate approval (2026-12-29 CLI v3.8.0 source finding; not yet normative):** (a) The recorded OD-26 input form (`--remote=<url>`) remains the only approved Database_URL input. Supplying the password and role through `PGPASSWORD` and `PGUSER` in the process environment is a candidate that reduces, but does not eliminate, credential exposure; it SHALL NOT be used until the user approves it as a recorded decision. (b) A TLS-verification-weakening setting (`PGSSLMODE`, a URL `sslmode` value, or any equivalent) SHALL NOT be set or suggested, including when the CLI's own error text proposes it. Adding a CA bundle through `PGSSLROOTCERT` to trust a corporate inspection proxy is a trust change and requires a separate approval. (c) No credential-backed command's output SHALL be shown until the redaction requirement in the dated design supplement is met.
8. **Proposed, pending the user's separate approval (second v3.8.0 trace, 2026-12-29; not yet normative):** before any approved use of the `PGUSER`/`PGPASSWORD` method: (a) the URL SHALL name only a hosted nail-up-dev database or pooler host so the CLI's bundled-CA pin applies, with no `sslmode`, `sslrootcert`, `service`, `password` or `user` query parameter; (b) none of `PGSSLMODE`, `PGSSLROOTCERT`, `PGHOST`, `PGPORT`, `PGDATABASE`, `PGSERVICE`, `PGPASSFILE` or `PGPASSWORD`/`PGUSER` SHALL be defined in any project `.env*` file under `supabase/` or the project root, and `PGUSER` and `PGPASSWORD` SHALL both be non-empty in the process before the command (otherwise the CLI falls back to the OS account name and `.pgpass`); (c) the variables SHALL be session-scoped only, never user or machine level; (d) output SHALL be treated as unredacted (failure messages include the username and host) until the redaction gate is met; (e) a TLS validation failure is a stop condition and SHALL NOT be resolved by `PGSSLMODE`, `sslmode` or any verification weakening. These criteria do not claim that environment variables are secret from administrators or endpoint-security software.
9. **Proposed addition, pending the user's separate approval (third v3.8.0 investigation, 2026-12-29; not normative; does not approve any credential-handling method or remote operation):** remote operations SHALL NOT be authorized unless both certificate-chain **and** server-hostname verification are demonstrated for the nail-up-dev host (the CLI's default pinned path validates the chain only, not the hostname), without `sslmode=require`/`prefer`/`allow`/`disable`, `rejectUnauthorized=false`, `NODE_TLS_REJECT_UNAUTHORIZED=0` or any other bypass. Proposed Requirements 7, 8 and 9 remain unapproved.
10. **Proposed addition, pending the user's separate approval (fourth investigation, 2026-12-29; not normative):** the installed CLI executable is a Bun-compiled binary, so TLS evidence SHALL be taken from Bun's `node:tls` behavior and not Node or Go assumptions; before any run, the environment SHALL be confirmed to define neither `SUPABASE_CLI_BINARY_OVERRIDE` nor any `PGSSL*`/`NODE_TLS_*` variable (names only). No later official CLI release corrects hostname verification; this requirement does not approve changing versions.
