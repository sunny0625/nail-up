# Design Document

## Overview

This is the technical design for **Feature Spec 04, "nail-up-supabase-foundation"**. It adds the backend foundation beneath the existing Nail Up site: a PostgreSQL schema managed by migrations, deny-by-default Row Level Security, two Storage buckets with explicit policies, cookie-based Supabase clients that use only the Publishable Key, administrator authorization, a typed repository layer, generated types, and a security test suite.

It does not change any public page. The Spec 03 Data_Access_Layer (`lib/content/*.ts`) keeps its signatures and its in-code Content_Sources. A later spec swaps the sources for repository reads (roadmap item 6).

**Development workflow (user decision, OD-21).** The Supabase Dashboard and the user's personal Supabase account stay on the user's Mac. Development happens on Windows in Kiro IDE. There is no Docker and no local Supabase stack. The one Supabase project this spec may ever touch is **nail-up-dev** (Canada Central, ca-central-1), called Dev_Database. No production project is defined and no production operation is authorized. Every Remote_Operation needs the user's own explicit approval for that one operation, given in the conversation, and Kiro executes the approved operation from Windows. The user verifies the result visually in the Dashboard on the Mac. Kiro never executes a remote operation because a Database_URL happens to be available. A remote reset is never used.

**No secret key on Windows (user decision, OD-23, rejected).** The foundation neither reads nor uses a Supabase secret or service-role key. It provides no privileged client, no guest write path and no upload endpoint. Account provisioning, including the first Administrator, is a manual Dashboard task on the Mac. Any future feature that truly needs a privileged server operation must bring its own reviewed security design and approval gate.

**Status of the security design.** This document describes a design, not a verified system. It is not production-secure until the Security_Test_Suite passes against Dev_Database, the user completes the final security review, and the limits of Dev_Database testing are stated (Requirement 21.18). Open decisions are listed under "Open decisions". Where a decision is open, the design states a recommendation and the task plan blocks dependent work until the user approves it.

**What is verified and what is not.** Supabase CLI behaviour in this document comes from the official CLI reference (v3) read on 2026-12-21 through Kiro's fetch tool. It has not been checked against the installed CLI, because nothing is installed. Every statement about a command is tagged **documented** (the reference says it) or **unverified** (the reference is silent or the behaviour is inferred). The tasks verify against the installed CLI's built-in help before any command is relied on (Requirement 23.6).

### Key decisions

| # | Decision | Reason | Open decision |
|---|---|---|---|
| K1 | Authorization is a table lookup (`admin_users`) inside `private.is_admin()`, never a JWT claim the user can edit. | Revocation takes effect on the next request. Supabase documents that `user_metadata` is user-editable and that JWT claims go stale until refresh. | OD-01 |
| K2 | The database is the authority. RLS and grants deny by default. The proxy, hidden controls and route guards are convenience only. | The user's security rule, and Next.js documents Proxy as unsuitable for full authorization. | none |
| K3 | There are no customer accounts and no guest write path in this spec. No table accepts a write from `anon`, and there is no privileged client. | The user rejected the secret key on Windows (OD-23). A guest write path needs its own reviewed design. | OD-08, OD-22, OD-23 |
| K4 | `lib/content/*.ts` stays the only page-facing data layer. New code sits beneath it in `lib/db/` and `lib/supabase/`. | Avoids a second competing architecture and keeps Spec 03's Supabase-replacement contract. | none |
| K5 | Public reads use a cookie-less Public_Client. | Reading cookies makes a route dynamic. The public pages are static today and must stay so. | none |
| K6 | Pending artwork never changes bucket or visibility. Publication copies a new object into `public-media`. | "Never public merely because it was uploaded" must hold even after approval. | OD-13, OD-19 |
| K7 | Repositories take a client parameter and return a `Result`. They never import a client factory. | Testable without module mocks. | none |
| K8 | Status machines live in a SQL table read by triggers. A TypeScript mirror is checked against it in tests. | One source of truth in the database, with drift caught by a test. | OD-09, OD-13 |
| K9 | Use the Supabase Publishable Key. The user intends to use it. The variable names were approved at G1 (Task 3, OD-05); the corresponding `.env.example` and `tech.md` edits are scheduled for Task 12.1. | Supabase documents the legacy `anon` and `service_role` keys as deprecated in early 2027. | OD-05 |
| K10 | Database tests run in rolled-back transactions through `pg`, using `SET LOCAL ROLE` and simulated JWT claims. | No secret key, no Auth users, no Storage objects and no leftover rows are needed. | OD-24, OD-25 |

## Architecture

### Layering

```mermaid
flowchart TD
  subgraph Browser
    PP[Public pages: Server Components output]
    CC[Client Components: no Supabase imports]
  end
  subgraph Next.js server
    PAGES["app/(public) pages"]
    DAL["lib/content/*.ts: Public_Page_DAL (unchanged)"]
    SRC["lib/content/sources/*: in-code content (unchanged today)"]
    SVC["lib/services/*: business logic (future specs)"]
    REPO["lib/db/*: Repositories + mappers + Result"]
    AUTH["lib/auth/require-admin.ts"]
    FAC["lib/supabase/*: Public and Server client factories"]
    PROXY["proxy.ts: session refresh on /admin and /auth only"]
  end
  subgraph Supabase
    API[Data API / PostgREST]
    AUTHSVC[Supabase Auth]
    DB[(PostgreSQL + RLS)]
    STO[Storage + policies]
  end
  PAGES --> DAL
  DAL --> SRC
  DAL -. future spec .-> REPO
  SVC --> REPO
  SVC --> AUTH
  AUTH --> FAC
  REPO --> FAC
  FAC --> API
  FAC --> AUTHSVC
  API --> DB
  FAC --> STO
  STO --> DB
  PROXY --> AUTHSVC
  PP --> PAGES
```

Dependency rule: arrows point downward only. `lib/content` may later import `lib/db`; `lib/db` never imports `lib/content`, React or `next/*` UI modules. Client Components import nothing from `lib/db`, `lib/supabase` or `lib/auth`.

### Request flows

**Public read (future, after roadmap item 6).** Page → `getServices()` → `listPublishedServices(createPublicClient())` → PostgREST as `anon` → RLS returns published rows → each row parsed by Zod → mapped to the Spec 03 `Service` type. No cookie is read, so the page stays static.

**Admin read or write (future admin spec).** Server Action → `requireAdmin()` → `createServerClient()` (cookie session, role `authenticated`) → repository call → RLS evaluates `private.is_admin()`. A non-admin session gets an empty result or a permission error from the database even if `requireAdmin()` were skipped.

**Public submission (deferred, not designed here).** A guest appointment request, an artwork upload and a contact message all need a write path that the foundation does not provide. See "Deferred capabilities and known gaps".

```mermaid
sequenceDiagram
  participant B as Browser
  participant P as proxy.ts
  participant A as Server Action
  participant R as requireAdmin
  participant S as Supabase Auth
  participant D as Database (RLS)
  B->>P: request /admin/...
  P->>S: getClaims() refreshes cookies
  P-->>B: response with refreshed cookies
  B->>A: invoke action
  A->>R: requireAdmin()
  R->>S: getClaims() verifies token signature
  R->>D: select own row in admin_users
  alt no session
    R-->>A: unauthenticated
  else session, not in registry
    R-->>A: forbidden
  else admin
    R-->>A: AdminContext(userId)
    A->>D: repository call as the user
    D-->>A: rows allowed by RLS
  end
```

### Server and client boundary rules

1. `lib/db/**`, `lib/auth/**` and `lib/services/**` import `server-only`. `lib/supabase/server.ts` also imports it (D10.1-B).
2. No file with `"use client"`, and no module reachable from one, imports any of those paths or any `lib/supabase` module other than a Browser_Client factory if a Consumer_Spec adds one. A test enforces this.
3. Application runtime code reads only `NEXT_PUBLIC_SUPABASE_URL` and the Publishable_Key variable. It reads no secret, no service-role key and no Database_URL. A source-scan test enforces this (Requirements 17.2, 17.11, 17.13).
4. `NEXT_PUBLIC_*` variables are referenced by their literal names, as Next.js inlines only literal references. They are read lazily inside functions, never at module scope.
5. No privileged client exists. A module that needs one belongs to a Consumer_Spec that has passed its own security review.
6. Server Actions and Route Handlers authenticate (`requireAdmin`) and validate with Zod before calling a repository.

## Components and Interfaces

### Repository layout

```
supabase/
  migrations/                 # timestamped, hand-written SQL, one concern per file
  config.toml                 # only if the CLI scaffold is wanted; the only supported configuration file (Requirement 2.22); holds no secret and is not required
lib/
  supabase/
    env.ts                    # Zod parse of the two public variables, lazy
    public.ts                 # createPublicClient()  (publishable key, no cookies)
    server.ts                 # createServerClient()  (publishable key + cookies)
    client.ts                 # createBrowserClient() (only if a Consumer_Spec needs it)
    proxy.ts                  # updateSession(request) used by proxy.ts
  auth/
    require-admin.ts          # requireAdmin(): Result<AdminContext>
  db/
    result.ts                 # Result<T>, ok(), fail(), AppError, AppErrorCode
    errors.ts                 # mapSupabaseError(): AppError
    services.ts  lookbook-items.ts  testimonials.ts  settings.ts
    appointments.ts  availability.ts  blocked-dates.ts
    artwork-submissions.ts  contact-messages.ts  admin-users.ts
    storage.ts                # signed view URL, object removal
    mappers/                  # row <-> Spec 03 domain types
  services/
    status-transitions.ts     # TS mirror of the SQL transition table
    upload-validator.ts       # validateUpload(), buildObjectPath()
  validation/
    db-rows.ts                # Zod row schemas (one per table)
    settings-registry.ts      # known setting keys, value schemas, visibility
  config/
    uploads.ts                # Upload_Size_Limit, Allowed_Image_Types, signed URL TTL
proxy.ts                      # Session_Proxy (project root, beside app/)
types/database.types.ts       # generated; never edited by hand (a temporary placeholder from task 10.1 until task 28.1, D10.1-A)
tests/                        # existing; new Tier 1 unit tests added here
tests/fixtures/
  approved-project-allowlist.ts   # nail-up-dev project ref and host patterns; no secret
tests/supabase/               # Security_Test_Suite (*.supabase.spec.ts), remote; never in npm test; Kiro runs each run only after its own Operation_Approval
tests/supabase/support/       # TLS and allowlist guards, pg transaction helper
vitest.supabase.config.ts     # separate config, node environment
docs/SUPABASE.md              # operating guide (env, first admin, migrations, recovery)
```

There is no `lib/supabase/admin.ts` and no `lib/supabase/env.server.ts`, because the foundation reads no server-only secret. The existing `lib/config`, `lib/validation`, `lib/services` (named in `tech.md`) and `types/` locations are reused. `lib/db/` and `lib/supabase/` are new directories with documented responsibilities.

### Client factories

```ts
// lib/supabase/public.ts: publishable key, no cookies, no session
export function createPublicClient(): SupabaseClient<Database>;

// lib/supabase/server.ts: per-request, cookie-bound, role = anon or authenticated
export async function createServerClient(): Promise<SupabaseClient<Database>>;
```

Each factory builds a new client on every call. Supabase documents that a server client must be created per request because it needs that request's cookies, and the guide warns not to hold one in a module-level variable. Both are typed with the generated `Database` type.

### Session proxy

`proxy.ts` calls `updateSession(request)` from `lib/supabase/proxy.ts`, which follows the current official pattern: build a server client over request cookies, call `supabase.auth.getClaims()` straight after creating it, and return the response object whose `setAll` last wrote cookies and cache headers.

```ts
export const config = { matcher: ["/admin/:path*", "/auth/:path*"] };
```

- The matcher excludes every public path, so public pages, the `/contact` CSP header and static rendering are untouched (Requirement 18.2, 18.5).
- The proxy refreshes sessions only. It does not redirect to a login page in this spec, because `/admin/login` does not exist yet.
- Next.js 16 renamed Middleware to Proxy and documents that Proxy should not be a full authorization solution. The proxy file carries no authorization decision (Requirement 18.4).

### `requireAdmin`

```ts
export type AdminContext = { userId: string; email: string | undefined };
export async function requireAdmin(): Promise<Result<AdminContext>>;
```

1. Create the Server_Client.
2. Call `supabase.auth.getClaims()`. An error or no claims returns `unauthenticated`. `getSession()` is never used for this decision, because it does not revalidate the cookie.
3. Select the caller's own row from `admin_users` through the Server_Client. The registry policy lets a signed-in user read only their own row. No row returns `forbidden`.
4. Return `AdminContext`.

The same denial is enforced independently by RLS, so a missing call cannot expose data.

### Repositories

```ts
export async function listPublishedServices(
  client: SupabaseClient<Database>,
): Promise<Result<readonly ServiceRow[]>>;
export async function listAllServices(client): Promise<Result<readonly ServiceRow[]>>;     // admin session
export async function createService(client, input): Promise<Result<ServiceRow>>;            // admin session
export async function updateService(client, id, patch): Promise<Result<ServiceRow>>;       // admin session
```

- The foundation ships only the functions each table's near-term consumers need. No function creates a guest submission.
- Explicit column lists replace `select('*')`, because `anon` has column-level grants on `settings`.
- Public reads add `.eq('published', true)` in addition to RLS.
- A write uses `.select().single()` or a returned count. RLS rejects an update or delete by returning zero rows with no error. A zero-row result becomes `not_found`, or `forbidden` when the caller is not an Administrator, and never `ok` (Requirement 14.7).
- Each returned row is parsed with the table's Zod row schema. A parse failure becomes `database` with a safe message.

### Result and error model

```ts
export type AppErrorCode =
  | "validation" | "unauthenticated" | "forbidden" | "not_found"
  | "conflict" | "storage" | "database" | "config";
export type AppError = { code: AppErrorCode; message: string; fieldErrors?: Record<string, string[]> };
export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };
```

| Source | Condition | `code` |
|---|---|---|
| Postgres `23514` | check violation | `validation` |
| Postgres `23502`, `22001`, `22P02` | not null, too long, bad text representation | `validation` |
| Postgres `23505` | unique violation | `conflict` |
| Postgres `23503` | foreign key violation | `conflict` |
| Postgres `42501` | insufficient privilege | `forbidden` |
| Trigger exception with the `nailup:invalid_transition` marker | forbidden status change | `conflict` |
| PostgREST `PGRST116` | no row for `.single()` | `not_found` |
| HTTP 401 or an expired or invalid JWT | no valid session | `unauthenticated` |
| Storage client error | upload or sign failure | `storage` |
| Zod failure on input | invalid input | `validation` |
| Missing or malformed environment variable | configuration | `config` |
| Anything else | unknown | `database` |

`message` is always a fixed, user-safe sentence chosen by `code`. Raw Postgres text is never copied into it. `lib/content/*.ts` keeps Spec 03's behaviour of throwing on invalid content. Repositories return Results. The integration spec decides how a failed Result inside `getServices()` becomes the existing thrown error.

## Data Models

All tables are in `public`, have RLS enabled, and are created by hand-written migrations. The `private` schema holds helper objects that the Data API does not expose. SQL below is the design, not a migration. Limits and status names tagged **(proposed)** are not user-confirmed business decisions.

### Entity relationships

```mermaid
erDiagram
  auth_users ||--o| admin_users : "is administrator"
  services ||--o{ appointments : "booked as (restrict)"
  auth_users ||--o{ artwork_submissions : "reviewed_by (set null)"
  auth_users ||--o{ settings : "updated_by (set null)"
  services { uuid id PK  text slug UK  boolean published }
  lookbook_items { uuid id PK  text category  boolean published }
  testimonials { uuid id PK  text authenticity  boolean published }
  appointments { uuid id PK  uuid service_id FK  text status }
  artwork_submissions { uuid id PK  text image_path UK  text status }
  contact_messages { uuid id PK  text status }
  availability { uuid id PK  smallint day_of_week }
  blocked_dates { uuid id PK  date starts_on  date ends_on }
  settings { text key PK  boolean is_public }
  admin_users { uuid user_id PK }
```

`appointments` has no link to `artwork_submissions`, `lookbook_items` or any customer account.

### Shared conventions

- `id uuid primary key default gen_random_uuid()`, except `settings.key` (text) and `admin_users.user_id` (uuid from `auth.users`).
- `created_at timestamptz not null default now()`; `updated_at timestamptz not null default now()` kept current by trigger `private.set_updated_at()`.
- Status and category columns are `text` with a named `check`, not Postgres enums.
- Required free text has `check (length(btrim(col)) > 0)`; public-input text has a maximum length **(proposed bounds, except those mirrored from the Spec 03 ContactFormSchema)**.
- Every foreign key has an explicit `on delete` and a covering index.
- All `private` functions use `set search_path = ''` and schema-qualified names.
- Every migration that creates a table enables RLS, runs `revoke all ... from anon, authenticated`, and adds the explicit grants and policies from the matrix. Supabase documents that new tables in `public` on existing projects receive default grants for `anon`, `authenticated` and `service_role`, so the explicit `revoke` is required.

### `admin_users`

| Column | Type | Constraint |
|---|---|---|
| `user_id` | uuid | PK, references `auth.users(id)` on delete cascade |
| `created_at` | timestamptz | not null, default now() |
| `created_by` | uuid | nullable, references `auth.users(id)` on delete set null |

```sql
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;   -- policies run as the invoking role

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admin_users where user_id = (select auth.uid())) $$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;
```

**Why `usage` is required.** A policy expression runs with the privileges of the invoking role. For `authenticated` to evaluate `(select private.is_admin())`, that role needs `usage` on schema `private` and `execute` on the function. `anon` gets neither, and no policy that applies to `anon` calls the function, because every admin policy is `to authenticated`. Postgres applies only the policies that name the current role. Requirement 11.11 requires a test of exactly this, under simulated `anon` and `authenticated` roles. How the grants and policies interact on the real project is **unverified** until that test passes. `private.status_transitions` and the trigger functions are not granted to API roles.

OD-03 requires TOTP MFA for administrators (G1, task 3). How `aal2` is enforced is not decided. One option adds `(select auth.jwt()->>'aal') = 'aal2'` inside this function; whether `auth.jwt()` inside a `security definer` function observes the caller's `aal` claim is **unverified**. The other option, the documented pattern, is a restrictive `aal2` policy per table; it is the preferred approach to investigate first, is not an approved implementation, and may change migrations 2 to 9 and the RLS matrix. The function above stays as shown until the user records an enforcement decision backed by evidence.

### `services`

| Column | Type | Constraint |
|---|---|---|
| `slug` | text | not null, unique, format `^[a-z0-9][a-z0-9-]{0,63}$` **(proposed)** |
| `title`, `description` | text | not null, non-blank, length bounds **(proposed)** |
| `category` | text | not null, check in the five Spec 03 `ServiceCategory` values |
| `price_cents` | integer | null allowed, `>= 0` |
| `duration_minutes` | integer | null allowed, `> 0` |
| `authenticity` | text | not null, in (`demonstration`, `confirmed`) |
| `published` | boolean | not null default false |
| `published_at` | timestamptz | set by trigger when `published` becomes true |
| `display_order` | integer | not null default 0 |
| `image_path`, `image_alt` | text | null allowed in draft |
| `image_width`, `image_height` | integer | null allowed in draft, `> 0`, null together or present together (OD-07e); the mapper rejects zero, negative, `-0`, fractional, NaN, infinite and out-of-range values and never rounds or rewrites |

Publication check: `published = false or (image_path is not null and image_width is not null and image_height is not null and length(btrim(image_alt)) > 0)`, mirroring the Spec 03 rule that a record image is a content image with alternative text.

`image_path` is an object key in `public-media`. The existing in-code records that point at static `/images/...` concept artwork are not migrated. They stay in code until the integration spec decides how to handle them. `appointments.service_id` is `on delete restrict`, so a service with appointments cannot be deleted; retiring a service means setting `published = false`.

### `lookbook_items`

Same image, publication, `display_order`, `authenticity` (`demonstration`, `confirmed`) and `published_at` columns as `services`, plus `category` (nine Spec 03 values), `alt` (non-blank text, independent of `image_alt` as in the Spec 03 schema) and optional `caption`. There is no foreign key to `artwork_submissions`, so no internal submission identifier is readable by the public.

### `testimonials`

| Column | Type | Constraint |
|---|---|---|
| `quote`, `attribution` | text | not null, non-blank |
| `authenticity` | text | in (`demonstration`, `genuine`) |
| `featured`, `published` | boolean | not null default false |
| `published_at` | timestamptz | set by trigger |
| `client_photo_path`, `client_photo_alt`, `client_photo_width`, `client_photo_height` | text, text, integer, integer | all null or all present; width and height `> 0` (OD-07e) |
| `permission_record_id` | text | null, or matches `^[A-Za-z0-9._-]{1,64}$` |
| `covers_text`, `covers_photograph` | boolean | not null default false |

Checks mirror the Spec 03 `TestimonialSchema`:

- Demonstration: `authenticity <> 'demonstration' or (attribution = 'Demonstration Client' and client_photo_path is null)`.
- Genuine, whatever its `published` value (OD-07b and OD-07c): `authenticity <> 'genuine' or (permission_record_id is not null and covers_text)`.
- Genuine photograph, whatever its `published` value (OD-07b and OD-07c): `not (authenticity = 'genuine' and client_photo_path is not null) or covers_photograph`.

`permission_record_id` is an opaque reference to a consent record kept outside the system, and it is readable on published rows (risk R9). Only an Administrator can write, and there is no public testimonial submission, so publication always follows an explicit Administrator action. There is no separate review state (OD-07a). The `permission_record_id` format `^[A-Za-z0-9._-]{1,64}$` is retained (OD-07d): the mapper returns a `validation` error for a Spec 03-valid identifier outside this format and never rewrites it. The existing Spec 03 validation is unchanged.

### `appointments`

| Column | Type | Constraint |
|---|---|---|
| `service_id` | uuid | not null, FK `services(id)` on delete restrict, indexed |
| `client_name` | text | not null, 1 to 100 after trimming **(proposed)** |
| `client_email` | text | not null, 3 to 254, contains `@` **(proposed)** |
| `client_phone` | text | null, length 7 to 20, digits and `+ - ( ) space` **(proposed)** |
| `client_notes` | text | null, up to 1,000 **(proposed)** |
| `starts_at`, `ends_at` | timestamptz | not null, `ends_at > starts_at` |
| `status` | text | not null default `pending`, in (`pending`, `confirmed`, `completed`, `cancelled`, `no_show`) |
| `confirmed_at` | timestamptz | set by trigger |
| `admin_notes` | text | null, private, up to 2,000 **(proposed)** |

Indexes: `(starts_at)`, `(status, starts_at)`, `(service_id)`.

`ASSUMPTIONS.md` fixes the five statuses and that a booking is never auto-confirmed. It does not fix the transitions. These transitions were decided at G2 (Task 4, OD-09):

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> confirmed
  pending --> cancelled
  confirmed --> completed
  confirmed --> cancelled
  confirmed --> no_show
  completed --> [*]
  cancelled --> [*]
  no_show --> [*]
```

An insert trigger rejects any row whose status is not `pending`, except when the writer is an Administrator. A before-update trigger reads `private.status_transitions` and raises `nailup:invalid_transition` for any status change not listed, and rejects `confirmed` unless `private.is_admin()` is true. Confirmation therefore always runs as the signed-in Administrator.

Same-status updates and terminal rows (OD-09): an update that leaves `status` unchanged is not a transition, has no row in `private.status_transitions`, is not rejected because the (status, status) pair is absent, and `canTransition("appointment", s, s)` stays false. Terminal statuses are final, but a terminal row stays editable apart from `status`, including `admin_notes`. No time-based restriction applies to `completed` or `no_show`.

Retention and deletion (OD-17A, decided at G2 (Task 4): Option 1): no `delete` privilege and no delete policy on `appointments` for any role, including Administrators. Administrator `select`, `insert` and `update` and all validation and transition rules are unchanged. No retention period, automatic cleanup, scheduled deletion, database job, soft-delete column, anonymisation, deletion-history mechanism or application deletion function exists. Before any appointment-creation, booking or appointment-administration feature ships, its separately reviewed and approved Consumer_Spec must define the retention policy and periods, who may delete records and under what conditions, the deletion mechanism and behaviour, any operational-history or audit treatment, privacy-copy changes, and security and authorization controls. This does not authorize a guest booking path or any other deferred capability.

Overlap (OD-10, decided at G2 (Task 4): deferred to the future booking feature): this foundation adds no appointment overlap constraint, no `btree_gist` extension and no related trigger, and it does not prevent overlapping `appointments` rows. It does not assume that Nail Up has exactly one artist or one chair, and it does not decide which statuses (`pending`, `confirmed`, `completed`) occupy a slot. **Mandatory future requirement:** before any appointment-creation or booking feature ships, it must provide database-enforced, concurrency-safe conflict prevention. An application-level pre-check may supplement the database enforcement but cannot replace it. The booking design must first establish the unresolved inputs: artist or resource capacity, slot-holding statuses, pending-hold expiry, interval semantics and any applicable buffers, and only then choose the database constraint. The booking spec also owns slot length and hours.

Client data: the appointment stores the client's name, email and phone directly. There is no `customers` table and no auth link (OD-08). In this spec only an Administrator can create an appointment, because no guest write path exists.

### `availability` and `blocked_dates`

`availability`: `day_of_week smallint check (between 0 and 6)` (0 is Sunday), `start_time time`, `end_time time` with `end_time > start_time`, `is_active boolean default true`, unique `(day_of_week, start_time, end_time)`. Times are local to `America/Toronto`.

`blocked_dates`: `starts_on date`, `ends_on date` (inclusive) with `ends_on >= starts_on`, optional private `reason`.

Relationship to appointments: availability defines when the studio may take bookings, blocked dates remove dates from it, and an appointment is a booking inside what remains. The database does not enforce that an appointment lies inside availability or outside blocked dates. That rule needs buffers, hold rules and hours that are unknown, so the booking spec owns it. No rows are inserted by a migration. Public read of these tables is denied: administrator-only access is the approved decision (OD-12, decided at G2 (Task 4), Option 1). This foundation adds no public SELECT policy, view or function for availability. Any future public availability interface requires a separate booking-feature design and privacy review.

### `artwork_submissions`

| Column | Type | Constraint |
|---|---|---|
| `client_name` | text | not null, 1 to 100 after trimming **(proposed)** |
| `image_path` | text | not null, unique, in the Artwork_Bucket |
| `image_mime_type` | text | in (`image/jpeg`, `image/png`, `image/webp`) |
| `image_size_bytes` | integer | `> 0` and `<= 8388608` (8,388,608 bytes, decided at G3, OD-14(a)) |
| `status` | text | not null default `pending`, in (`pending`, `approved`, `rejected`) (decided at G2, OD-13) |
| `reviewed_by` | uuid | null, FK `auth.users(id)` on delete set null |
| `reviewed_at` | timestamptz | null |

The columns match the `ASSUMPTIONS.md` decision that a submission holds two content fields only, the client name and the image. The original file name is never stored.

Status (OD-13, decided at G2 (Task 4), Option B2): exactly three statuses, `pending` (awaiting Administrator review), `approved` (approved by an Administrator for potential use) and `rejected`, and exactly four permitted transitions: `pending` to `approved`, `pending` to `rejected`, `approved` to `pending` and `rejected` to `pending`. A direct change between `approved` and `rejected`, and any other unlisted change, is rejected. An update that leaves the status unchanged (the three same-status pairs `pending` to `pending`, `approved` to `approved` and `rejected` to `rejected`) is accepted as a no-op: it is not a transition, it has no row in `private.status_transitions`, and it leaves `reviewed_by` and `reviewed_at` unchanged. Only an Administrator can change the status. A before-update trigger enforces the transitions and, on an actual permitted transition only, stamps `reviewed_by` from `auth.uid()` and `reviewed_at` from `now()`, ignoring client-supplied values for them. These two columns describe the latest review action only: reopening a submission to `pending` and reviewing it again overwrites the previous reviewer and timestamp. No review-history table, event log or other audit mechanism is introduced. Column-level `update` is granted only on `status`, `reviewed_by` and `reviewed_at`.

Publication is not a status. `approved` means "the studio has reviewed this and may use it". Publishing is a separate Administrator action that creates a `lookbook_items` row and copies the image into `public-media` as a separate object, leaving the original in `artwork-pending` (K6, OD-19(d), decided at G3). Under the OD-19(d) approved-status clarification, only a submission whose status is `approved` may be explicitly published. This is a documented workflow rule for a future publication workflow that this foundation neither implements nor enforces, and it does not check a submission's status. The `approved` status is a prerequisite for the publication action, not a continuing condition of visibility. Approval does not change any object. Review status never controls public visibility: approving a submission does not publish it or create a `lookbook_items` row, and rejecting it or reopening it to `pending` does not automatically unpublish or delete an existing public `lookbook_items` row or `public-media` object. Withdrawing published artwork is a separate Administrator action: unpublish the `lookbook_items` row (`published` false) and leave the removal of its public Storage object to a future Consumer_Spec: whether and when a `public-media` object is removed after unpublishing or withdrawal is unresolved (OD-17C). There is still no foreign key from `lookbook_items` to `artwork_submissions`. No row can be created by a guest in this spec.

Retention and deletion of rows (OD-17B, decided at G2 (Task 4): Option 1): no `delete` privilege and no delete policy on `artwork_submissions` for any role, including Administrators. The Administrator `select` and the column-restricted `update` stay as specified. No retention period, automatic cleanup, scheduled deletion, database job, soft-delete column, anonymisation, deletion-history mechanism or application deletion function exists. Deleting a row does not delete its Storage object, and deleting an object does not delete its row (see "Storage design"). Before any submission or upload feature ships, its separately reviewed and approved Consumer_Spec must define the retention policy and periods, who may delete submission records and under what conditions, the relationship between row deletion and object deletion, the deletion sequence, consistency guarantees and failure handling, any review-history or audit treatment, privacy-copy changes, and security and authorization controls. OD-13 statuses, transitions and metadata, and the separation of review status from publication, are unchanged. This does not authorize an upload or submission feature.

### `contact_messages`

`name`, `email`, `message` with the Spec 03 `ContactFormSchema` bounds as checks (name 1 to 100, message 10 to 2,000 after trimming, email at most 254). `status` in exactly (`new`, `read`, `archived`), confirmed at G2 (OD-16), default `new`. No IP address or user agent is stored.

No grant to `anon`, and only the administrator policy for `authenticated`. No code path writes to the table in this spec. OD-16 (decided at G2, Option A, permit-only): the table is retained as foundation infrastructure, access stays administrator-only, and `anon` has no privilege. The table's existence does not authorize or implement collection or submission, and it does not commit the business to collecting messages. Any future collection needs a separately reviewed and approved Consumer_Spec covering its submission mechanism, security design, privacy implications, and abuse protection and rate limiting. The table is not replaced by an email-only design, and no email sender is introduced.

Retention and deletion (OD-17, decided at G2 (Task 4): R1): no `delete` privilege and no delete policy on `contact_messages` for any role, including Administrators, and the Administrator `select` and column-restricted `update` on `status` are preserved. No retention period, automatic cleanup, scheduled deletion, database job, soft-delete column (`deleted_at`, `archived_at` or similar), anonymisation, deletion-history mechanism or application deletion function exists, and the OD-16 schema is unchanged. Before any feature collects contact messages, its separately reviewed and approved Consumer_Spec must define the retention policy, who can delete messages and under what conditions, the deletion mechanism and behaviour, any necessary privacy-copy changes, and the relevant security and authorization controls. This does not authorize collection or submission. The Contact_Form on `/contact` and `/privacy` stay unchanged.

### `settings`

| Column | Type | Constraint |
|---|---|---|
| `key` | text | PK, `^[a-z][a-z0-9_.]{0,63}$` **(proposed)** |
| `value` | jsonb | not null |
| `is_public` | boolean | not null default false |
| `description` | text | null, private |
| `updated_at`, `updated_by` | timestamptz, uuid | `updated_by` FK `auth.users` on delete set null |

No row is inserted by a migration. A Zod registry in `lib/validation/settings-registry.ts` lists each known key with its value schema and intended visibility, and a repository write rejects an unknown key or a visibility mismatch. `is_public` defaults to false and only an Administrator can set it. Settings never hold secrets. **OD-15 (recorded at G2, Task 4): Option A.** All settings are private by default and no key is designated public in this foundation. The registry starts empty, with no placeholder or speculative entry, and a future Consumer_Spec registers each public key with its value schema and intended visibility. An Administrator controls `is_public` and keeps exclusive authority to create, modify and delete settings. Existing business facts stay in Business_Config and are not moved into `settings`, and no unconfirmed business information is seeded.

### Private helpers

`private.set_updated_at()`, `private.status_transitions(machine text, from_status text, to_status text, primary key (machine, from_status, to_status))`, the transition triggers, `private.stamp_published_at()`, and `private.is_admin()`.

## RLS and grant policy matrix

Actors: **anon** (Publishable_Key, no user), **auth** (signed in, not in the registry), **admin** (signed in, in the registry). `service_role` bypasses RLS by design and is **not used by this spec**. S = select, I = insert, U = update, D = delete.

| Table | anon | auth (non-admin) | admin |
|---|---|---|---|
| `services` | S published, all columns | S published | S, I, U, D all rows |
| `lookbook_items` | S published, all columns | S published | S, I, U, D all rows |
| `testimonials` | S published, all columns | S published | S, I, U, D all rows |
| `settings` | S public rows, columns `key, value, is_public, updated_at` | S public rows | S, I, U, D all rows |
| `availability` | none | none | S, I, U, D |
| `blocked_dates` | none | none | S, I, U, D |
| `appointments` | none | none | S, I, U (statuses per trigger); no D (OD-17A) |
| `artwork_submissions` | none | none | S; U on `status`, `reviewed_by`, `reviewed_at` only; no D (OD-17B) |
| `contact_messages` | none | none | S; U on `status` only; no D (OD-17, R1) |
| `admin_users` | none | S own row | S all rows |

**Settings note (OD-15):** the `settings` rules above are unchanged, including the public-read policy and the anonymous column grants, which are preserved for future public keys. While the registry is empty and no row has `is_public = true`, `anon` and `auth` read no `settings` row.

`admin` is the same Postgres role as `auth`, so RLS is what separates them. Every `authenticated` policy is either `using (published)` (public tables) or `using ((select private.is_admin()))`.

```sql
create policy "published rows are public" on public.services
  for select to anon, authenticated using (published = true);
create policy "administrators manage services" on public.services
  for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
```

Permissive policies combine with OR, so an Administrator gets the union. No policy contains `auth.uid() is null`. Every `update` policy has both `using` and `with check`.

Consequences for code:

- RLS hides rows from a select without an error and makes a denied update or delete affect zero rows with no error. Repositories must check row counts (Requirement 14.7).
- A column grant means `select('*')` as `anon` fails on `settings`. Repositories list columns.

## Storage design

### Bucket and policy matrix

| | `artwork-pending` | `public-media` |
|---|---|---|
| Visibility | private | public |
| Purpose | Customer submissions, and the retained original after approval | Images that an Administrator has explicitly uploaded or published for the site, including separate copies of explicitly published artwork |
| File size limit | 8 MB, set as 8,388,608 bytes (OD-14(a), decided at G3) | same |
| Allowed MIME types | `image/jpeg`, `image/png`, `image/webp` | same |
| anon: read | denied | download by public URL only; no listing |
| auth (non-admin): read | denied | same as anon |
| anon and auth: write, update, move, delete | denied | denied |
| admin: read and list | allowed (select policy) | allowed |
| admin: upload, replace | no policy; no upload path exists in this spec | allowed (insert and update policies) |
| admin: delete | allowed | allowed |
| Object key | `submissions/{submission_id}/{uuid}.{ext}` | `{area}/{uuid}.{ext}` where area is `services`, `lookbook`, `testimonials` |

**Two buckets (OD-19(f), decided at G3).** The design defines exactly two buckets, `artwork-pending` and `public-media`, and no separate private draft bucket. Bucket names do not represent approval, review or publication status. `artwork_submissions.status` gates the explicit publication action under the OD-19(d) approved-status clarification, a documented workflow rule that this foundation neither implements nor enforces. `lookbook_items.published` determines continuing public visibility, and a later status change does not automatically unpublish an existing public item. Any further bucket needs separate justification, review and explicit approval.

Supabase documents that a public bucket serves any object to anyone who has its path regardless of policies, that file listing still follows policies, and that a signed URL bypasses policy once issued. The design follows from that:

1. Anything in `public-media` is public from the moment it is uploaded. Only Administrators can write there, and object keys use random UUIDs, so images that are not yet intended for public display are unguessable but not private. Nothing derived from a customer submission may enter `public-media` except through the explicit publish action (OD-19).
2. `artwork-pending` is never made public, and no code path moves or re-flags an object when a status changes.
3. An Administrator views a pending image through a signed URL generated with the Administrator's own session and a fixed lifetime of 60 seconds (OD-14(b), decided at G3), held in `SIGNED_URL_TTL_SECONDS`. The URL is never stored. A slow connection or delayed image load can let the URL expire before the image loads. The lifetime is not silently extended, and any change to it is an explicit decision.
4. **No upload path exists.** No browser-reachable role has an `insert` or `update` policy on `artwork-pending`, and the foundation provides no artwork upload endpoint, no function that uploads, and no privileged client. A future upload feature needs its own reviewed security design (see "Deferred capabilities and known gaps").
5. Bucket size and MIME limits are defence in depth. They are checked from declared metadata, so the server's content check (Requirement 16.2) remains the real control once an upload feature exists.

Policy SQL (illustrative):

```sql
create policy "admins read pending artwork" on storage.objects
  for select to authenticated
  using (bucket_id = 'artwork-pending' and (select private.is_admin()));
create policy "admins delete pending artwork" on storage.objects
  for delete to authenticated
  using (bucket_id = 'artwork-pending' and (select private.is_admin()));
create policy "admins manage public media" on storage.objects
  for all to authenticated
  using (bucket_id = 'public-media' and (select private.is_admin()))
  with check (bucket_id = 'public-media' and (select private.is_admin()));
```

**Bucket creation.** Buckets are created by a committed migration using SQL on `storage.buckets` (Supabase documents `insert into storage.buckets` as a supported method). That choice is made because the config-file route needs account authentication, which the workflow excludes. That `file_size_limit` and `allowed_mime_types` can be set in the same insert is **unverified** and is checked first. The Static_Migration_Check allows inserts into `storage.buckets` only, and no other data insert. Deleting Storage objects through SQL against `storage.objects` is avoided: object removal goes through the Storage API so the file and the row stay consistent.

### Upload validation and naming

`validateUpload({ bytes, declaredMimeType, filename })` returns `Result<{ mimeType; extension; sizeBytes }>`:

1. Reject size 0 or above `UPLOAD_SIZE_LIMIT_BYTES` (8,388,608).
2. Detect the real type from leading bytes: JPEG `FF D8 FF`; PNG `89 50 4E 47 0D 0A 1A 0A`; WebP `RIFF` at offset 0 and `WEBP` at offset 8.
3. Reject if the real type is not allowed.
4. Reject if the declared MIME type or the filename extension names a different type than the real one.
5. Return the verified type and the extension derived from it.

`buildArtworkObjectPath(submissionId, extension)` returns `submissions/{submissionId}/{randomUUID}.{extension}`. The client filename is never used. These are pure primitives with no caller in this spec. Decoding, re-encoding and metadata stripping need an image library and raise a privacy question (EXIF location data). They are deliberately deferred (OD-14(c), decided at G3): originals are not modified by an image-processing pipeline in this foundation and no image-processing dependency is added. The deferral is not a finding that EXIF metadata is harmless. A future upload feature must assess and decide image processing and metadata stripping before it is released, accounting for the risk that originals contain location or other sensitive metadata. Administrator-only access to pending images does not remove that risk. Any later decision to add image processing or a dependency needs its own separate approval.

**Retention and deletion of stored images (OD-17C, decided at G2 (Task 4): Option 1).** The Administrator Storage `delete` policies on `artwork-pending` and `public-media` shown above are preserved exactly, with no grant or policy added or removed. They are not approval of a new deletion workflow, retention schedule or automatic cleanup. No retention period is defined for pending, rejected, approved-but-unpublished or published images, and there is no automatic cleanup, scheduled deletion or database job. No new deletion function, ordered deletion procedure or storage-cleanup implementation is authorized. Deleting an `artwork_submissions` row does not delete its Storage object, and deleting a Storage object does not delete its row, so neither operation is coordinated deletion. Objects are removed through the Storage API, never through direct SQL against `storage.objects`. Approval does not delete or move the original, and publishing writes a separate `public-media` copy and preserves the original. **Unresolved future behaviour:** whether and when a `public-media` object is removed after its artwork is unpublished or withdrawn is not decided. Before any upload, artwork administration or publication-withdrawal feature ships, its separately reviewed and approved Consumer_Spec must define the retention policy for each image class, who may delete each object and under what conditions, the coordination between submission metadata and Storage objects, the deletion order, consistency guarantees and partial-failure handling, the unpublish and withdrawal behaviour above, privacy-copy changes, and security and authorization controls. OD-14 and OD-19 are unchanged.

## Authentication and administrator authorization

**Identity.** Administrators are Supabase Auth users. Authority comes from a row in `admin_users`, read by `private.is_admin()`.

| Option | Why not recommended |
|---|---|
| `user_metadata` role claim | Supabase documents it as editable by the user. Never usable for authorization. |
| `app_metadata` role claim | Not user-editable, but it stays in the JWT until refresh, so revocation lags. Needs an Auth hook or admin API call to maintain, and that needs a privileged key. |
| `admin_users` table (recommended) | Revocation is immediate, auditable, and reviewable in SQL. Costs one indexed lookup per policy evaluation, wrapped in `(select ...)` so Postgres can cache it per statement. |

**First administrator (OD-02).** Performed by the owner in the Supabase Dashboard on the Mac, never by Kiro, never from Windows and never by application code: create the Auth user in the Dashboard, then insert one row into `admin_users` from the Dashboard's SQL editor. `anon` and `authenticated` have no write grant on the registry. The steps go in `docs/SUPABASE.md`. Public signups are disabled in the Auth settings of every project. Task 2 documented the official setting label as "Allow new users to sign up". Whether disabling it leaves the Email provider enabled, and whether the first Administrator can still sign in with email and password, is **unverified**, and the owner verifies both in the Dashboard (a pending owner verification, G1, OD-02).

**Sign-in method (OD-04) and MFA (OD-03).** Recorded at G1 (task 3): administrators sign in with email and password combined with required TOTP MFA. Email and password depend on the Email provider staying enabled after public signups are disabled, which the owner has not yet verified (OD-02). The MFA enforcement mechanism is not decided (see `private.is_admin()` above and OD-03). The login UI belongs to the admin spec.

**Session handling.** Cookies via `@supabase/ssr`; refresh in `proxy.ts` limited to `/admin` and `/auth`; identity checks with `getClaims()`. Any response that sets a session cookie must not be cached by a shared cache, so the proxy applies the cache headers `setAll` provides.

**Authenticated non-admin users.** With public signups disabled, none should exist. The design still treats them as untrusted and tests them (Requirement 13).

## Environment-variable design

| Variable | Visibility | Read by | Status |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | `lib/supabase/env.ts` | exists in `.env.example` |
| Publishable_Key variable (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) | public | `lib/supabase/env.ts` | the user intends to use the Publishable Key (K9); the name `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` was **approved at G1 (Task 3, OD-05)**; it replaces `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| `NEXT_PUBLIC_SITE_URL` | public | existing | unchanged |
| `RESEND_API_KEY`, `EMAIL_*` | server-only | later spec | unchanged, not used here |
| `SUPABASE_SERVICE_ROLE_KEY` / any secret key | not used | nothing | the foundation reads it nowhere; G1 (Task 3, OD-05) approved removing the `SUPABASE_SERVICE_ROLE_KEY` placeholder from `.env.example` and `.kiro/steering/tech.md`; the file edits are scheduled for Task 12.1, not Task 3 |

**Operator-only variables (not application environment variables).** These are never read by application runtime code, never placed in any repository file, `.env*` file, `.env.example` or Vercel, and never given a `NEXT_PUBLIC_` form. The names are proposals for the test harness, not features of any tool.

| Variable (proposed name) | Read by | Notes |
|---|---|---|
| Database_URL (`NAILUP_DEV_DATABASE_URL`) | `tests/supabase/support/` inside the Tier 2a test process; the `--remote=` argument of an approved CLI command | Secret. Loaded per approved operation from the user-managed credential file outside the workspace into one process, and removed afterwards. The harness reads it in-process, so it is not on a command line. A CLI command receives it as `--remote=`, an argument exposure accepted only through OD-26. |
| `SUPABASE_DB_PASSWORD` | nothing | **Not used.** The password is part of the Database_URL. It is not loaded, set or added to this design without a separate, documented justification and user approval. |

No approval reminder token is used (OD-26, O2). The explicit, operation-specific approval in the conversation is the authorization control.

**Database_URL handling on Windows (Requirement 25).**

- It contains the database password and can change the whole database. It is more powerful than any API key.
- **Store.** A user-managed credential file outside the repository and outside the workspace, created, populated and relocated by the user only. It holds a single line containing only the `NAILUP_DEV_DATABASE_URL` value. Its exact path is recorded when the user supplies it (O1 open). `.gitignore` is not treated as protection, because it does not stop local processes or agent tools from reading a file.
- **Per-command loading.** An approved command run by Kiro reads the file in its own PowerShell process into the process-scoped `NAILUP_DEV_DATABASE_URL`, runs the approved operation, and removes the variable in the same call. No persisted User-level or Machine-level Windows environment variable is used (Requirements 23.11 and 25.4). The command text references only the file path and the variable, never the value.
- **Argument exposure (accepted only through OD-26).** No script, npm script or wrapper passes it to another program as an argument (Requirement 25.9). The CLI documents the URL form of `--remote` as an argument, and no documented option reads the URL from an environment variable, a file or standard input. When an approved CLI command uses `--remote="$env:NAILUP_DEV_DATABASE_URL"`, PowerShell expands the value before the CLI starts, so the full URL, including the password, is in that CLI process's argument list while it runs and may be visible to administrators and security software on the managed device. The Tier 2a harness reads the value in-process and does not place it on a command line.
- **Mandatory pre-check (every Kiro-run CLI operation, O7).** In the same command and before the CLI starts: parse the URL; abort unless its host exactly equals an Approved_Project_Allowlist host; abort unless the scheme is `postgres` or `postgresql`; abort on `sslmode=disable`; abort if any `PGSSL*` variable is set; abort if `NODE_TLS_REJECT_UNAUTHORIZED` is `0`. It prints only a status word, never the value, and fails closed. TLS verification is never disabled or bypassed.
- **Mandatory output redaction (every Kiro-run CLI operation, O7).** Standard output and standard error pass through a redaction filter before they reach the conversation or any log, replacing at least the full URL, the password, its percent-encoded form and any `user:password@` form. The filter is **not assumed reliable**: its forms and limits are assessed when it is implemented, and it is validated on a separately approved read-only operation before any write operation. Unknown output forms remain a residual risk, handled by password rotation after any suspected exposure (Requirement 22.4).
- It is never written to `.env.example`, any `.env*` file, `supabase/config.toml`, a migration, a document, a test fixture, a commit or Vercel. It has no `NEXT_PUBLIC_` form.
- **No agent inspection.** Kiro never prints, displays, quotes, copies or reports the value, never opens or reads the credential file with an agent tool, and never prints environment variables (Requirement 25.5).
- The harness and every Kiro-run CLI command refuse to print the URL or password, and refuse a host outside the Approved_Project_Allowlist.
- If a Dashboard string is IPv6-only and the Windows network is IPv4-only, the Dashboard's session-mode pooler string is the IPv4-compatible alternative. The official guide recommends a direct connection for migrations and says the shared pooler is IPv4. **Documented:** both strings come from the Dashboard Connect dialog on the Mac, with reserved password characters percent-encoded.

**Personal MacBook — Tier 2a credential handoff (additive; Tier 2a only; no authorization).**

- **Scope and exact invocation.** This procedure is restricted to the user's personal MacBook, Node 24.x, and the separately approved single-file operation against `nail-up-dev`. From the repository root, first select the project runtime with `nvm use` (the `.nvmrc` selector is `24`); this does not change NVM's global default. The user locally supplies the exact `NEXT_PUBLIC_SUPABASE_URL` value and selects the external credential-file path, then invokes `env -u NODE_OPTIONS NEXT_PUBLIC_SUPABASE_URL="<nail-up-dev HTTPS project URL>" node scripts/run-tier2a-mac.mjs "<absolute external credential-file path selected locally>"`. The public URL is only a process-scoped value; the path remains user-controlled. `NODE_OPTIONS` is removed before Node starts because a preload could run before the entrypoint's in-process check; the loader also fails closed if it sees a non-empty `NODE_OPTIONS`. Replace both quoted placeholders locally; neither the path nor credential is to be pasted into Copilot or ChatGPT. The loader invokes only `npm run test:supabase -- tests/supabase/admin-registry.supabase.spec.ts`, with `shell: false`, and does not invoke Supabase CLI directly. This does not amend the Windows PowerShell procedure or OD-26 CLI option (d), and authorizes no other Supabase CLI, migration, SQL, or remote database operation.
- **Credential-file contract and validation.** C13 records the user-managed file outside the repository and workspace as exactly one non-empty ASCII line containing only the raw `NAILUP_DEV_DATABASE_URL` value, with at most one final LF. The loader reads bytes as data; it never sources, evaluates, or treats the file as dotenv or shell code. It rejects BOM, CR, all whitespace, quotes, comments, assignments, blank/additional lines, malformed URL escapes, query/fragment data, and any URL not targeting the allowlisted `nail-up-dev` database host on port 5432 and database `postgres`. The URL must use the documented PostgreSQL scheme and one non-empty username/password pair. The resolved target must be outside the repository and workspace; the opened target must be a regular file owned by the current user, have exactly one hard link, be owner-readable and non-executable, and have no group/other permission bits. The canonical target is opened without following its final symlink, and its descriptor/path identity is checked before reading. Node's built-in filesystem API enforces the POSIX mode and link-count checks but does not expose macOS extended ACL entries. Before any separately approved invocation, the user must locally inspect metadata with macOS `ls -le "<selected file path>"` (this displays mode/owner and ACL metadata, not file contents), confirm the owner is the current user, the mode is owner-only and non-executable, and no ACL entries are present. Stop if the ownership or mode is unsafe or if any ACL entry appears. Do not send the selected path or command output to Copilot or ChatGPT. The Option B assignment-style format belongs to a separate, unapproved CLI mechanism and is not accepted here. The actual file and path have not been inspected; the user must privately confirm the existing file, ACL state, and permissions match this contract. If any condition does not match, stop without displaying or converting the file contents.
- **Process inputs and cleanup.** `NEXT_PUBLIC_SUPABASE_URL` is supplied separately as the process-scoped environment assignment shown above and must be the exact HTTPS project origin for the allowlisted API host. The loader validates it and uses the file value as authoritative even if a different `NAILUP_DEV_DATABASE_URL` was inherited; the inherited value is not passed to the test process. It invokes the absolute `npm` adjacent to the running Node executable, with a constructed PATH and isolated user/global npm config, fixed `/bin/sh` script shell, lifecycle scripts enabled for the required pre-hook, and npm log-file retention disabled. Only that fixed npm lifecycle and its required pre-hook, shell and Vitest children receive the two validated variables. The child environment is built from an explicit minimal set, and excludes `NODE_OPTIONS`, `NODE_TLS_REJECT_UNAUTHORIZED`, all `PGSSL*` values, inherited npm configuration and other inherited secrets. Termination signals are forwarded to npm; if delivery fails, the wrapper attempts `SIGKILL` and keeps the handoff alive until the child closes. The loader wipes mutable input/output buffers and removes the two URL properties from its child-environment object on success, failure, or interruption; JavaScript strings and child-process memory cannot be reliably zeroed, so this is reference/buffer cleanup, not guaranteed secure erasure. Bounded child output is held only in memory and filtered to fixed allowlisted test names, known guard codes, and numeric Vitest summaries; unknown or excessive output is withheld. Since the npm pre-hook runs `check:scan`, its summary may also appear; do not count that alone as Tier 2a success. A successful Tier 2a run should include the filtered `Test Files: 1 passed` and `Tests: 4 passed` summaries, followed by `Tier 2a runner exited with status 0.`; also require the process exit code to be `0`. Treat a failed or missing Tier 2a summary, any nonzero status, or a generic withheld-output diagnostic as non-success. Both Vitest configurations disable dotenv loading.
- **TLS and test boundary.** The loader fails closed if the parent has `NODE_TLS_REJECT_UNAUTHORIZED=0` or any `PGSSL*` variable. It never sets TLS verification off; the child uses Node's default certificate verification and the existing harness still requires explicit PostgreSQL certificate verification and authorized encrypted-socket evidence. The initial `schema_migrations` history query is a read-only precondition before test statements. Synthetic test statements run in rollback transactions; no persistent test writes are intended. This is not a migration apply or a separate SQL operation.
- **User control and approval.** The user selects the external file and performs any future invocation locally, without pasting credentials into Copilot or ChatGPT. The path remains user-controlled under O1. The loader's existence and this documentation do not grant Operation_Approval; execution requires the user's separate, explicit approval for this exact operation.

**Validation.** `lib/supabase/env.ts` parses the two public variables with Zod on first client creation, never at import, so `npm run build` works with no Supabase variables (Requirement 1.4). A failure throws a `ConfigError` naming the variable and never echoing a value.

**`.env.example` and `.env` (user clarification, not independently verified).** An earlier check on 2026-12-21 listed, by name only, non-empty values for `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `RESEND_API_KEY`, `EMAIL_FROM` and `EMAIL_BUSINESS_NOTIFICATION` in `.env.example`. The user has since stated that they copied `.env.example` to `.env` on the Windows development machine, removed the real values from `.env.example`, and keep the actual local values in `.env`, and that `.env.example` was never committed with real credentials. This spec records that statement as the user's statement and has not verified it. What was inspected: only the earlier names-only check of `.env.example` described above, which listed variable names and whether each value was non-empty, and whose values were not read, printed or copied. That check pre-dates the user's statement and has not been repeated. What was not inspected: no value of `.env.example` and no part of `.env` has been read. `.env.example` is the sanitized example file and `.env` is the local environment file holding actual local values. `.env` must stay Git-ignored (the `.gitignore` read earlier in this session lists `.env`, and task 1 records it again), and its values must never be exposed to Kiro, chat, logs, source control or any `NEXT_PUBLIC_` variable. Whether any earlier-populated key needs rotation remains the user's decision (risk R16). The spec tasks never read or copy those values.

**Per environment.** Hosted values for the public variables are set in the Vercel project settings per environment. Which Supabase project Vercel Preview uses versus production is undecided (OD-18), and a Preview deployment must never receive production values.

## Migration, type generation and environments

### Workflow

Migrations are written by hand. `supabase db diff` and `supabase db pull` need Docker, so they are not used. Every migration passes through this review sequence (Requirement 23.4):

1. Kiro writes the SQL file in `supabase/migrations/` and the user reads it. This is local only. For every migration after the first, this step starts only after the previous migration was applied, matched in the history and passed its required tests (see "Migration sequence" below).
2. The Static_Migration_Check and Tier 1 tests pass locally (no network).
3. **Approval A, dry run.** The user approves, in the conversation, the named operation "`db push --dry-run` to nail-up-dev". Kiro runs it from Windows with the mandatory pre-check and output redaction, and reports the redacted output. **Documented:** `--dry-run` prints the migrations that would be applied without applying them. **Unverified:** that it connects to Dev_Database to read the migration history. This is an inference, and the design treats a dry run as a Remote_Operation to stay safe. An approval for the dry run never authorizes the apply.
4. **Approval B, apply.** After reviewing the dry-run output, which must show exactly that one migration, the user approves the named operation "`db push --yes` of migration `<name>` to nail-up-dev". The approval names the exact migration and the `--yes` flag. **Documented:** a push to a hosted database lists what it will do and asks once for confirmation, defaulting to No, and CLI v3 never prompts an AI agent, so a Kiro-run hosted change fails without `--yes`. Kiro runs it with the pre-check and redaction, and reports the migration version and the database objects changed so that the user can verify them in the Dashboard on the Mac.
5. **Approval C, verify.** The user approves "`migration list` against nail-up-dev" (read-only). Kiro runs it with the pre-check and redaction, and reports the redacted output. **Documented:** it lists local migration files next to the target's migration history, compared by timestamp.
6. **Approval D, tests (only where the migration has tests).** The user approves "Tier 2 test run of the named test files against nail-up-dev". Kiro runs the single test command and reports the redacted result. The tests confirm that the history matches the files (Requirement 21.1). **Approval D is not granted by this design and is not covered by Approvals A to C.** A migration is not "verified" for the sequence rule below until its history check matched and its required tests passed.

Kiro runs each of steps 3 to 6 only after that step's own Operation_Approval, and never runs any command because a Database_URL is available. After each apply, the user verifies the reported objects visually in the Dashboard on the Mac. One approval covers one named operation once. Steps 3 to 5 also stay blocked until OD-26 is decided, because the documented URL form is a command-line argument. **Migration sequence (Requirements 2.19 to 2.21).** This is a mandatory lifecycle, one migration at a time, in migration-number order 1 to 9 (as named in `tasks.md`): (1) create migration N; (2) review it; (3) obtain the user's separate Operation_Approval for each remote step; (4) apply it; (5) verify the history and complete its required tests; (6) only then create migration N+1. The file of migration N+1 does not exist in `supabase/migrations/` until step 5 of migration N is complete. The presence of migration N's file, or the completion of an earlier migration-creation task, is not enough. A dry run that shows anything other than the single expected migration stops the procedure, and no workaround applies several migrations together. This also means `db push`, which documents that it covers everything pending, never sees more than one pending migration. Every remote step needs its own Operation_Approval from the user. The task dependency graph lists waves only. It schedules tasks, has no dependency edges, cannot express this lifecycle, and never authorizes creating, reviewing or applying a migration out of sequence. Some tasks sit in earlier waves than this lifecycle allows, so the sequence is enforced by these written rules, by each migration task's `Migration sequence` bullet and by the person or agent running the plan, not by the graph. Migration contents and file names are not changed by this rule.

**What `db push` considers.** **Documented:** a push to a hosted database lists what it will do, and the list covers migrations, custom roles, seed files and vault secrets, not only migration files. It has `--include-roles` and `--include-seed` options and a `--skip-vault` option. To keep the push limited to migrations, this project has no `supabase/seed.sql` and no `supabase/roles.sql`, never uses `--include-seed` or `--include-roles`, and requires the dry-run output to show only the expected migration (Requirements 2.14 and 2.15). A future, separately approved specification may change that restriction. How the CLI treats vault secrets when no `config.toml` exists is **unverified**, so the dry-run output is checked for it.

### Operations table

Status key: **documented** means the CLI v3 reference (read 2026-12-21) says so. **Unverified** means the reference is silent or the behaviour is inferred, so the task verifies it against the installed CLI's `--help` and a first approved read-only run before relying on it.

| Group | Operation | Status |
|---|---|---|
| **A. Local file-only (no network, no Docker, no login)** | `supabase migration new <name>` creates a local migration file | documented |
| | `supabase init` scaffolds `supabase/` | unverified (not read this session); optional, because `migration new` creates the migrations folder |
| | Static_Migration_Check, Tier 1 Vitest, `next build`, `supabase --help` | local; no Remote_Operation |
| **B. Remote with a database URL (each needs its own Operation_Approval; Kiro runs it under the OD-26 record with the mandatory pre-check and redaction; `migration repair` is NOT PERMITTED; every CLI row is blocked until OD-26 is recorded, because the URL is a command-line argument)** | `supabase db push --remote=<url> --dry-run` and `supabase db push --remote=<url>` | documented that `--remote` accepts a database URL; confirmation prompt defaults to No; it also covers roles, seed files and vault secrets; whether it contacts the Management API or needs Docker is **unverified** (the reference lists no Docker need for push) |
| | `supabase migration list --remote=<url>` (read-only) | documented; URL must be escaped per RFC 3986 |
| | `supabase migration repair --remote=<url>` (changes history; separate approval) | documented; asks for confirmation on a hosted database |
| | `supabase db query --remote=<url> --read-only` | documented; skips confirmation on a hosted database; read-only transaction |
| | `supabase db advisors --remote=<url>` | documented; read-only security and performance advice; planned for deprecation |
| | `supabase gen types --remote=<url>` | documented flag only. Automated use is **blocked** (see Type generation). Whether it needs Docker, and which TypeScript form the installed version accepts, are **unverified** |
| | `pg` connection for the Security_Test_Suite | not a CLI feature; the URL stays in-process and not on a command line; needs OD-24 install approval |
| **C. Genuinely need Docker (not part of this workflow)** | `supabase start`, `status`, `stop`, local `db reset`, `db diff`, `db pull`, the database step of `supabase pull`, `db dump`, `supabase test db`, declarative schema `generate` and `sync` | documented (shadow databases or containers) |
| **D. Need Supabase account or Management API authentication (not used)** | `supabase login`, `supabase link`, `--remote=<project ref or branch>`, `--project-ref`, config and function pulls, bucket seeding from `config.toml` | documented |
| **E. Manual Dashboard work on the Mac** | Create the first Auth user; insert the first `admin_users` row in the SQL editor; disable public signups; enable TOTP MFA (required by OD-03); read keys; read the connection string; reset the database password; inspect and restore backups | the owner's task, never Kiro's |

The deprecated `--db-url` form is not used. **Documented:** it still works in v3 and is removed in v4.

**Never used:** `db reset --remote` or any remote reset, remote schema drops, truncates or whole-table deletes. **Documented:** `db reset --remote` drops every user schema on the target.

### Type generation

**Automated type generation and drift checking are blocked.** The investigation used only the CLI reference read on 2026-12-21. No command was run and no request was made.

| Mechanism | Classification |
|---|---|
| `supabase gen types` with `--remote=<url>` | **Documented** flag. The URL is a command-line argument, so the password would appear in the process argument list. |
| Reading the URL from an environment variable, a file or standard input | **Not found in the reference. Unsupported.** No such CLI feature is assumed. |
| A Node wrapper, a spawn without a shell, or shell expansion | **Does not solve the problem.** The expanded value still reaches the child process as an argument. A script or reusable wrapper is not authorized. Shell expansion in a Kiro-typed, individually approved command is authorized only where the OD-26 record accepts that argument exposure, with the mandatory pre-check and redaction. |
| `--password` | Documented for the linked-project form. The reference says it is **not used for a database URL**. |
| Linked-project or project-reference forms, and `SUPABASE_DB_PASSWORD` | Need `supabase link` or account authentication. **Not used.** |
| Generate the TypeScript types in the Dashboard on the Mac and give the file to the project | Possible, **unverified**, and not chosen. It needs the user's separate approval. |

**Drift policy (Requirement 20.7).** Once the user records an OD-26 decision that approves a mechanism, a drift check is mandatory, because tasks 30.1 onward depend on the committed file matching the schema. The check is defined for the approved mechanism only, and the design does not choose it. With a CLI generation, the freshly generated output is compared with the committed file. With a Dashboard download, the downloaded file is compared with the committed file, and who downloaded it, when and from which project is recorded. CLI and Dashboard output are not assumed identical. A Dashboard download is a manual owner action, and is not a Remote_Operation under the glossary. The comparison is deterministic (a documented byte or normalized-text comparison, chosen with the mechanism). A positive control (an unchanged file passes) and a negative control (an altered Scratch_Fixture copy in a temporary location is detected) are both required, and the check never touches the committed file or application source (Requirements 20.8 to 20.10).

Until OD-26 has a recorded decision that names the mechanism for obtaining the types (see "OD-26 option consequences"), the repository has no `db:types` and no `db:types:check` script, and tasks 28.1 and 28.2 are blocked. A mechanism that places the credential in a command-line argument is possible only if the record explicitly accepts that exposure, and never as a script or wrapper. Docker is not a fallback. The placeholder `Database` type from task 10.1 stays in place meanwhile, and every task that needs the generated file waits (tasks 30.1 onward).

### Recovery

- Applied migrations are never edited. A faulty migration is corrected by a **new forward-fix migration**, which passes the same review sequence.
- Migration history problems (a file and a history entry out of step) are handled with `migration repair` only after a separate approval, because it changes the history table.
- Before any migration with a Restricted_Statement, the user checks the Dashboard backup options on the Mac. This design promises no automatic rollback and no point-in-time recovery, because the available backups depend on the project's plan, which this spec does not know. `supabase db dump` needs Docker and is not used.
- If Dev_Database is damaged beyond a forward fix, the owner decides on the Mac whether to restore a Dashboard backup or recreate the project and re-apply the migrations in order. That is a manual owner action.
- Dev_Database holds no real customer data, which limits the harm of any failure. This assumption is recorded (A5).

### Destructive statements

A Restricted_Statement is one of: `drop table`, `drop column`, `drop schema`, `truncate`, `delete from`, `update` on existing rows, `alter column ... type`, `drop policy`, `drop constraint`, `drop trigger`, `drop function`. The first group is data-destroying and is never allowed in this spec's migrations (Requirement 2.6). The `drop policy`, `drop constraint`, `drop trigger` and `drop function` group is allowed only for forward fixes, only with an Approved_Marker comment `-- nailup:approved-restricted: <reference>`, and only after the user has approved that statement separately from approving the push. The Static_Migration_Check rejects an unmarked occurrence.

### TLS precondition

`NODE_TLS_REJECT_UNAUTHORIZED=0` was found in the Windows User environment on 2026-12-21. It disables certificate verification for every Node.js HTTPS call, including `npm install`, `fetch`, supabase-js, `pg` (if its SSL options inherit it; **unverified**) and `next dev`. The Go-based Supabase CLI binary does not read that variable (**unverified** in this spec; stated from general knowledge). The user will remove the variable and restart Kiro separately or, because the laptop is managed and the persisted variable cannot be changed, use the approved process-scoped launch described below. Until the reading is not `0`:

- Every Node.js Remote_Operation, every dependency installation and every package version check aborts if the variable equals `0` (Requirement 23.10). The test harness checks it before connecting. Tasks check it before `npm install`.
- The variable is never set to `0` for any operation, and Kiro never changes the user's environment.
- Package versions are not recorded in this spec. The versions seen earlier were obtained while the variable was set, so they are discarded and re-verified after the precondition passes.
- **Every `pg` connection verifies the server certificate (Requirement 24.13).** The tests never set `rejectUnauthorized: false`, never use `sslmode=disable` or any other option that disables certificate validation, and never assign `NODE_TLS_REJECT_UNAUTHORIZED`. Because a source scan cannot read the operator's Database_URL, the harness also validates the supplied URL at runtime before any connection and fails closed (pre-connection guards 5 and 6 of the Tier 2 guards, URL parsing and TLS-configuration validation, with the `PGSSL*` rejection at guard 3, Requirement 24.16). If Node cannot verify the Supabase certificate chain with the system certificates, the tests stop. The proposed remedy is a CA certificate file that the user downloads from the Dashboard on the Mac and the test passes to `pg` as the trusted CA. That remedy is **unverified**: whether Supabase offers such a file for this project, and whether `pg` accepts it as documented, must be confirmed before use. A Tier 1 scan fails on any disabled verification (Requirement 24.14).

**Approved managed-laptop workaround (G5 Part A, method only).** The persisted User-level variable cannot be changed on the user's managed Wipro laptop. The user approved launching Kiro from a fresh, ordinary, non-administrator PowerShell process in which the variable has been removed from that process environment only. Persisted User-level and Machine-level settings, the registry and corporate policies are not touched, no certificate or proxy setting is changed, and normal Node.js TLS certificate verification stays enabled. After the restart, Kiro reads only that one variable at process scope and records only whether it is `0`. The launching terminal never holds the Database_URL: Kiro's launching terminal never holds the credential, which is loaded per approved command only, from the user-managed credential file outside the workspace. The security requirement is unchanged: every dependency installation, package version check and Node.js Remote_Operation still aborts while the variable reads `0` (Requirement 23.10), and the test harness checks it again before connecting. If Kiro cannot be launched with the sanitised environment, if the laptop's policy prevents it, or if certificate verification fails, the work stops and the blocker is reported. No TLS bypass is used. This approves the method only and does not mean the precondition has passed. A corporate TLS-inspecting proxy could make certificate verification fail once the variable is absent (**unverified**, not tested); that case also stops the work.

## Error handling

- **Validation**: Zod at every entry point returns `validation` with field errors. The database checks are a second layer.
- **Authorization**: `unauthenticated` for no valid session, `forbidden` for a valid non-admin session or a denied write.
- **Not found and silent denial**: a zero-row write is never success.
- **Conflict**: unique, foreign-key and status-transition failures.
- **Storage**: sign and remove failures return `storage`.
- **Configuration**: missing or malformed variables throw `ConfigError` at first use, naming the variable only.
- **Logging**: never keys, tokens, cookies, request bodies, row contents, the Database_URL or its password.
- **User-facing text**: fixed sentences per code in Canadian English. Raw database text never reaches a user.

## Testing strategy

Two tiers. Tier 1 needs no network. Tier 2 touches only Dev_Database and is run by Kiro only after an Operation_Approval naming that run, as required by Requirement 21.15. The current Tier 2 harness scope is Tier 2a; Tier 2b is deferred.

**Tier 1, `npm test` (Vitest, jsdom config, no network, no Database_URL).**

- Static_Migration_Check: parses `supabase/migrations/*.sql` as text and checks naming, header comment, RLS enabled for each created `public` table, explicit `to` roles, no `auth.uid() is null`, `(select ...)` wrapping, no `user_metadata`, no data inserts (except `storage.buckets` and the one narrow `private.status_transitions` exception: an `insert into private.status_transitions (machine, from_status, to_status)` with a plain `values` list only, where migration 5 inserts only the five OD-09 `appointment` rows `pending→confirmed`, `pending→cancelled`, `confirmed→completed`, `confirmed→cancelled` and `confirmed→no_show`, migration 6 inserts only the four OD-13 `artwork` rows `pending→approved`, `pending→rejected`, `approved→pending` and `rejected→pending`, and the combined rows of all migrations equal that approved set of nine exactly, with no duplicate, missing, extra or same-status row and no `select`, `on conflict`, other column or other table; every other `insert into` fails), no data-destroying Restricted_Statement, and an Approved_Marker on each allowed restricted statement.
- Unit tests: environment validation, error mapping, `requireAdmin` with a fake client, repository row parsing, zero-row handling, mappers, settings registry, transition tables, upload validator, object naming, proxy matcher and `updateSession` with a mocked client, and the TLS and allowlist guard functions.
- **`server-only` in Vitest.** The `server-only` package throws when imported outside a server bundle, so a test that imports a module with `import "server-only"` must begin with `vi.mock("server-only", () => ({}))`. Each such test file carries the mock. `vitest.config.ts` and `tests/setup.ts` are not changed. (This behaviour of the package is stated from general knowledge and is confirmed by the first test that imports such a module.)
- Source-scan tests: no module reads a secret or the Database_URL, no client-component import of Supabase modules, `server-only` marker, no `getSession` in authorization code, no console logging in `lib/db` or `lib/supabase`, `.env.example` placeholders only, no contact or upload write code paths, no disabled TLS verification in `tests/`, `scripts/`, `lib/` or `proxy.ts` (Requirement 24.14), no `COMMIT`, `TRUNCATE`, `DROP` or autocommit in `tests/supabase/` (Requirement 24.12), and no `any` in `lib/db` without a justifying comment (Requirement 20.6). The scan for forbidden commands (`supabase login`, `supabase link`, `db reset`, `docker`) reads only the `scripts` of `package.json` and executable command snippets such as shell code fences in task and operating documents, and it ignores explanatory prose that names them as prohibited.
- **Seed and roles scan (Requirements 2.14 to 2.18 and 2.22).** The shared scan fails if `supabase/seed.sql` or `supabase/roles.sql` exists, or if `supabase/config.toml` exists and holds an active seed configuration. Active means a `[db.seed]` section header, a dotted key beginning `db.seed` (for example `db.seed.enabled`), or an inline table assigned to `seed` under `[db]` or to `db` at the top level. Text after `#` is a comment and is not active. The scan also fails on `--include-seed` or `--include-roles` in a `package.json` script entry or an executable command snippet, and ignores explanatory prose. The detection is a line-oriented text check, with no claim of full TOML coverage. A form it cannot reliably detect (for example a multi-line inline table) is recorded as a limitation, and a verified TOML parsing approach must then be identified and approved before the scan is called complete (Requirement 2.18). Its tests use a Scratch_Fixture for each case. The scan reads only those paths, plus the names and entry types (never the contents) of the entries directly inside `supabase/` for the configuration-file rule, and no environment or credential-bearing file. It sits in the same task as the other source scans (task 14.1), and the `--include-seed` and `--include-roles` ban stays in the RMAP. **Configuration-file rule (Requirement 2.22).** Only a regular, readable `supabase/config.toml` is supported, and its seed check is the line-oriented check above. The scan takes its file-system access as an input that reports the existence and type of a path, the names and types of a directory's entries, and the text of a file, so that tests can represent every entry type in memory. The real run backs that input with Node's built-in file-system functions, using link-aware lookups (an `lstat`-style type lookup and a directory listing that returns entry types), never a lookup that follows symbolic links, so a symbolic link is seen as a link and not as its target. That Node behaviour, and how Windows junctions are reported, are stated from general knowledge and are **unverified** in this repository, and the first test that exercises the real backing confirms them. `supabase` is concluded absent only when the link-aware lookup reports that the path does not exist. Any other outcome, including an error, fails, and a dangling symbolic link is not absent. The scan fails, naming the path and the reason and printing no contents, when `supabase` exists but is not a directory (a symbolic link counts as not a directory, whether or not it resolves); when `supabase/` exists but its entries cannot be listed; when any other direct entry has a name that begins with `config.` (compared without regard to letter case and not exactly `config.toml`), whatever its type, including `config.json`, `config.jsonc`, `config.toml.bak`, `Config.toml`, a symbolic link and a directory with such a name; when `config.toml` exists together with any such entry; when `config.toml` is not a regular file (a directory, a symbolic link, whether or not it resolves, or another type); when `config.toml` cannot be read as text; and when an entry's type cannot be determined as a regular file or a directory. A missing `supabase/` directory, or one with no `config.*` entry, passes. The scan does not require either to exist. The scan does not validate TOML syntax. A readable `config.toml` that is syntactically malformed is not rejected for that reason, which is the limitation of Requirement 2.18. JSONC is not supported. A CLI v3 `supabase init` creates `config.jsonc` (documented in the Task 2 Verification Log), which this scan rejects, and this plan never runs `init`. Another format needs a verified parsing approach approved by the user.
- Property-based tests with fast-check 4.11.0, at least 100 runs each (Properties 4 to 13, and the TypeScript side of 1 and 2).

**Tier 2a, `npm run test:supabase` (Vitest node config and `pg`, no Docker).** Kiro runs it only after an Operation_Approval naming that run. `vitest.supabase.config.ts` includes `tests/supabase/**/*.supabase.spec.ts` except the reserved future Tier 2b file `tests/supabase/repositories.supabase.spec.ts`, and sets serial execution. The default config does not match that suffix, so `npm test` skips it. This command does not run Data API tests; those remain deferred Tier 2b work.

**Script arrangement (Requirements 24.12 and 24.17).** The Tier 1 scan lives in one shared module, and no script calls another test script. The planned arrangement, to be written in task 17.1 and not applied now:

| Entry | What it does | Calls another test script? |
|---|---|---|
| `npm test` (the existing script) | Runs the default Vitest set. The scan module is included there as a test, so the scan runs on every `npm test`. | No |
| A scan-only script (for example `check:scan`) | Runs only the scan test file with Vitest. | No |
| The Supabase test script | Runs the Supabase Vitest config. | No |
| An npm `pre` hook for the Supabase test script (for example `pretest:supabase`) | Runs the scan-only script first. It is an **additional safeguard, not the security boundary**: npm can be run with `--ignore-scripts`, and the hook's behaviour is an implementation-time verification item. | Calls the scan-only script only |
| The Supabase suite's global setup | Imports the same scan module and runs it in-process before any guard that can open a connection. It aborts on any violation. This is the boundary that does not depend on the npm hook. Vitest `globalSetup` behaviour (that it runs once before the test files in the main process and that an error it throws stops the run) has **not been verified in this spec**. It is an implementation-time verification item against the installed Vitest version and the actual configuration. | No |

Intended behaviour per invocation path (Requirements 24.12, 24.17):

| Invocation | What runs the scan | If it fails |
|---|---|---|
| `npm test` | The scan is one of the default Vitest tests. | The run fails. `npm test` opens no connection to Supabase in any case. |
| `npm run test:supabase` | The `pre` hook (safeguard) and then the global setup (boundary). | The hook stops the run if it runs. If the hook is skipped, the global setup still aborts before any connection. |
| Direct Vitest with the Supabase configuration | The global setup only. | The run aborts before any connection. |

No script invokes `npm test` or the Supabase test script, so there is no script cycle, and the scripts are non-recursive. The mandatory scan never depends on the npm hook alone. The script entries `check:scan`, `pretest:supabase` and `test:supabase` are proposed here, with the purpose and relationship above, for G4 **Approval 3** (task 6). Documenting them is not approval. Approval 3 was not granted by this document; the user granted it separately on 2026-12-29 for exactly these three entries (recorded in Task 6 of `tasks.md`). It authorizes adding them in Task 17.1 only, not running them or any remote operation, and none is added before Task 17.1. Approval 3 covers these three entries only, not any other script, dependency or configuration change.

**Exact command definitions for G4 Approval 3 (approved by the user on 2026-12-29, text unchanged; not yet added to `package.json`):**

```json
{
  "check:scan": "vitest run tests/supabase-boundaries.test.ts -t \"Tier_1_Scan over the real workspace\"",
  "pretest:supabase": "npm run check:scan",
  "test:supabase": "vitest run --config vitest.supabase.config.ts"
}
```

`check:scan` selects only the real-workspace scan suite from the existing boundary test file; it does not depend on a plain-Node TypeScript runner. Its test-name filter must be verified against the installed Vitest CLI when implemented. The global setup remains the security boundary: it runs the shared Tier_1_Scan in-process before workers start, including for direct Vitest invocation and when npm hooks are skipped. `pretest:supabase` is only an additional safeguard. None of the definitions passes a Database_URL or invokes `npm test`, and the existing scripts remain unchanged.

**Local-only acceptance of the scan gate and the Tier 2a guards (task 17.1), a Local_Safety_Test (Requirement 24.21 and the Tier 2a sentence of 24.24).** The remote runner is never started to test itself. The procedure is a one-time local acceptance run, recorded in the task notes. It is not part of `npm test`, the default Vitest suite, any script entry, any script that starts the remote Supabase runner, or any remote setup or global setup. It runs once from a throwaway test file and a throwaway Vitest configuration in a temporary directory outside the repository, started with `vitest run`, `--root` and `--config` pointing at that directory (node environment, no `globalSetup`, no `setupFiles`, never `vitest.config.ts` or `vitest.supabase.config.ts`, and no `package.json` script). Both files are removed afterwards. It imports the shared gate function and the Tier 2a guard functions and injects everything: a Scratch_Fixture as the scan input, an explicit environment snapshot (it reads no real environment value, so a Database_URL in the real environment cannot affect it), and a fake client whose connect function is a spy. It never imports `pg`, and never starts `npm run test:supabase`, Vitest with the Supabase configuration, or the real runner with `--ignore-scripts`. Each Tier 2a case must be rejected before the spy's connect function is called, with no network request: (a) a violating Scratch_Fixture aborts at the gate; (b) the pre-hook-skipped case is shown by calling the gate directly with no hook involved, so the gate does not depend on the pre-hook; (c) the direct-Vitest case is shown by reading `vitest.supabase.config.ts` as data and checking that its setup entry calls the same gate function first; (d) with the scan forced to report success and a well-formed fake Database_URL in the injected snapshot whose host does not match the fixture allowlist, the guard rejects; and (e) with the scan forced to report success and the Database_URL missing, the Tier 2a guard rejects. No approval token exists (O2), so no token case is tested. Cases (d) and (e) show that the Tier 2a guard fails closed on its own. **Not claimed:** the end-to-end behaviour of the real runner under direct invocation or `--ignore-scripts`, and of Vitest `globalSetup`, is not verified by this procedure. It is recorded as unverified until Kiro runs the Tier 2a Supabase test command under an Operation_Approval that names that run. **Authorization:** the procedure is not a Remote_Operation and not a Security_Test_Suite run, so it needs no Operation_Approval and Kiro may run it under the go-ahead of task 17.1. Remote Supabase testing is different: every run is a Remote_Operation that Kiro starts only after its own explicit, operation-specific Operation_Approval in the conversation, never because a credential is available; Kiro reports the redacted result, and the user verifies the reported objects in the Dashboard on the Mac. The permanent Tier 2a guard tests of task 17.2 are pure-function tests with a fake client in the default Vitest suite and never start the runner.

**Direct `pg` access (Requirement 24.18).** Only `tests/supabase/support/db.ts` (the designated database-test helper) may import `pg` or construct a connection. Other test files use the helper's transaction interface. The Tier_1_Scan checks that no other file under `tests/` imports `pg`, constructs a `Client` or `Pool`, or opens a connection. This is a source-level check, and a test that builds its connection in some indirect way would escape it, so code review of `tests/supabase/` remains part of the security review. Any exception must be documented, named by exact path and approved first.

**Tier 2a environment boundary (Requirement 24.25).** `tests/supabase/support/environment.ts` is the only Tier 2a harness module that reads the real process environment. It returns a typed snapshot containing the values of `NAILUP_DEV_DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `NODE_TLS_REJECT_UNAUTHORIZED`, plus only the names of variables beginning with `PGSSL` (prefix check case-insensitive). It reads the three values by literal name and obtains names with one `Object.keys(process.env)` expression; it never copies or returns values obtained by enumeration. `NEXT_PUBLIC_SUPABASE_URL` is supplied per command alongside the Database_URL; the allowlist remains an independent host reference. The global setup takes its own snapshot, runs the scan and pre-connection checks before workers start, and does not mutate `process.env`. Each worker obtains its own snapshot through the boundary; `db.ts` repeats the snapshot-driven environment guards before connecting, but does not rerun the workspace scan. The guards and gate are pure snapshot-driven functions. No Database_URL is passed through `provide`, `inject`, `test.env`, a file or a command-line argument. The Local_Safety_Test injects a snapshot and does not call the real-environment reader.

The scanner's sole `secret-env-read` exception is the literal `NAILUP_DEV_DATABASE_URL` read at the exact normalized path `tests/supabase/support/environment.ts`, compared by exact equality inside that detector's `find`; no whole-file or other detector exemption is permitted. The `harness-env-access` detector rejects environment access within `tests/supabase/`, `vitest.supabase.config.ts` and `tests/fixtures/approved-project-allowlist.ts`, except for the three literal reads and one name-only enumeration in the boundary. It rejects unresolved, computed, destructured, aliased and spread access, `import.meta.env`, and imports or requires of `process` or `node:process`. The exception for `Object.keys(process.env)` is checked from the exact source expression and location, not by allowing `name: null` generally. The detector and tests are lexical; they cannot prove the absence of every indirect or obfuscated access form. Regression tests, including lookalike paths, other variable names and unaffected detectors, are defined in Task 14.2.

**Tier 2b deferral (2026-12-28).** The Tier 2b guard list and Data API checks below are retained as future requirements; they are not implemented, run or counted as covered by Tasks 17.1 or 17.2. The earlier Local_Safety_Test case (f), its Tier 2b guard assertion, and the associated claim that all guards are covered are superseded; no Tier 2b case is run under Task 17.1. No Tier 2b configuration or script is created by the current plan. O8's Tier 2b script approval and O9's Tier 2b loading decision are deferred to a later, separately approved task. Any future Tier 2b Test_Run must first resolve Requirement 21.1 without making the Database_URL available to its process.

**Scanner self-match (Requirement 24.14).** The scan fails on the prohibited TLS forms in `tests/`, `scripts/`, `lib/` and `proxy.ts` with no file or directory excluded. Three kinds of text could match the scan: the negative inputs of the tests, the detector patterns inside `tests/support/tier1-scan.ts`, and the guard code under `tests/supabase/support/`. All three are built at run time from harmless fragments (for example by joining parts so that the full prohibited text, such as an insecure-mode option, a verification-disabling flag, an identity-check override, a `pg` import, a connection constructor, a credential-bearing `postgres://` or `postgresql://` URL or a secret-key read from `process.env`, never appears as a literal in any source file; Requirement 24.23). Tests of the guards use an injected fake client and do not import `pg`. The only file permitted to import `pg` is `tests/supabase/support/db.ts` (Requirement 24.18), and that is part of the rule, not a scan exclusion. Three tests keep this honest: the scan passes over its own source and over `tests/supabase/support/`; each detector still detects a genuine violation supplied as a Scratch_Fixture in a scanned location; and a detector that has become empty is itself a failure. **Residual risk:** a text scan cannot see a violation that is itself built at run time, and fragment-built detectors are harder to read, so code review of those files stays part of the security review. If a narrow exclusion ever proves unavoidable, it is presented to the user separately with its exact path, rationale, residual risk and proving test, and it does not exist until the user approves it. No exclusion is proposed or approved here.

**Pre-connection guards** (Requirements 21.19, 21.20, 23.10, 24.12, 24.16, 24.22, 25.7; Property 13). All seven must pass, in this order, before any connection is created. A failure or a missing input aborts (fail closed). The connection (step 8) and the post-connection verification (steps 9 and 10) follow the list and are not pre-connection guards.

1. Run the shared Tier 1 scan in-process and abort on any violation.
2. Abort if `NODE_TLS_REJECT_UNAUTHORIZED` is `0`.
3. **Reject `PGSSL*` (Requirement 24.16).** Abort if any environment variable whose name begins with `PGSSL` is set. This blanket rule is a deliberately conservative policy that avoids unknown environment-based TLS overrides. It does not claim that every such variable is insecure, and it is not weakened without an explicit user decision.
4. Abort unless the Approved_Project_Allowlist fixture is present, well formed, non-empty and has a nail-up-dev entry. No approval reminder token is used (OD-26, O2). The explicit, operation-specific approval in the conversation is the authorization control. The allowlist fixture holds the project reference supplied by the user at gate G5. It is not invented here.
5. **Parse the supplied Database_URL before any client is created (Requirements 24.16, 24.20).** Abort if it is missing or cannot be parsed as a PostgreSQL connection URL (a missing URL aborts here whatever the scan reported). Then abort unless the Database_URL host and the Supabase URL host each match an allowlist entry for nail-up-dev exactly. The host match sits here, and not in step 4, only because it needs the parsed host.
6. **Validate the TLS configuration (Requirements 24.13, 24.16, 24.20).** (a) Abort if the URL names an explicitly disabled TLS mode (for example `sslmode=disable`, a libpq-documented value). (b) Abort if it carries any TLS-related option that is not on the verified list. (c) Abort if the effective TLS configuration cannot be established. (d) Build the harness's own explicit TLS options, which verify the certificate chain and the hostname with nothing weakened, and apply them without altering the supplied URL. This is the one step that constructs them (Requirement 24.22, step 6). The **verified list is empty until the implementation-time review of the installed `pg` version confirms its behaviour**. The harness never silently replaces or weakens the supplied TLS configuration, because that would hide an insecure setting. Its own explicit options must verify the certificate chain and the hostname, with no `rejectUnauthorized: false` and no `checkServerIdentity` override that disables or weakens hostname verification. **Implementation-time verification items (unverified here, nothing assumed):** how `pg` and its connection-string parser parse the URL; how TLS options in the URL and in explicit options take precedence; which options verify the certificate chain; how hostname verification is done and what weakens it; whether a value such as `no-verify` or `require` exists or what it does; whether `PGSSL*` variables are read; and which post-connect inspection the client supports. Until they are verified, anything outside "no TLS-related option in the URL" fails closed. The URL and its credentials are never logged or printed.
7. **Remaining pre-connection checks; fail closed.** If the allowlist fixture is absent, empty, malformed, unreadable or has no entry for nail-up-dev, or if either host is missing, malformed or different from an entry, the guard aborts. There is no default entry, no fallback, no wildcard and no permissive mode (Requirement 21.19). Any other unexpected condition aborts. The URL and password are never printed or logged at any step.

**Connection (step 8).** Only after steps 1 to 7 have all passed does the harness establish the connection.

**Future Tier 2b guards (separate anonymous Data API configuration, O5; deferred).** Any future Tier 2b configuration must not receive the Database_URL. Before any request, all of these must pass, each failing closed: (1) the shared Tier_1_Scan; (2) `NODE_TLS_REJECT_UNAUTHORIZED` is not `0`; (3) the Approved_Project_Allowlist fixture is present, well formed, non-empty and has a nail-up-dev entry; (4) the Supabase URL host exactly equals the allowlisted API host; (5) the Publishable_Key is present; (6) `NAILUP_DEV_DATABASE_URL` is **not** set (Requirement 24.24). The future Tier 2b process reads only the two `NEXT_PUBLIC_` values in-process and prints neither; Kiro does not read `.env`, and `vitest.config.ts` is not changed (O9). The exact configuration name, file pattern, loading method and separate script require a later separately approved amendment; the script needs its own approval separate from Approval 3 (O8). Any future Tier 2b run is a Remote_Operation and needs its own Operation_Approval.

**Post-connection verification (steps 9 and 10; not a pre-connection guard; Requirement 24.19).** After the connection is opened and before any test statement, obtain evidence that the established connection is encrypted and that its certificate was authorized. Use only a mechanism the selected client documents and the implementation-time review confirms. No client API is named here, because none has been verified, and the installed `pg` driver's TLS behaviour remains **unverified** until that review is done. If the client cannot give that evidence, the harness closes the connection, runs no test statement and fails closed. A harness test must not pass merely because a TLS option was supplied: task 17.2 requires evidence of the effective connection state, and where the client cannot provide it, the test fails closed.

**Tier 2a migration-history assertion (Requirement 21.1).** At the start of every approved Tier 2a Test_Run, after the connection's post-connect TLS evidence is verified and before any other test statement runs, `db.ts` compares the migration versions in `supabase/migrations/` with the applied versions in `supabase_migrations.schema_migrations`. A missing, extra or mismatched version, or an unavailable or unreadable history table, aborts the run before any other test. This assertion runs automatically as part of the Tier 2a test command; a separate CLI `migration list` operation is not a substitute. The existing assumption that the hosted `postgres` role can read this history table remains subject to the documented approved probe.

**Tier 2a: database-level tests through `pg` (needs OD-24 install approval).** Each test runs in one transaction that is always rolled back, with `lock_timeout`, `statement_timeout` and `idle_in_transaction_session_timeout` set. **Rollback is the primary isolation and cleanup control** (Requirement 24.6). A statement inside such a transaction, including a `DELETE` or `UPDATE` that tests an expected denial, needs no Test_Run_Id predicate, and the transaction helper is the only place that begins and ends a transaction. A Tier 1 scan keeps `COMMIT`, `TRUNCATE`, `DROP` and autocommit out of `tests/supabase/` (Requirement 24.12). If a connection drops mid-test, the server rolls the transaction back. Automated tests send no email and create no real customer account: they call no Auth API endpoint, and a synthetic `auth.users` row exists only inside a rolled-back transaction where a foreign key needs one (Requirements 24.3 and 24.15). Roles and users are simulated with `SET LOCAL ROLE anon|authenticated` and `SET LOCAL request.jwt.claims = '{...}'` with a synthetic user id. Fixtures are inserted inside the transaction. Covered: RLS visibility, grants versus the matrix, CHECK constraints, status transitions (exhaustive over all pairs), triggers, `private.is_admin()` including after the registry row is deleted, the `usage` grant interaction (Requirement 11.11), delete restrictions, catalog audits (RLS on every table, every foreign key indexed, `private` function `search_path`, buckets and `storage.objects` policies), and policy-level Storage checks on `storage.objects` rows. Catalog queries need no transaction state and could use `db query --read-only` instead of `pg` if OD-24 is declined, but that command takes the URL as an argument and is blocked until OD-26 is decided, and the transactional tests cannot use it at all, because `db query` cannot hold a transaction across calls.

`SET LOCAL ROLE` is standard Postgres. Which claims setting Supabase's `auth.uid()` and `auth.jwt()` read is **unverified**: the official RLS testing page uses `request.jwt.claim.sub`, and `request.jwt.claims` rests on a search snippet from the supabase/auth repository only (Task 2, Verification Log item 5). That the chosen claims setting is honoured on the hosted project and that the `postgres` role may `SET LOCAL ROLE` to `anon` and `authenticated` are both **unverified**. A first approved, read-only probe confirms them. The tests that need an administrator row also need a synthetic `auth.users` row, because `admin_users.user_id` references it. Whether the `postgres` role may insert into `auth.users` inside a rolled-back transaction is **unverified**. If it cannot, the administrator-dependent tests cannot run automatically, and the user decides under OD-25.

**Why `pg` is necessary.** The Data API cannot read `pg_catalog`, cannot `SET ROLE`, and cannot roll back. `supabase db query` runs one statement or file per call, asks for confirmation on a hosted database, and its read-only mode rejects `SET`. The property tests need at least 100 isolated runs. Without `pg` those cannot be done safely, so OD-24 is approved in principle. It is a development dependency, never imported by application runtime code, and not installed until the user approves installation at gate G4.

**Tier 2b: Data API tests with the Publishable_Key only.** Anonymous requests: private tables return permission errors or no rows, `select *` on `settings` fails, an artwork object path is not served through the public URL pattern or the authenticated download endpoint, and an anonymous upload is denied. These tests create no data and no object.

- **Private schema (Requirement 21.21).** An anonymous request with the `Accept-Profile: private` header cannot call a `private` function or read a `private` table. This verifies **effective access denial**. It cannot tell whether the request was refused because the schema is not exposed or because `anon` lacks privileges. This is a Remote_Operation in the Tier 2b file of Task 31.8: Kiro runs it only after its own explicit, operation-specific Operation_Approval, reports the redacted result, and the user verifies the result in the Supabase Dashboard on the Mac. This grants no blanket permission for any operation.
- **Exposed schemas (Requirement 21.22).** The owner separately checks, in the Dashboard on the Mac, that `private` is not among the project's exposed Data API schemas. This verifies **configuration**. Kiro does not execute it, and the result is recorded by the user. The two checks are complementary, not interchangeable: a pass of one is not evidence for the other.
- **Listing `public-media` (Requirement 21.23).** An anonymous list request on `public-media` returns an error or no names. With no object in the bucket, an empty answer cannot distinguish denial from an empty bucket, so the real evidence is the Tier 2a policy check that `anon` has no `select` policy on `public-media` rows of `storage.objects`. No object is created to make the check stronger, and the design makes no claim about object-dependent behaviour.

**Untested by automated tests (OD-25, unresolved).** These behaviours are not covered by any automated test in this spec: real signed-in sessions, `requireAdmin()` with a real session, signed Storage URLs, bucket size and MIME enforcement over HTTP, uploading an object, and downloading an existing object. Simulated-role tests run as a database role with simulated claims. They show how the policies behave for that simulation. They do **not** prove real-session behaviour, and no document may say they do. The safer manual alternative stays available: the owner validates these behaviours by hand in the Supabase Dashboard on the Mac, for example with the Dashboard's Storage tools and an owner-created test account, and records the outcome. OD-25 stays open, and this pass adds no test credential, no test-user provisioning, no authenticated Storage upload test and no new gate.

**Isolation and cleanup (Requirement 24).** Rolled-back transactions are the primary cleanup mechanism for every database test that this spec defines. Each Test_Run has a Test_Run_Id used in every inserted text value. Because every test rolls back, nothing should persist. After the run, a read-only check looks for the Test_Run_Id in text columns of the business tables and fails if it finds any. A statement inside a rolled-back transaction, including a `DELETE` or `UPDATE` that tests an expected denial, needs no Test_Run_Id predicate (Requirement 24.6). A Test_Run_Id predicate is required only for a test that intentionally persists isolated records outside a rolled-back transaction, and this spec defines no such test. If a future approved test persists records, it may remove only the records that carry its own Test_Run_Id. No test performs broad or unrelated cleanup, and `COMMIT`, `TRUNCATE`, `DROP` and autocommit stay forbidden in `tests/supabase/`. Sequences are not used by these tables, so rolled-back inserts consume nothing that matters. The dev project is shared with the user's development data, so tests never assume empty tables.

**Limits of Tier 2.** Dev_Database proves behaviour of the hosted Postgres and Storage for nail-up-dev only. It does not prove production, and no production project exists in this spec. The remote tests send real requests, so each run is an approved operation, and a failed run still sends traffic to the project.

## Deployment and environment considerations

- Public pages stay static. The proxy does not run on them, and the Public_Client reads no cookies.
- Vercel needs `NEXT_PUBLIC_SUPABASE_URL` and the Publishable_Key variable for builds only once pages read Supabase. Until then the build needs neither. No secret and no Database_URL goes to Vercel.
- Next.js 16.4.6 is the installed version. The installed docs state that Middleware is now Proxy, and `proxy.ts` sits at the project root beside `app/`.
- If the Publishable_Key leaks, the owner rotates it in the Dashboard on the Mac. If the Database_URL leaks, the owner resets the database password in the Dashboard.
- The existing `/contact` `form-action 'none'` CSP header is unaffected.
- **Public-page revalidation limitation.** Statically generated public pages keep the content they were built or last revalidated with. After an Administrator publishes a change, those pages can stay stale until they are rebuilt or revalidated. This spec adds no revalidation. It belongs to the feature that connects the public pages to Supabase (roadmap 6).

## Deferred capabilities and known gaps

**No artwork upload endpoint, and no public write path.** The foundation does not implement an artwork upload endpoint, a guest appointment request, or a contact submission handler. It provides primitives only (validator, path builder, tables, buckets, policies).

**Rate limiting and abuse protection.** No public artwork upload endpoint, and no other public write endpoint, may ship without appropriate rate limiting and abuse protection (OD-22 stays deferred, and this restriction stays in force). The Consumer_Spec that adds the first public write must choose the mechanism and its store.

**How a guest write could work (none is chosen).** Options for a future spec: (a) a narrowly scoped server operation that uses a privileged key, which the user has rejected for this spec and which would need its own reviewed design; (b) a `security definer` function callable by `anon`, validated and rate limited; (c) an `anon` insert policy with strict checks. Each has trade-offs for validation, spam control and file inspection. This spec chooses none and blocks nothing on the choice.

**Consent cannot be enforced by the current model.** No table stores consent evidence for client-submitted artwork. A lookbook item created from an approved submission carries no consent record, so the database cannot refuse a publication that lacks consent. Requirements 15.8, 15.10 and 15.12 are therefore documentation rules in this foundation, and nothing in the database, the RLS policies or the publication design enforces consent for client-submitted artwork. OD-19(e), decided at G3, requires a future database-backed consent-record model, designed in a separately reviewed and explicitly approved artwork Consumer_Spec, and a future publication workflow must not publish client-submitted artwork without valid, verified consent evidence. A process rule or an unchecked application-only checklist is not sufficient as the long-term solution. The evidence, scope of permission, capture and verification process, database structure, enforcement mechanism and revocation handling are defined in that Consumer_Spec, and what must be recorded is a legal and business decision. The testimonials table is different: it has the `permission_record_id` and `covers_*` checks.

## Dependencies (installed at exact versions; see the approval records)

| Package | Type | Purpose | Status |
|---|---|---|---|
| `@supabase/supabase-js` | dependency | Data API, Auth, Storage client | installed at exactly `2.121.0` (`dependencies`, runtime); G4 Approval 1 (OD-20, Task 6); Publishable_Key only, no Admin_Client (OD-23) |
| `@supabase/ssr` | dependency | Cookie-based server client and proxy helper | installed at exactly `0.12.7` (`dependencies`, runtime); G4 Approval 1 (OD-20, Task 6) |
| `server-only` | dependency | Build-time guard against client imports | installed at exactly `0.0.1` (`dependencies`, runtime); G4 Approval 1 (OD-20, Task 6) |
| `supabase` | devDependency | `migration new` (local), and `db push` and `migration list` only if OD-26 allows them | installed at exactly `3.8.0` (`devDependencies`, development only), with its Windows binary `@supabase/cli-windows-x64` installed as an optional dependency; G4 Approval 1 (OD-20, Task 6). Installation authorizes no remote operation: each CLI use of the Database_URL needs its own Operation_Approval under the OD-26 record (Task 7.2); `migration repair` and `db advisors` are not permitted; no `login`, `link` or `init` |
| `pg` and its type package | devDependency | Transactional database tests and catalog inspection (OD-24) | installed at exactly `pg@8.23.1` and `@types/pg@8.23.1` (`devDependencies`, development only); G4 Approval 2 (OD-24, Task 6). Tests and scripts only, never application runtime code; only `tests/supabase/support/db.ts` may import `pg` (Req 24.18); each real database connection is a Remote_Operation that needs its own Operation_Approval |
| `smol-toml` | devDependency | TOML semantic oracle used only by `tests/tier1-scan.test.ts` to verify the line-oriented seed check (Req 2.18); not used by production code or by the runtime scanner (`tests/support/tier1-scan.ts`) | approved and installed at exactly `1.9.1` (exact-pinned, development only; Task 14.1) |

The installed versions are pinned exactly under the repository's exact-pin policy and are recorded in `package.json`, `package-lock.json` and "Verification of task 6" in `tasks.md`. The G4 installation approvals are recorded in Task 6, and `smol-toml` was approved separately for Task 14.1. Approval to install a package is not approval to perform any operation with it: every Remote_Operation, including any Supabase CLI command or `pg` connection that uses the Database_URL, still needs its own Operation_Approval (Requirement 23.2 and the OD-26 record in Task 7.2). The three package scripts of G4 Approval 3 were approved by the user on 2026-12-29 (adding them in Task 17.1 only; running them is not approved) and are not yet in `package.json`. `package.json` also has a development-only `overrides` entry for the nested `minimatch` under `@typescript-eslint/typescript-estree`: it was already present in the Spec 03 baseline at `11.0.8`, and its increase to `11.0.10` was approved by the user under the remediation recorded in "Verification of task 6".

## Official documentation consulted

Checked on **2026-12-21** through Kiro's fetch tool. Content was rephrased, not copied.

| Topic | URL | Used for |
|---|---|---|
| Server-side auth for Next.js | https://supabase.com/docs/guides/auth/server-side/nextjs | Client factories, proxy, `getClaims`, publishable key variable name, caching warning |
| API keys | https://supabase.com/docs/guides/getting-started/api-keys | Publishable and secret keys, role mapping, legacy deprecation |
| Securing your API | https://supabase.com/docs/guides/api/securing-your-api | Grants plus RLS, default privileges, explicit revoke |
| Row Level Security | https://supabase.com/docs/guides/database/postgres/row-level-security | `auth.uid()` pitfalls, `user_metadata`, `(select ...)` wrapping |
| Storage access control | https://supabase.com/docs/guides/storage/security/access-control | Policies on `storage.objects`, public versus private buckets, signed URLs |
| Creating buckets | https://supabase.com/docs/guides/storage/buckets/creating-buckets | `insert into storage.buckets` as a supported method |
| Generating TypeScript types | https://supabase.com/docs/guides/api/rest/generating-types | `gen types` background (older syntax) |
| Local development and migrations | https://supabase.com/docs/guides/local-development/overview | `migration new`, `db push` background |
| Supabase CLI reference (v3) | https://supabase.com/docs/reference/cli/supabase-db-push | `--remote=<url>`, `--dry-run`, confirmation prompts, which commands need Docker or login |
| Connect to your database | https://supabase.com/docs/guides/database/connecting-to-postgres | Direct versus pooler strings, IPv6 and IPv4, percent-encoding |
| Next.js Proxy (installed, v16.4.6) | `node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md` | Middleware renamed to Proxy |
| Auth general configuration | https://supabase.com/docs/guides/auth/general-configuration | Hosted setting name "Allow new users to sign up" |
| CLI configuration reference | https://supabase.com/docs/guides/local-development/cli/config | `auth.enable_signup`, `auth.email.enable_signup`, `auth.sms.enable_signup` names |
| Multi-factor authentication | https://supabase.com/docs/guides/auth/auth-mfa | `aal` claim, restrictive `aal2` policy template, token staleness |
| Storage schema design | https://supabase.com/docs/guides/storage/schema/design | `storage.buckets` columns, read-only caution |
| Storage file limits | https://supabase.com/docs/guides/storage/uploads/file-limits | Per-bucket size limit against the project's global limit |
| Storage permissions | https://supabase.com/docs/guides/storage/security/permissions | Policy operation needed for each Storage operation |
| Storage helper functions | https://supabase.com/docs/guides/storage/schema/helper-functions | `storage.foldername()`, `allow_only_operation()`, `allow_any_operation()` |
| Testing Row Level Security | https://supabase.com/docs/guides/database/postgres/testing-row-level-security | Documented pgTAP method with `set local role` and `request.jwt.claim.sub` (local stack) |
| Database roles | https://supabase.com/docs/guides/database/postgres/roles | `postgres` role and its privileges |

Task 2 (tasks.md, Verification Log) also re-read the Row Level Security, Storage access control, Creating buckets, Supabase CLI reference (v3) and Connect to your database pages on 2026-12-21.

**Supplemental repository references (not official documentation).** GitHub text read or seen on 2026-12-21 through Kiro's fetch tool. These support observations only. None of it establishes a merged or released implementation.

| Reference | URL | Status |
|---|---|---|
| supabase/supabase issue 40582 | https://github.com/supabase/supabase/issues/40582 | Read in full. An issue report, first filed as a bug and then reclassified by the reporter as a documentation clarity issue. Not an official specification |
| supabase/cli pull request 4469 | https://github.com/supabase/cli/pull/4469 | Pull request description read. Its merged or open state was not shown by the fetched page. A description is not a verified merged or released implementation |
| supabase/auth pull request 295 | https://github.com/supabase/auth/pull/295/files | Search snippet only. The page body was not retrieved. Not verified |

**Unverified assumptions.** Each must be probed or verified before anything relies on it (Requirement 23.14). Nothing here is established fact.

- The installed CLI's flags and syntax (nothing is installed).
- Whether `db push --remote=<url>` and `gen types --remote=<url>` avoid Docker and the Management API, and whether `--dry-run` connects to the database.
- How the CLI treats vault secrets when no `config.toml` exists.
- Whether the hosted `postgres` role can create policies on `storage.objects`.
- Whether it can insert into `storage.buckets` from a migration, and whether `file_size_limit` and `allowed_mime_types` are accepted in that insert.
- Whether it can read `supabase_migrations.schema_migrations`, which Requirement 21.1 needs.
- Whether `private` is excluded from the project's exposed Data API schemas (Requirements 21.21 and 21.22).
- The exact Auth signup setting, and MFA enforcement in policies.
- That `SET LOCAL ROLE` and claim simulation work on the hosted project, and that `postgres` can insert synthetic `auth.users` rows inside a rolled-back transaction.
- Whether `pg` or the CLI inherit the Node TLS variable, and the Dashboard CA-file approach for verified TLS.
- Whether the owner of the `is_admin()` function bypasses RLS when it reads `admin_users`.

## Approved gate decision: G5 Part A and Part B

The user approved this boundary and the structural split below. It is a recorded decision (see the Recorded User Decisions table in `tasks.md`), and every security restriction in this spec is unchanged. Part A authorizes no OD-26-dependent operation, Part B does not complete or replace Part A, and an open or deferred OD-26 is never approval.

- **Part A (approved, task 7.1):** OD-21, the development-project part of OD-18, OD-25 and all project and environment prerequisites (nail-up-dev, no Docker, no login, no secret key), TLS environment safety, the allowlist reference, Database_URL handling, and the OD-25 test-coverage limitation. OD-25 may stay open only while the spec records what is not automatically tested (real sessions, `requireAdmin()` with a real session, signed Storage URLs, HTTP upload enforcement, downloading an existing object) and keeps the manual Dashboard validation on the Mac. Part A is complete only when each of those items is recorded in task 7's notes and the TLS variable reads as not `0`. Completing Part A authorizes no OD-26-dependent operation.
- **Part B (approved, task 7.2):** OD-26 alone, covering Database_URL-dependent Supabase CLI operations including type generation and drift checking. It is complete only when a decision is recorded that names the approved mechanism and its security implications, covers every CLI use of the Database_URL, and states the outcome for tasks 28.1 and 28.2 (Requirement 23.16). An open or deferred OD-26 is not approval. Completing Part B does not complete Part A, and Part A does not complete Part B.
- Tasks 6 and 17.1 depend on task 7.1 only. Every CLI task that needs the Database_URL depends on task 7.2 and names OD-26 explicitly, and each such task lists `7.2 (G5 Part B record)` in its dependency line, besides the prose bullet (see `tasks.md`). Tasks 7.1 and 7.2 have separate checkboxes and notes, so completing 7.1 never implies 7.2 and completing 7.2 never implies 7.1.

### Approved G5 split: tasks 7.1 and 7.2 (applied)

**Status.** Approved by the user and applied in `tasks.md`. The former task 7 is now a non-leaf heading with sub-tasks 7.1 and 7.2. Neither is complete, and no Part A confirmation has been recorded on the user's behalf.

**Structure.** Task 7 is a non-leaf heading with no `Blocked by` line of its own, as tasks 8 to 14 are. Two sub-tasks were added: **7.1** and **7.2**. No existing ID was renumbered. The ID count is now 117 (115 before), the leaf entries 90 (89 before), and the number of waves is still 44 (0 to 43). Task 7.1 is in wave 1 and task 7.2 in wave 10, so every dependency on either lies in an earlier wave. **Dependency rationale:** tasks 6 and 17.1 need only the project, TLS and environment confirmations (7.1), and the CLI tasks need only the OD-26 decision (7.2). Separate checkboxes make each dependency checkable without implying the other.

**Task 7.1: GATE G5 Part A: STOP. User approval required for the development project, TLS precondition, allowlist, Database_URL handling and OD-25 limitation.**
- Blocked by: 1.
- Description: the former task 7 bullets for the nail-up-dev project and allowlist reference, the no-Docker, no-login, no-secret-key and no-remote-reset confirmations, the TLS variable, the Database_URL handling, and the OD-25 limitation (OD-25 may be recorded as "still open" only together with the list of behaviours that no automated test covers and the statement that the manual Dashboard validation on the Mac remains required).
- Acceptance check: the former "part A" acceptance check, carried over unchanged. The checkbox is ticked only when the Part A record is complete. Ticking it never implies 7.2.
- Requirements: 23.1, 23.7, 23.8, 23.10, 23.11, 24.11, 25.1, 25.4.

**Task 7.2: GATE G5 Part B: STOP. User decision required for OD-26 (CLI use of the Database_URL, type generation and the drift check).**
- Blocked by: 1.
- Description: the former OD-26 presentation, with the options as in "OD-26 option consequences" and the Dashboard-types option clearly limited to type generation. The Part B record has the six required elements (each CLI use, the argument exposure and its implications, user-typed versus Kiro-executed commands, the task 28.1 outcome, the task 28.2 drift-check mechanism stated and approved explicitly and not inferred from the type-generation outcome, and the limitations).
- Acceptance check: the former "part B" acceptance check, carried over unchanged. "Still open", "deferred" and "decide later" are not decisions. The checkbox is ticked only when a real decision is recorded. Ticking it never implies 7.1.
- Requirements: 20.2, 20.3, 23.15, 23.16, 25.1.

**`Blocked by` changes (applied in `tasks.md`; the dependency is written `7.1 (G5 Part A record)` or `7.2 (G5 Part B record)`):**

| Task | Former dependency | Applied dependency |
|---|---|---|
| 6 | `2, G5 Part A (7)` | `2, 7.1` |
| 17.1 | `G4 (6), G5 Part A (7), 15` | `G4 (6), 7.1, 15` |
| 18.1 | `16.1, 17.2` | unchanged. It does not depend on 7.2 |
| 18.2 | `18.1, 7 (Part B record)` | `18.1, 7.2` |
| 19.3 | `19.1, 19.2, 7 (Part B record)` | `19.1, 19.2, 7.2` |
| 20.4 | `20.2, 20.3, 7 (Part B record)` | `20.2, 20.3, 7.2` |
| 21.3 | `21.2, 7 (Part B record)` | `21.2, 7.2` |
| 22.4 | `22.3, 7 (Part B record)` | `22.3, 7.2` |
| 23.3 | `23.2, 7 (Part B record)` | `23.2, 7.2` |
| 24.3 | `24.2, 7 (Part B record)` | `24.2, 7.2` |
| 25.4 | `25.3, 7 (Part B record)` | `25.3, 7.2` |
| 26.3 | `26.2, 7 (Part B record)` | `26.2, 7.2` |
| 28.1 | `27, 7 (Part B record)` | `27, 7.2` |
| 28.2 | `28.1, 7 (Part B record)` | `28.1, 7.2` |

Other text updated by the split: the G5 gate-legend row and the G5 and "Dependency notation" gate rules in `tasks.md`, the "OD-26 in the graph" note, the "Part A record" wording in tasks 6 and 17.1, and in this design the G5 section and the OD-26 section. The coverage rows for requirements 23, 24 and 25 in this design were checked in the follow-up consistency pass: they point at design sections, not at task IDs, so the split leaves them unchanged.

**Graph change (applied):** only waves 1 and 10 changed, and everything else is untouched:

```json
{ "id": 1,  "tasks": ["2", "7.1", "8.1"] }
{ "id": 10, "tasks": ["7.2", "18.1"] }
```

Before the split, the graph had `{ "id": 1, "tasks": ["2", "7", "8.1"] }` and `{ "id": 10, "tasks": ["18.1"] }`.

**Check against the actual graph.** Task 7.1 sits in wave 1, earlier than its dependants, task 6 (wave 2) and task 17.1 (wave 8). Task 7.2 sits in wave 10 and depends only on task 1 (wave 0). Its dependants are in waves 11 (18.2), 14 (19.3), 17 (20.4, 21.3, 24.3), 18 (25.4), 21 (22.4), 22 (23.3), 23 (26.3), 25 (28.1) and 26 (28.2), all later than wave 10. I found no conflict with the existing wave contents.

**Why this placement helps.** If the task runner treats waves as barriers, wave 10 must finish before wave 11 starts. Tasks 6, 17.1 and 17.2 (waves 2, 8 and 9) therefore never wait for 7.2, so an undecided Part B cannot block Part A work. Task 18.1 shares wave 10 with 7.2 and does not depend on it. The first task that waits for 7.2 is 18.2 (wave 11), and every later task descends from 18.2, so an undecided Part B keeps blocking exactly the CLI-dependent chain. In the former single-task structure, task 7 sat in wave 1, so under barrier semantics an undecided Part B could hold up everything after wave 1. The user may still record the OD-26 decision at any time. The wave position only schedules when the stop-and-ask prompt appears.

**Semantics.** Each checkbox represents only its own decision record. Ticking 7.1 never completes 7.2. An undecided Part B must not block Part A work, and it keeps blocking every OD-26-dependent task. The parent task 7 is ticked only when both sub-tasks are, and nothing depends on the parent.

**Can the graph represent this?** Only partly. The graph lists waves, has no dependency edges, and cannot express "7.2 blocks 18.2 but not 6". The split gives each decision its own ID, checkbox and wave position, so that wave order never wrongly holds Part A work. The actual enforcement of every `Blocked by` line, including `7.1` and `7.2`, remains in the written task text and in checkbox discipline: a task whose `Blocked by` names an unticked gate must not start.

## OD-26 option consequences (the design does not choose an option)

This table states what each option would mean. It selects nothing. The decision record in task 7.2 (Part B record) must cover every row of the "CLI uses" column that it permits, and a use that the record does not cover stays blocked (Requirement 23.16).

| Option | CLI uses of the Database_URL (`db push --dry-run`, `db push`, `migration list`, `migration repair`, `db query`, `db advisors`, `gen types`) | URL or password in a command-line argument? | User-typed versus Kiro | Task 28.1 (types) | Task 28.2 (drift check) |
|---|---|---|---|---|---|
| (a) The user accepts the exposure for a command that the user types in the user's own terminal on a single-user machine | Each use may be permitted one by one, each with its own Operation_Approval | **Yes**, for the life of that process, visible to other local processes and possibly stored in shell history. The record must state this and the single-user assumption | Only the user types and runs it. Kiro never executes it, and no script or wrapper passes the URL (Requirement 25.9) | Possible: the user runs `gen types` and supplies the output file, if the record permits that use | The CLI output is compared with the committed file. A comparison step that reads two local files and takes no URL is allowed. Generation stays a user-typed, individually approved command |
| (b) A documented mechanism that avoids the exposure is found | Only the uses that the mechanism covers. The record names the mechanism, its source and what it does not cover | **No**, if the mechanism is as documented. Not verified anywhere in this spec | Same: the user runs it | Possible only if the mechanism covers `gen types`. If it does not, 28.1 stays blocked or uses option (c) | Defined for that mechanism only |
| (c) Types are produced in the Dashboard on the Mac. **Scope: type generation only.** If selected and separately approved, it authorizes nothing else | **No CLI use of the Database_URL is permitted by this option, and it is not a substitute for any CLI migration operation.** It does not settle how a CLI command may receive the Database_URL. Migrations and the history check need (a), (b) or another recorded decision, and CLI-dependent migration tasks stay blocked unless the OD-26 record also supports them | No | The user downloads the file. This is a manual owner action and not a Remote_Operation | Possible: the downloaded file is committed with recorded provenance | Not inferred from this option: the comparison mechanism must be separately decided and approved. If it is, the downloaded file is compared with the committed file, with who, when and which project recorded. Dashboard output is not assumed identical to CLI output |
| (d) Kiro executes approved CLI operations from the Windows development machine | Each permitted use one by one, each with its own Operation_Approval; `migration repair` NOT PERMITTED; an apply approval names the exact migration and `--yes` | **Yes**, in the argument list of the CLI process Kiro launches, while it runs, possibly visible to administrators and security software on the managed device. Never in command text, conversation output, logs or files. The credential is loaded per command from the user-managed file outside the workspace, with the mandatory pre-check and output redaction | Kiro runs it after the approval. Kiro never inspects the credential file or reveals the value. The user verifies changes in the Dashboard on the Mac | Possible: Kiro runs the approved `gen types` to a temporary file, with recorded provenance | The fresh file from an approved `gen types` run is compared locally with the committed file, taking no URL; line endings normalized to LF, byte-exact otherwise |
| No decision, "open" or "deferred" | None | Not applicable | Not applicable | **Blocked** | **Blocked** |

If the chosen option cannot support task 28.1, that task stays blocked and unchecked, and no replacement or exclusion is assumed: the user must decide whether to revise the plan (for example to accept a plan without generated types, which would also affect tasks 30.1 onward) before work continues. The drift-check mechanism for task 28.2 is never inferred from the type-generation option: it is stated, decided and approved explicitly in the OD-26 record, and without it task 28.2 stays blocked. The Dashboard SQL Editor is not treated as equivalent to `supabase db push`.

## Open decisions

Each decision names why it matters, a recommendation or the user's decision, and what it blocks. "Recorded" means the user decided it. The earlier decisions were made on 2026-12-21. OD-01 to OD-05 were decided at G1 (task 3) on 2026-12-22.

| ID | Decision | Why it matters | Status and recommendation | Blocks |
|---|---|---|---|---|
| OD-01 | Administrator identity: `admin_users` table, `app_metadata` claim, or both | Defines every admin policy and revocation speed | **Recorded at G1 (task 3):** `admin_users` plus `private.is_admin()` approved, subject to Requirement 10 and the documented verification limitations | migrations 2 to 9, `requireAdmin` |
| OD-02 | First Administrator provisioning, and signups disabled | A public signup route is forbidden | **Recorded at G1 (task 3):** the owner creates the first Administrator in the Dashboard on the Mac and inserts the first `admin_users` row in the Dashboard SQL Editor; public signups disabled; no signup or provisioning route. **Pending owner verification:** that disabling signups leaves the Email provider enabled and the first Administrator can sign in with email and password | migration 2, docs |
| OD-03 | Administrator MFA (`aal2`) | Admin accounts reach customer data | **Recorded at G1 (task 3):** TOTP MFA required. **Enforcement mechanism not decided:** an `aal2` condition inside `is_admin()` or per-table restrictive `aal2` policies; the restrictive-policy approach is the preferred one to investigate first, not an approved implementation. Whether `auth.jwt()` inside `is_admin()` observes the caller's `aal` claim is unverified | `is_admin()` definition, possibly migrations 2 to 9 and the RLS matrix |
| OD-04 | Administrator sign-in method | Affects the admin spec and Auth configuration | **Recorded at G1 (task 3):** email and password plus TOTP MFA approved; depends on the OD-02 Email provider verification | admin spec |
| OD-05 | Environment variable names and the `.env.example` and `tech.md` changes | The repository uses legacy names, deprecated in early 2027 | **Recorded at G1 (task 3):** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; remove the `SUPABASE_SERVICE_ROLE_KEY` placeholder from `.env.example` and `tech.md` and add a `tech.md` note that no secret or service-role key is used (OD-23); no Database_URL variable. Edits made in task 12.1 | env task, factories |
| OD-06 | Common `published` boolean versus a status enum | Matches Spec 03 schemas today | **Recorded at G2 (Task 4): approved.** Boolean `published` with the existing `published_at` behaviour; no multi-state status | migration 3 |
| OD-07 | Testimonial review state beyond the publish action | Genuine testimonials need consent proof | **Recorded at G2 (Task 4).** 07a: no `review_status`. 07b and 07c: consent (valid permission record and `covers_text`, plus `covers_photograph` for a photograph) is required for every genuine testimonial whether or not published, and the database enforces it, matching Spec 03 (Spec 03 untouched). 07d: the identifier format `^[A-Za-z0-9._-]{1,64}$` is retained and the mapper never rewrites. 07e: image width and height are positive integers, null together or present together, including testimonial photographs, and never rounded | migration 3 |
| OD-08 | Who creates appointments, customer accounts, and the guest write path | Decides write paths and whether a `customers` table is needed | **Recorded at G2 (Task 4): Option A.** Only Administrators create appointments, no guest write path, no `customers` table. A guest path needs its own design, security review and approval | migration 5, Consumer_Spec |
| OD-09 | Appointment status transitions | `ASSUMPTIONS.md` fixes statuses, not transitions | **Recorded at G2 (Task 4): Option A.** The five statuses and the matrix above are decided. Terminal statuses are final but the rest of a terminal row stays editable. No time-based restriction. A same-status update is not a transition and is not rejected | migration 5 |
| OD-10 | Database overlap constraint, single artist and chair, pending holds the slot | Prevents double booking but encodes unconfirmed rules | **Recorded at G2 (task 4): deferred to the future booking feature.** No overlap constraint, `btree_gist` or trigger in this foundation; the booking feature must provide database-enforced, concurrency-safe conflict prevention before it ships (an application pre-check may supplement but not replace it) and must first settle capacity, slot-holding statuses, pending-hold expiry, interval semantics and buffers | booking feature (Migration 5 carries no overlap constraint) |
| OD-11 | One service per appointment, or several | Changes the schema | **Recorded at G2 (task 4): Option A approved, exactly one service per appointment** through the existing non-null `appointments.service_id`. No `appointment_services` join table or multi-service relationship is introduced in this foundation | migration 5 |
| OD-12 | Availability model and public readability | Hours are unknown. Public read can expose reasons | Recorded at G2 (Task 4): Option 1, administrator-only availability access | migration 4 |
| OD-13 | Artwork review and publication model and status names | Core to "never auto-published" | **Recorded at G2 (Task 4): Option B2.** Statuses `pending`, `approved`, `rejected`; transitions `pending` to `approved` or `rejected`, and `approved` or `rejected` back to `pending`; Administrators only; review metadata is the latest review only; review status never controls public visibility; an update that leaves the status unchanged is accepted as a no-op (not a transition, no transition row, `reviewed_by` and `reviewed_at` unchanged). The publication workflow and consent remain with OD-19 (G3) | migration 6 |
| OD-14 | 8 MB as 8,388,608 or 8,000,000 bytes, signed URL lifetime, image re-encoding and EXIF stripping | Limits and privacy of location metadata | **Recorded at G3 (Task 5).** (a) 8,388,608 bytes. (b) 60 seconds, held in `SIGNED_URL_TTL_SECONDS` and not silently extended. (c) Re-encoding and EXIF stripping deferred, with no image-processing dependency; a future upload feature must decide before release | migration 6 and 9, validator |
| OD-15 | Which settings are public | A public flag exposes the value to everyone | **Recorded at G2 (Task 4): Option A.** All settings private by default, no public key now, registry starts empty, public-read policy and column grants preserved, future Consumer_Specs register public keys | settings registry |
| OD-16 | Whether contact messages are stored, who reads them, status names | Privacy law and the current statement that nothing is stored | **Recorded at G2 (Task 4): Option A, permit-only.** Table retained, statuses `new`, `read`, `archived` confirmed, administrator-only access, no `anon` privilege, no collection authorized and no email-only replacement; future collection needs a separately approved Consumer_Spec. Retention and deletion are decided under OD-17 (R1: no delete privilege, no retention period) | migration 7 |
| OD-17 | Retention and deletion for messages, appointments, artwork | No period is established, so none is defined | **Recorded at G2 (Task 4), all three portions, Option 1 (R1 for contact messages).** No `delete` privilege or policy on `contact_messages` (OD-17), `appointments` (OD-17A) or `artwork_submissions` (OD-17B), including for Administrators. Existing Administrator Storage `delete` permissions are preserved unchanged and are not a deletion workflow (OD-17C). No retention period, automatic cleanup, soft deletion, anonymisation, deletion history or deletion function. Row and object deletion are independent and not coordinated. Each future Consumer_Spec must define retention, deletion rights, mechanism and privacy copy before it ships. Removal of a `public-media` object after unpublishing stays unresolved | none now; future Consumer_Specs |
| OD-18 | Hosted environments and migration promotion | Prevents previews from touching production | **Partly recorded.** Development project: nail-up-dev, Canada Central (ca-central-1). The user states (an explicit confirmation, not verified by this spec) that it is a newly created, fresh development project with no existing table schema and no real customer data, and that it is not used as a production project. The "PRODUCTION" label on its `main` branch is, per the user, the label Supabase normally assigns to a new project's default branch. The label and the project's development purpose are separate: the label grants no permission for production use or any production operation. Production project: undecided. Vercel Preview versus production project separation: undecided. No production access is approved | deployment docs |
| OD-19 | How an approved image becomes public, consent, private draft bucket | Client artwork may be someone else's design | **Recorded at G3 (Task 5).** (d) Explicit Administrator publication writes a separate `public-media` copy and creates the `lookbook_items` row, and the original stays in `artwork-pending`. A submission must be `approved` before it may be published, as a documented workflow rule that this foundation does not enforce, and approval is a prerequisite for the action, not a continuing condition of visibility. (e) A future database-backed consent model in a separately approved artwork Consumer_Spec; the current foundation does not enforce consent (see Deferred capabilities). (f) No separate private draft bucket | storage migration, artwork spec |
| OD-20 | Approval to add `@supabase/supabase-js`, `@supabase/ssr`, `server-only` and `supabase` | The repository requires gates for new packages | **Recorded at G4 (Task 6), Approval 1 granted and installed:** `@supabase/supabase-js@2.121.0`, `@supabase/ssr@0.12.7` and `server-only@0.0.1` as `dependencies`, and `supabase@3.8.0` as a `devDependencies` entry (see "Verification of task 6" in `tasks.md`). Installation authorizes no remote operation: each Remote_Operation still needs its own Operation_Approval (OD-26) | install task |
| OD-21 | Development workflow | Docker is not available and not wanted | **Recorded: APPROVED.** Remote-only against nail-up-dev, `--remote=<url>` where verified, one approved operation at a time, run by Kiro after the user's explicit, operation-specific approval, with Dashboard verification on the user's Mac. No Docker, no `login`, no `link`, no personal access token, never a remote reset, no production | all database tasks |
| OD-22 | Rate limiting and abuse protection | Required before any public write exists | **Deferred.** No public write endpoint may ship without it | Consumer_Specs |
| OD-23 | Secret key on Windows | A secret key bypasses RLS | **Recorded: REJECTED.** Not on Windows, not in Kiro, application code, tests or `.env.example`. Privileged provisioning is a Dashboard task on the Mac. A future privileged need needs its own reviewed design | none (designed out) |
| OD-24 | `pg` as a development dependency | Needed for isolated RLS tests and catalog inspection | **Recorded: approved at G4 (Approval 2, Task 6) and installed at exactly `pg@8.23.1` and `@types/pg@8.23.1` as `devDependencies`** (see "Verification of task 6" in `tasks.md`). Tests and scripts only, never application runtime code; only `tests/supabase/support/db.ts` may import `pg` (Req 24.18). Each real database connection is a Remote_Operation that needs its own Operation_Approval | Tier 2a tests and the whole chain from task 17.1 |
| OD-25 | How signed-in-session and real-Storage behaviour is verified | No secret key and no created users, so these cannot be automated | **Open, unresolved.** Untested by automation: real sessions, `requireAdmin()` with a real session, signed Storage URLs, HTTP upload enforcement, downloading an existing object. The manual Dashboard alternative on the Mac stays documented. No test credential, test user or new gate is added | final review wording |
| OD-26 | Whether any CLI command may receive the Database_URL as a command-line argument, and how types are generated | The documented URL form exposes the password in the process argument list, and no documented safe alternative exists | **Recorded at G5 Part B (Task 7.2): option (d).** Kiro executes approved CLI operations from Windows using the user-managed external credential file (C13, C14). The URL is present in the CLI process's arguments, and that exposure is accepted, not eliminated. Permitted, each with its own Operation_Approval: `db push --dry-run`, `db push --yes` (naming the migration and `--yes`, after a matching dry run), `migration list`, `db query --read-only` (exact SQL only) and `gen types`. Not permitted: `migration repair` and `db advisors`. Task 28.1: an approved `gen types` run to a temporary file, reviewed and committed, with provenance. Task 28.2: a local comparison with LF normalization, otherwise byte-exact, with both controls. Limitations and open items are in the Task 7.2 record | tasks 18.2 onward that apply a migration, tasks 28.1 and 28.2 |

## Assumptions and risks

**Assumptions.**

- A1: The business has one artist and takes bookings in `America/Toronto` local time. Used only to name column semantics.
- A2: The owner is the only Administrator at launch.
- A3: Public content volumes are small, so the per-row `is_admin()` lookup cost is negligible.
- A4: Existing demonstration content stays in code and is never copied into the database by this spec.
- A5: nail-up-dev holds no real customer data.
- A6: The Windows network can reach the Dashboard's connection string, direct or through the pooler.

**Risks.**

| ID | Risk | Mitigation |
|---|---|---|
| R1 | Default grants on new `public` tables expose them to the Data API before RLS is added. | Explicit revoke and grants in each migration, enable RLS in the same file, a catalog test, and the Static_Migration_Check. |
| R2 | RLS hides rows silently, so a bug looks like missing data rather than an error. | Row-count checks in repositories and a deny-and-allow matrix test. |
| R3 | A secret or the Database_URL reaches the browser bundle or a runtime. | The foundation reads neither, a source scan, and a built-bundle scan with dummy values. |
| R4 | Legacy key names are deprecated in early 2027. | OD-05. |
| R5 | ~~No container runtime on this machine, so Tier 2 cannot run.~~ **Superseded by OD-21:** the workflow needs no container runtime. | none |
| R6 | A Vercel Preview deployment connected to production data. | Per-environment variables and OD-18. Production is undecided and unauthorized. |
| R7 | Public bucket objects are retrievable by URL. | Admin-only writes, unguessable keys, no customer-derived objects without the publish action (OD-19). |
| R8 | Publishing a client's submitted design may breach another person's rights. | OD-19(e) requires valid, verified consent before any future publication. This foundation has no consent model and does not enforce it, and the gap is stated openly. |
| R9 | `permission_record_id` is public on published testimonials. | Opaque-code pattern, documented as never holding personal details. |
| R10 | Orphaned storage objects when a row is deleted. | Delete through the Storage API only. A cleanup job belongs to a Consumer_Spec. |
| R11 | Disabling signups may behave differently than expected. | The owner checks the Dashboard setting. The effect of disabling signups on the Email provider remains unverified. |
| R12 | ~~The local stack differs from the hosted platform.~~ **Superseded by R17:** there is no local stack. | none |
| R13 | ~~Weak HTTPS checks from `NODE_TLS_REJECT_UNAUTHORIZED=0`.~~ **Superseded by R15.** | none |
| R14 | Column-level grants make `select('*')` fail for `anon` on `settings`. | Explicit column lists and tests. |
| R15 | **TLS verification is disabled for Node.js** (`NODE_TLS_REJECT_UNAUTHORIZED=0` in the Windows User environment, found 2026-12-21). Node HTTPS traffic, including package installs and Supabase calls, could be intercepted or tampered with. | The user removes it and restarts Kiro. Every Node remote operation, install and version check aborts while it is `0` (Requirement 23.10). It is never used for any operation. Earlier version numbers are discarded. |
| R16 | Real local values live in `.env`. An earlier check listed non-empty values (names only) for `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `RESEND_API_KEY`, `EMAIL_FROM` and `EMAIL_BUSINESS_NOTIFICATION` in `.env.example`. The user states that `.env.example` is now sanitized and was never committed with real values. This spec has not verified that. A values leak into source control, chat, logs or a bundle would expose them. | `.env` stays Git-ignored and unread by Kiro. Task 12.1 only confirms names and empty status of `.env.example`, never values. The user decides on any rotation, starting with `RESEND_API_KEY`. |
| R17 | Remote tests share nail-up-dev with development data and send real traffic. | Rolled-back transactions only, a Test_Run_Id, a project allowlist, serial runs, per-run approval, no destructive operation, and a no-leftover check. |
| R18 | The Database_URL grants full database control and can leak through shell history, logs, process lists, the agent, or a file. | Session-only handling in the user's terminal, never in a file, never read by Kiro, never printed, host allowlist. |
| R19 | Signed-in and real-Storage behaviour is not automatically tested. | Stated plainly as a limit (OD-25). Not claimed as verified. |
| R20 | CLI behaviours are inferred from documentation, not run. | Each is tagged unverified and verified first against the installed CLI and a read-only run. |
| R21 | Simulated-role tests may not reflect real sessions exactly, and must never be described as proving them. | A first approved probe, and the manual Dashboard validation in OD-25. |
| R22 | A credential-bearing URL passed to a CLI command is visible in the process argument list. | OD-26 blocks every such command until the user decides. No wrapper is provided. `pg` keeps the URL in-process. |
| R23 | A `pg` connection could be set to skip certificate validation. | Verified TLS is required, a Tier 1 scan fails on disabled verification, and the CA-file approach is marked unverified. |
| R24 | A test bug could commit, truncate or run outside a transaction on a shared project. | The transaction helper is the only place that begins and ends a transaction, a Tier 1 scan keeps `COMMIT`, `TRUNCATE`, `DROP` and autocommit out, and a no-leftover check follows each run. |

## Requirements coverage

| Requirement | Design sections |
|---|---|
| 1 Scope and compatibility | Overview, Layering, Components, Deployment, Deferred capabilities |
| 2 Migrations | Migration, type generation and environments (the Workflow and its "Migration sequence" cover 2.19 to 2.21), Testing strategy (seed and roles scan and configuration-file rule, 2.14 to 2.18 and 2.22) |
| 3 Shared conventions | Data Models: Shared conventions |
| 4 Content tables | Data Models: `services`, `lookbook_items`, `testimonials` |
| 5 Appointments | Data Models: `appointments` |
| 6 Availability and blocked dates | Data Models: `availability` and `blocked_dates` |
| 7 Artwork submissions | Data Models: `artwork_submissions`, Storage design |
| 8 Contact messages | Data Models: `contact_messages` |
| 9 Settings | Data Models: `settings` |
| 10 Administrator identity | Data Models: `admin_users`, Authentication |
| 11 RLS and grants | `admin_users` grants, RLS and grant policy matrix |
| 12 Anonymous access | RLS matrix, Storage matrix, Tier 2a; Tier 2b Data API assertions are deferred |
| 13 Authenticated customer access | RLS matrix, Authentication |
| 14 Administrator access, unauthorized attempts | `requireAdmin`, RLS matrix, Error handling |
| 15 Storage buckets and policies | Storage design, Deferred capabilities |
| 16 Upload validation | Storage design: Upload validation and naming |
| 17 Clients, environment, secrets | Client factories, Environment-variable design, boundary rules |
| 18 Session plumbing | Session proxy |
| 19 Data-access layer | Repositories, Result and error model |
| 20 Generated types | Type generation (automated generation blocked, OD-26) |
| 21 Verification | Testing strategy |
| 22 Documentation and decisions | Official documentation, Open decisions, Assumptions and risks |
| 23 Remote operation governance | Migration workflow (Approvals A to D, none granted by this design), Operations table, Recovery, TLS precondition, OD-26 option consequences (23.16) |
| 24 Remote test isolation | Testing strategy: Isolation and cleanup (24.1 to 24.11), Script arrangement, local-only acceptance, direct `pg` access, scanner self-match, pre-connection guards, connection and post-connection verification (24.12 to 24.24) |
| 25 Database_URL handling | Environment-variable design |

## Correctness Properties

*A property is a statement that must hold for all valid inputs. Each is implemented by one property-based test using fast-check 4.11.0 with at least 100 iterations. Behaviour that is configuration, catalog structure or Storage and RLS wiring is covered by example, integration and smoke tests above, not by properties.*

### Property 1: Appointment status transitions match the reference machine

*For any* ordered pair of appointment statuses (from, to), the TypeScript `canTransition("appointment", from, to)` is true if and only if the pair is in the approved transition set, and the rows of `private.status_transitions` for the appointment machine equal that set. The database side is checked exhaustively over all 25 pairs inside rolled-back transactions, which subsumes random sampling. The five same-status pairs are not transitions (OD-09): `canTransition` is false for them and the database accepts them as no-op updates that leave the status unchanged, while the 20 distinct-status pairs are accepted if and only if `canTransition` is true.

**Validates: Requirements 5.6, 5.7, 5.8, 21.11**

### Property 2: Artwork status transitions match the reference machine

*For any* ordered pair of artwork submission statuses (from, to), `canTransition("artwork", from, to)` is true if and only if the pair is one of exactly four permitted transitions, `pending` to `approved`, `pending` to `rejected`, `approved` to `pending` or `rejected` to `pending` (OD-13, decided at G2 (Task 4), Option B2), and the rows of `private.status_transitions` for the artwork machine equal that set of four. All nine ordered pairs are specified. The four permitted transitions are accepted by the database for an Administrator and are represented in the transition table. The two direct pairs `approved` to `rejected` and `rejected` to `approved` are rejected by the database and absent from the transition table. The three same-status pairs `pending` to `pending`, `approved` to `approved` and `rejected` to `rejected` are not transitions: `canTransition("artwork", status, status)` is false for each, they are absent from the transition table, and an update that leaves the status unchanged is accepted by the database as a no-op that leaves `reviewed_by` and `reviewed_at` unchanged. The database side is checked over all 9 ordered pairs inside rolled-back transactions in an Administrator context, and the database stamps the review metadata only on the four permitted transitions. Only an Administrator can change the status.

**Validates: Requirements 7.8, 7.9**

### Property 3: Public readers see exactly the published rows

*For any* generated set of Content_Tables rows with arbitrary `published` values and *for any* settings rows with arbitrary `is_public` values, a select by a simulated Anonymous_User and a select by a simulated Authenticated_User who is not an Administrator each return exactly the rows with `published = true` (or `is_public = true`) and no others. Each run is a rolled-back transaction. The settings rows are synthetic test rows with generated keys, so the property does not depend on any entry in the settings registry (OD-15).

**Validates: Requirements 12.1, 12.2, 13.1, 21.4**

### Property 4: Setting keys are accepted if and only if they match the key format

*For any* string, the settings key schema accepts it if and only if it matches `^[a-z][a-z0-9_.]{0,63}$`.

**Validates: Requirements 9.2**

### Property 5: A zero-row write is never a success

*For any* write response from the client, the repository helper returns a successful Result only when the response has no error and at least one affected row, and returns a failed Result with code `not_found` or `forbidden` when no error is present and zero rows were affected.

**Validates: Requirements 14.7**

### Property 6: Upload acceptance is exactly size, real type and consistency

*For any* byte sequence, declared MIME type and filename, `validateUpload` accepts it if and only if its length is between 1 and 8,388,608 bytes inclusive, its leading bytes identify JPEG, PNG or WebP, and the declared MIME type and extension (when present) name that same type. Every rejection is a failed Result with code `validation`.

**Validates: Requirements 16.1, 16.2, 16.3, 16.4**

### Property 7: Object paths are safe and independent of the client filename

*For any* client-supplied filename, submission identifier and verified type, the generated artwork path matches `submissions/{submission_id}/{uuid}.{ext}` with a lower-case hexadecimal UUID and an extension from the allowed set, and contains no character or substring of the client filename.

**Validates: Requirements 16.5, 16.6**

### Property 8: Configuration errors never reveal a value

*For any* set of environment values (including secret-like strings) that makes validation fail, the thrown `ConfigError` message names only variable names and contains none of the supplied values.

**Validates: Requirements 17.8**

### Property 9: The proxy matcher selects only admin and auth paths

*For any* request path, the proxy matcher matches it if and only if the path is `/admin` or `/auth`, or begins with `/admin/` or `/auth/`. No public path from `businessConfig.routes` matches.

**Validates: Requirements 18.2, 18.5**

### Property 10: Error mapping is total and repositories never throw for expected failures

*For any* Postgres SQLSTATE code, PostgREST code, HTTP status or unknown error shape returned by the client, `mapSupabaseError` returns an `AppError` whose `code` is one of the eight allowed codes, and a repository call returns a failed Result and does not throw.

**Validates: Requirements 19.4, 19.5**

### Property 11: App_Error messages never contain raw error text

*For any* raw database error message, detail, hint, table name or constraint name, the resulting `AppError.message` equals the fixed sentence for its code and contains none of the raw text.

**Validates: Requirements 19.6**

### Property 12: Mapping a valid record to a row and back returns the original

*For any* valid Spec 03 Service, LookbookItem or Testimonial record that has a Supabase-backed image, mapping it to a row and back yields a record equal to the original, and mapping any valid row yields a record that the matching Spec 03 Zod schema accepts. The generator produces `permission_record_id` values in the database format `^[A-Za-z0-9._-]{1,64}$` and image dimensions that are positive integers within the database integer range (OD-07d and OD-07e). A Spec 03-valid value outside that contract is covered by a separate example test that expects a `validation` error and no rewriting.

**Validates: Requirements 19.10**

### Property 13: The test guards refuse every unsafe target, configuration or connection

The Tier 2a pre-connection and post-connection conditions below are tested in Task 17.2. The Tier 2b guard sentence later in this property is retained as a future requirement and is deferred; Task 17.2 does not prove or claim that Tier 2b property.

Two conditions are kept apart. **Pre-connection.** *For any* combination of repository scan result, environment values (including `NODE_TLS_REJECT_UNAUTHORIZED` and any `PGSSL*` variable), Database_URL text, allowlist contents (including absent, empty, malformed and unreadable allowlists), Supabase URL host and Database_URL host, the pre-connection guard returns "proceed" if and only if the Tier_1_Scan reports no violation, `NODE_TLS_REJECT_UNAUTHORIZED` is not `0`, no `PGSSL*` variable is set, the Database_URL parses as a PostgreSQL connection URL with no explicitly disabled TLS mode and no TLS option outside the verified list (empty until the implementation-time review), the effective TLS configuration can be established with certificate-chain and hostname verification on and nothing weakened or silently replaced, the allowlist is well formed and non-empty, and both hosts match an allowlist entry exactly. In every other case it returns "abort" before any connection is opened, with no fallback or default, and the result never contains the Database_URL or its password. The conditions are evaluated in the order of Requirement 24.22 (scan, TLS variable, `PGSSL*`, allowlist fixture, URL parse and host match, TLS configuration, remaining checks), and a missing Database_URL aborts the Tier 2a run whatever the scan reported (Requirement 24.24). No approval reminder token exists (O2). *For any* Tier 2b run, the guard rejects before any request unless the scan passes, the TLS variable is not `0`, the allowlist fixture holds a nail-up-dev entry, the Supabase URL host equals the allowlisted API host and the Publishable_Key is present, and it rejects whenever `NAILUP_DEV_DATABASE_URL` is set. **Post-connection.** *For any* evidence reported by the client after a connection is opened, the harness proceeds to run a test statement if and only if the evidence shows an encrypted connection with an authorized certificate. Missing, unavailable or negative evidence closes the connection and fails closed. The property is checked against a reference predicate and fake clients. It does not establish how the installed `pg` driver behaves, which remains unverified until the implementation-time review.

**Validates: Requirements 21.19, 21.20, 23.10, 24.13, 24.16, 24.19, 24.22, 25.6, 25.7**

## Supplemental Windows operating boundary and local CLI investigation (2026-12-29)

This dated supplement preserves the historical OD-21 and OD-26 records and the earlier proposed Mac-only boundary in `tasks.md`. The latest explicit user instruction makes Wipro-managed Windows the primary development machine and supersedes the earlier Mac-only proposal as the future operating preference. It does not itself approve or execute any remote operation. Applicable Wipro policy must first be confirmed by the user; no policy finding has been made here.

### Controlling operating conditions

- The user must confirm that Wipro policy permits Nail Up personal-project development, access to nail-up-dev, local storage of the required development credentials, and use of the selected terminal and IDE before those credentials are configured or used on the device.
- If permitted, the user may configure the application’s public Supabase development variables on Wipro Windows and may access only nail-up-dev for approved development operations. The personal Mac remains an alternative, not a required execution location.
- The user may run an approved Remote_Operation personally, or Kiro/Copilot may execute one from Wipro Windows only after a separate, explicit Operation_Approval for that specific operation and target. Every remote operation, including dry runs and read-only checks, retains its own approval. Credential availability does not authorize an operation.
- No production access or production operation is authorized. TLS verification, DLP, device-management controls and other security controls must not be bypassed. Credentials must not be printed, pasted into chat, committed or exposed in logs.
- The only authorized target remains nail-up-dev. Applied migrations remain immutable; corrections use a new forward-fix migration. The existing prohibition on `migration repair` and other prohibited operations remains. Privileged account provisioning remains a Dashboard task on the owner's Mac under Requirement 23.13.
- These conditions supersede the earlier pending Mac-only proposal for future operations, but do not rewrite the historical OD-26 option (d), which accepted that a URL supplied as a CLI argument is visible in the CLI process argument list. That exposure is a known limitation, not a claim that the credential is confidential from device administrators or security software.

### Installed Supabase CLI 3.8.0 evidence and limits

The local inspection was read-only. No Supabase CLI command was executed, no help command was run, no credential or `.env` file was opened, and no database or network connection was made.

- `package.json` pins `supabase` to `3.8.0`. `node_modules/supabase/package.json` identifies the package version and its optional platform packages; `node_modules/@supabase/cli-windows-x64/package.json` also identifies version `3.8.0` and the official `supabase/cli` repository.
- `node_modules/supabase/dist/supabase.js` is the installed launcher. It uses `SUPABASE_CLI_BINARY_OVERRIDE` to select a binary and starts that binary with `process.argv.slice(2)`. This confirms that arguments supplied to the launcher are forwarded to the native CLI; it does not establish a safe, argument-free Database_URL input.
- `node_modules/supabase/README.md` describes `--remote` for acting on a linked project and shows remote migration/type-generation examples. It does not establish a supported Database_URL environment-variable, file, or standard-input interface. The package's native Windows binary is compiled and its implementation is not available as readable source here. The `SUPABASE_DB_URL` string noted in the earlier Task 18.2 record is not proof of a supported remote input or of safe handling.
- The existing OD-26 record and prior CLI-reference investigation record the URL form of `--remote` and accept its process-argument exposure for the permitted uses listed in Task 7.2. The current local package evidence does not independently prove every native command option or establish a safer alternative. No argument-free Database_URL method is conclusively established. Do not use a linked-project or account-authentication mode: `supabase login`, `supabase link`, personal access tokens and Management API authentication remain prohibited by the existing requirements.
- The installed package metadata, JavaScript launcher and README do not establish native CLI TLS certificate-chain or hostname-verification behaviour, nor whether the Go CLI binary uses Node's `NODE_TLS_REJECT_UNAUTHORIZED`. TLS behavior remains unverified. A TLS or certificate error is a stop condition; no verification bypass or weakened setting is permitted.
- The local package does not provide the native CLI output grammar needed to prove a complete redactor. The output-redaction requirement remains a blocker for any credential-backed operation until a reliable, fail-closed method is established and validated with synthetic positive and negative cases. Synthetic tests alone cannot establish completeness while the actual output grammar remains unknown. Raw CLI output must not be sent to chat or persisted in logs.
- Requirement 23.6 still requires command and flag verification against the installed CLI help and official CLI reference before relying on a CLI operation. That verification was not performed in this documentation step because no CLI command may be executed here.

### Application environment boundary

The current application needs only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for its Supabase client. `lib/supabase/env.ts` reads and validates only those literal public variable names; `lib/supabase/public.ts` and the server/proxy clients use the same public configuration. `lib/supabase/server.ts` is marked `server-only`, but it still uses the publishable key and does not read a database connection string or service-role/secret key. The `NEXT_PUBLIC_` values are intentionally public and may be included in browser bundles.

If Wipro policy permits configuration, use the existing Next.js local environment mechanism (for example, an ignored `.env.local`) for only those two public development values. The inspected `.gitignore` ignores `.env`, `.env*.local`, `.env.development`, `.env.production` and `.env.test`. Do not put the Database_URL, its password, or a Supabase secret/service-role key in any application `.env*` file, `NEXT_PUBLIC_` variable, browser bundle, or ordinary Next.js runtime. No `.env` or `.env.local` contents were inspected. The Database_URL remains an operator-only credential for separately approved test/CLI operations under Requirements 23 and 25; it is not application configuration. This foundation currently has no server-only secret-key use. Any future need for a privileged credential requires a separate reviewed design and approval and must keep the credential in server-only code and out of client imports.

### Remaining gates before Task 18.2

The user's confirmation of Wipro policy compatibility is outstanding. Installed CLI help/flag verification, native TLS behavior, a conclusive safe Database_URL input method, and reliable CLI-output redaction are not established by this inspection. The recorded OD-26 argument exposure does not remove these unresolved verification and redaction gates. Task 18.2 remains unchecked; each future remote step still requires its own explicit Operation_Approval and must target only nail-up-dev.

## Supplemental upstream v3.8.0 source findings: URL input, TLS and output (2026-12-29)

This additive section corrects two statements above without deleting them: the CLI is **not** a Go binary and its implementation **is** readable. Installed `supabase@3.8.0` is a TypeScript/Effect CLI (`apps/cli`) compiled to a native binary; its source is available at the official `supabase/cli` tag `v3.8.0` (commit `edb86b937cc7130d711efe9f4e3015289c31dc5b`), under `apps/cli/src/`. The statements above that the source is unavailable and that the CLI is Go-based are superseded by this section; the TLS-behavior statement there is superseded only as to the design intent shown below. Everything here was read from source; **no CLI command was run, no `.env` or credential was read, and no connection was made.** Source reading shows design intent, not behavior on this machine.

### Verified from source (v3.8.0)

- **Database_URL input.** `command-internal/target/target-flags.ts` and `remote-value.ts` accept `--remote=<url>` for `db push` and `migration list` (target policy `selectable`; a `postgres://` or `postgresql://` value is parsed as `DbUrl` only where `dbUrl:true`). The hidden `--db-url` flag is a deprecated alias. No flag, file or standard-input form for the URL itself exists in the files read. The URL is therefore an argument, as OD-26 recorded. `resolve-target.ts` holds it as an Effect `Redacted` value and `target-flags.ts` omits it from suggested follow-up commands.
- **Password and role from the environment (libpq fallback).** `command-internal/db-config.parse.ts` (`PARSE_ENV_NAMES`, `parseConnectionString`) fills an omitted user, host, port, database, password and passfile from `PGUSER`, `PGHOST`, `PGPORT`, `PGDATABASE`, `PGPASSWORD`, `PGPASSFILE`, and `db-config.layer.ts` `resolveDbUrl` calls it with `layeredParseEnv(projectEnv)`. A URL without a password therefore resolves it from `PGPASSWORD`. A URL password overrides it. This keeps the password (and, if `PGUSER` is used, the username) out of argv. It is source-verified only for the `--remote=<url>` path of the commands read; it is **not** an approved input method (see Requirement 7 proposal) and its end-to-end behavior is unexecuted.
- **Project `.env*` is also read.** `layeredParseEnv(projectEnv)` layers the project `.env*` files (`loadProjectEnvValues`) under the shell environment, so a `PG*` value in a project env file would be consumed by the CLI. `PG*` values must never be stored in any project env file.
- **`SUPABASE_DB_URL` is not a remote input.** No read of `SUPABASE_DB_URL` for a remote target occurs in the files read. `SUPABASE_DB_PASSWORD` applies only to the linked-project path, which needs `supabase link` or account authentication (the Management API login-role mint, `db-config.layer.ts`) and so remains prohibited. `--password` is documented as not used for a database URL.
- **Echo and redaction in the URL path.** `resolveDbUrl` redacts the password in a parse-failure message with `redactConnectionString` (`db-config.parse.ts`), which only redacts a `user:password@` authority password and `password=` keyword values; it does **not** redact a username, a percent-encoded form that is not in the authority, or a `?password=` query value. The target is announced as `custom Postgres (host:port)` (`target-identity.ts` `renderDbUrlTarget`), which contains the host (which includes the project reference) and port but not the credentials. The `--debug` global flag writes debug logs to stderr; its content was not read and `--debug` must not be used.
- **TLS design intent.** `command-internal/supabase-tls.ts` `pinSupabaseTls` applies `sslmode=require` with the bundled Supabase root CA (promoted to certificate verification by the driver and `pg_dump`) to a remote connection whose host is a hosted Supabase database or pooler host of the active built-in profile, **only if no `sslmode` is set from any source**. A set `sslmode` (including from `PGSSLMODE` or the URL) returns the connection unchanged, so any such value replaces the pin. `connect-errors.ts` `SUGGEST_CA_VERIFICATION` suggests `PGSSLROOTCERT` for a TLS-inspecting proxy **and also suggests `PGSSLMODE=require` to skip certificate verification; that suggestion is prohibited here.** A non-hosted host, a custom domain or an unrecognized host skips the pin, so the target host must be a Supabase database or pooler host of nail-up-dev.
- **Consent.** `db push` (without `--dry-run`) asks hosted-mutation consent (`db-push-core.ts` `requireTargetMutationConsent`); `--yes` (`YesFlag`) answers it. `--dry-run` classifies the command as read and does not apply migrations.

### Output formats established from source

- `db push --dry-run`: stderr `DRY RUN: migrations will *not* be pushed to the database.`, then `Would push these migrations:` followed by the `confirmPushAll` list (its rendering was not read); stdout `Remote database is up to date.` when nothing is pending, otherwise `Finished supabase db push.` (ANSI-styled in text mode). Optional lines name roles, seeds and vault secrets (`Would create custom roles …`, `Would seed these files:`, `Skipping migrations …`).
- `db push --yes`: the consent prompt, then the apply progress (not read), then `Finished supabase db push.`; `Schema migrations are up to date.` when none are pending.
- `migration list`: stdout is a Glamour table (`renderGlamourTable`) with columns Local, Remote, Time (UTC) in `migration list` text mode; the structured result is `{migrations:[{local,remote,time}], message:"Migrations listed"}`.
- Not established: whether `-o/--output json` is accepted for `db push` and `migration list` on v3.8.0 (a per-command `outputFormats` override was not read), the exact `confirmPushAll` and Glamour table rendering, the apply-progress lines, error-text formats, the stream (stdout/stderr) of the target-announcement line, and what `--debug` emits. No real or fixture output exists.

### Output-redaction design (approved 2026-12-29; implemented in `tests/supabase/support/cli-output-extractor.ts`)

**User decision (2026-12-29):** Path 2 approved. The allowlist extractor is implemented using the success-path structures established by the exact-version v3.8.0 source investigation and synthetic fixtures. The mandatory boundaries of this approval are:

1. Never expose raw stdout or stderr to the conversation, logs, reports or diagnostic output.
2. Never attempt to parse, scrub or selectively redact failure messages.
3. For every non-zero exit status, return only `OUTPUT_WITHHELD` regardless of output content.
4. For every unrecognised, malformed, incomplete, truncated or unexpected output, withhold the entire output.
5. Only extract explicitly allowlisted success information from structures supported by the v3.8.0 source investigation.
6. Never fall back to displaying raw output when parsing or validation fails.
7. The existing fixed outcome tokens and unexpected-change indicators are preserved.
8. **Synthetic fixtures validate the fail-closed contract and approved success structures only. They do not prove the complete real CLI output grammar, which remains partly unestablished (failure output is variable, the target-announcement stream is unknown, `--output-format json` behaviour for `db push` stderr is unestablished, Windows encoding is unverified). The first approved read-only CLI run against nail-up-dev (RMAP step 3) is the validation point for the real grammar.**

**Design.** An allowlist extractor (`tests/supabase/support/cli-output-extractor.ts`) with these properties:

- **Input:** a `CliRunResult` carrying `exitCode: number`, `stdout: string` and `stderr: string`. The caller captures output without forwarding raw content; raw strings are discarded after extraction.
- **Output:** a `CliExtractResult` discriminated union: `{ ok: true; outcome: CliOutcome; versions: string[]; unexpected: UnexpectedChanges }` or `{ ok: false; reason: RedactionCode }`. No raw string ever appears in either branch.
- **Outcome tokens (from success-path source evidence):** `UP_TO_DATE` (stdout `Remote database is up to date.\n`), `DRY_RUN_PENDING` (stderr contains `DRY RUN: migrations will *not* be pushed to the database.`), `FINISHED` (stdout contains `Finished supabase db push.`), `LISTED` (migration list JSON parsed), `OUTPUT_WITHHELD` (failure or unrecognised).
- **Migration version extraction:** 14-digit strings matching `^\d{14}$`. The raw version string is never placed in a diagnostic. **Option A decision (2026-12-29):** `hasExtraMigrations` is always `false` in the value returned by `extractCliOutput`. The extractor is a pure function with no file-system access; it cannot compare versions against local migration files. The RMAP caller is responsible for comparing every version in `result.versions` against `listLocalMigrationVersions()` and treating any absent version as an unexpected migration (see the RMAP step 3 note in `tasks.md`). This resolves the contradiction between the previous line 1203 (which implied comparison inside the extractor) and line 1204 (which said indicators are derived from CLI output only); the two statements are replaced by this single authoritative rule.
- **Unexpected-change indicators:** boolean flags `hasRoles`, `hasSeeds`, `hasVault`, `hasExtraMigrations` derived from allowlisted dry-run lines only. `hasExtraMigrations` is always `false` from the extractor; local-inventory comparison is a RMAP caller responsibility (Option A, above).
- **ANSI stripping:** done before all pattern matching; raw ANSI sequences are never in output or diagnostics.
- **Fail-closed rule:** any deviation from the exactly specified success structure withholds the entire output. This includes: a non-zero exit code (even if output looks correct), output over a size cap (64 KB per stream), any line matching a credential pattern (`://`, `@`, `password=`, `%40`, `%3A` in a URL-like context), an unrecognised stdout line, a parse exception, a type mismatch in the JSON structure, or an empty stdout where content is expected.
- **No raw content in diagnostics:** `RedactionCode` values are fixed strings (`"nonzero-exit"`, `"stdout-unrecognised"`, `"stderr-unrecognised"`, `"credential-pattern"`, `"size-exceeded"`, `"parse-error"`, `"output-withheld"`). No exception message, raw line, URL fragment, host name or SQL text appears in any returned value.

### Local-only envelope adapter (2026-12-31)

The local adapter (`tests/supabase/support/cli-output-adapter.ts` and `cli-output-adapter.entry.mjs`) accepts a three-line envelope on standard input, with exactly one final LF and no extra lines:

```text
EXIT <canonical decimal exit status 0-255>
STDOUT <canonical standard Base64 of captured stdout bytes>
STDERR <canonical standard Base64 of captured stderr bytes>
```

An empty Base64 payload is valid for either stream. The Node entrypoint reads at most 262,144 envelope bytes (and detects an additional byte as oversized); the pure TypeScript parser independently rejects input strings longer than 262,144 UTF-16 code units. Base64 must use the standard alphabet, have canonical padding and re-encode byte-for-byte; decoded streams must be valid UTF-8. The existing extractor then limits each decoded stream to 65,536 JavaScript string code units (despite its byte-cap comment). The adapter decodes only in memory and calls the supplied `extractCliOutput` with `{ exitCode, stdout, stderr }`; it does not run the CLI, inspect arguments or environment, or access credentials.

The adapter emits only a projection of validated extractor fields: for success, `ok: true`, one of `UP_TO_DATE`, `DRY_RUN_PENDING`, `FINISHED` or `LISTED`, 14-digit versions, and the four boolean unexpected-change indicators; for extractor rejection, `ok: false` and a fixed `RedactionCode`. Malformed envelopes and extractor exceptions or invalid results emit only a fixed `ADAPTER_RESULT fail:<code>` line. Non-zero CLI status and unrecognised output are handled by the extractor and yield only its safe fixed-reason result with a failing adapter status. Raw stdout/stderr are never printed or persisted by the adapter.

The implemented invocation contract is `node tests/supabase/support/cli-output-adapter.entry.mjs` with an envelope on stdin; the entrypoint source also documents shell redirection from `envelope.txt`. Runtime probes used synthetic envelopes on stdin, not an actual envelope file or CLI capture. This does **not** establish a safe real-CLI capture procedure: `envelope.txt` would contain reversible Base64 of the raw streams if used for that purpose. Task 18.2's step 4 says to capture the real CLI streams without display and pass them to the extractor, but no approved, implemented bridge currently produces this envelope without displaying or persisting raw CLI output. The real binary's complete stream grammar also remains unvalidated. Until both the capture bridge and operation-specific prerequisites are resolved, the adapter is ready for synthetic use only, not for the real RMAP dry-run.

### Injectable in-memory child-process capture core (2026-12-31)

`tests/supabase/support/cli-output-capture.ts` adds `captureChildOutputWith(startChild, extract)`. The caller-supplied starter returns a child-like object with piped stdout/stderr, close/error events and a kill method; the starter must not echo, log, tee or persist either stream. The bridge itself has no `node:child_process` import, no default launcher, command or argument input, file or logging API, or RMAP command. This keeps process execution injectable while tests provide only synthetic event emitters.

The bridge retains at most 65,536 bytes in a preallocated in-memory buffer for each stream. A stream error, process error, malformed stream chunk, or overflow clears those buffers, requests `SIGKILL` and returns a fixed failure line. A close with a signal, null status or invalid status is treated as abnormal and withheld. On an ordinary close, it forms the existing Base64 envelope in memory, checks the 262,144-byte envelope ceiling, and calls the existing `adapterMainWith(extract, envelope)`. The adapter then delegates output classification to the existing extractor; no extraction or redaction grammar is duplicated. A nonzero numeric exit is passed to the extractor, which withholds stream contents; unknown and malformed success output likewise yields only the extractor's safe rejection.

The stdin `.mjs` entrypoint remains available for an already-formed envelope and is not removed or superseded; the capture core reuses its adapter function without routing bytes through terminal stdin. The bridge tests use synthetic child/stream event emitters only. No OS child process or CLI was launched. At the time of this capture-core record there was no production starter; the later local starter is documented below. Neither component closes Task 18.2's real-output capture, CLI grammar, or operation-approval prerequisites.

### Production-starter readiness assessment (2026-12-31; before local implementation)

The capture core can accept a real child-process object, but no production starter exists. A future starter should be a one-operation launcher, not a generic command runner:

- **Executable identity:** resolve the pinned `supabase@3.8.0` platform package's native binary from a fixed absolute package path (the documented macOS arm64 path is `node_modules/@supabase/cli-darwin-arm64/bin/supabase`); verify the resolved path and package provenance against the lockfile and fail closed on mismatch. Do not use `PATH`, the npm shim, shell command strings or `SUPABASE_CLI_BINARY_OVERRIDE`; the shim's override can substitute a binary. This resolution policy itself has not been implemented or verified.
- **Operation and arguments:** expose no executable or arbitrary argument parameters. Build only the exact, separately approved `db push --dry-run` argument vector for the approved nail-up-dev target, with `shell: false`; reject all other operations and flags. OD-26 option (d) accepts the URL-in-argv exposure for permitted commands, including this dry-run, but still requires a separate Operation_Approval. Do not use proposed Option B unless the user separately approves it.
- **Streams and status:** start with stdin disconnected and stdout/stderr piped (never inherited, teed or redirected to files); use the existing bounded capture core; await `close` for the final code and signal; emit no child error message. On launch/stream error or overflow, request termination and return only a fixed failure. On nonzero exit, pass the bounded streams and status through `adapterMainWith` so the existing extractor withholds them. Do not change the extractor grammar.
- **Environment and output:** use a reviewed minimal environment and fixed working directory, not a spread of the launcher process environment; keep the existing TLS and preflight restrictions. The parent may write only the adapter's safe result to its own stdout. It must not print child streams, error messages, command arguments, or credential-bearing diagnostics, or write raw streams/envelopes to files or logs.

**What synthetic checks can establish:** immutable executable/argument selection and spawn options when asserted against an injected fake; memory limits, close/error/signal handling, termination requests, extractor routing, fixed output grammar, and absence of file/log output. They cannot establish that the packaged binary at runtime is authentic or actually selected, how the real CLI routes/formats output, the real target announcement, or its TLS/connection behavior. Those runtime facts require the separately approved real `db push --dry-run` operation; any unrecognized output must remain withheld, not trigger an automatic grammar expansion.

**Approval status:** Task 7.2 records OD-26 option (d) as selected, with argv exposure accepted for its listed commands; it does not authorize a run. Section H Option B (`PGUSER`/`PGPASSWORD`, host-only URL and CA parameters) remains a proposal, and Proposed Requirements 7–9 remain unapproved. Task 18.2's listed user decisions/preconditions remain open: approval to materialize the CA file, approve or reject Option B, provide only the O1 path through the established process (never to Kiro in this assessment), and a separate Operation_Approval naming the executor and the exact nail-up-dev dry-run. The executor/machine must follow the latest recorded RMAP instruction; the branch name alone does not choose it. No approval or prerequisite is inferred here.

### Fixed local CLI starter (2026-12-31; implementation only)

The user approved implementation and synthetic tests of this component only. The production entrypoint was not invoked, and this record grants no CLI, credential, or remote-operation authority.

- **Executable resolution:** `tests/supabase/support/cli-output-starter.ts` supports only Darwin arm64. It derives the repository root from its own module path and resolves the absolute `node_modules/@supabase/cli-darwin-arm64/bin/supabase` file. Before returning it, the resolver checks the root `supabase@3.8.0` dependency, the CLI and native-package lockfile versions, resolved registry paths and integrity strings, the native optional dependency, Darwin/arm64 metadata, installed package metadata, non-symlink package/binary entries, executable mode, and exact real paths. It never uses `PATH`, the npm shim, or `SUPABASE_CLI_BINARY_OVERRIDE`. The lockfile integrity is for the package tarball; the installed executable bytes were not independently hashed or run.
- **Input and operation:** the sole runtime input is an explicit connection URL. Validation allows only `postgres:`/`postgresql:`, the exact `nail-up-dev` database host from the non-secret project allowlist, the default/5432 port, `/postgres`, nonempty user and password, and no query or fragment. The URL is bounded to 4,096 characters and rejected on control/space characters. It is passed as one `--remote=<url>` argument; no URL or credential is returned in a result or diagnostic. The fixed argv is exactly `db push --dry-run --remote=<url>`; no caller-supplied executable, command, argument vector, flag, or working directory is accepted. Query parameters remain disallowed, including TLS overrides.
- **Working directory and environment:** each run creates a private temporary project root and symlinks only `supabase/config.toml` and the repository's `supabase/migrations` directory. Its project tree has no project `.env*` files. The temporary root is also the child `HOME`; its separate `tmp` directory is `TMPDIR`. The child receives only `HOME`, `TMPDIR`, `NODE_ENV=production`, `NO_COLOR=1`, `TERM=dumb`, and fixed `PATH=/usr/bin:/bin`; no parent environment is spread or read for a URL. The temporary tree is removed after capture. The CLI's actual handling of project files and runtime environment remains unverified because it was not run.
- **Child and output:** the production entrypoint uses `node:child_process.spawn` with the verified absolute path, fixed argv, `shell: false`, `stdio: ["ignore", "pipe", "pipe"]`, fixed `windowsHide`, and the constructed working directory/environment. Child streams remain piped to `captureChildOutputWith`; no raw bytes, envelope, URL, argument string, or child error is logged, printed, or written by the starter. Existing stream caps, termination requests, status handling, adapter projection and extractor grammar remain authoritative. The function returns only the adapter's safe result or a fixed failure.
- **Synthetic evidence:** `tests/cli-output-starter.test.ts` injects fake child streams and never calls `runNailUpDevDryRun` or starts an OS process. It covers the installed path/lock checks and path rejection; exact argv/options; target rejection; safe projection for success; empty stdout; nonzero exit; unknown/malformed output; launch/process/stream/abnormal-close failures; overflow and kill requests; credential canaries; temporary-tree cleanup; and no logging, terminal forwarding, or raw-stream file writes.
- **Limits:** synthetic tests do not establish that the installed binary's bytes are authentic, that real CLI output matches the extractor grammar, the real target announcement, TLS behavior, `.env` lookup behavior outside the controlled project root, or connectivity. The adapter remains synthetic-only with respect to real CLI output until a separately approved operation validates those runtime facts. Task 18.2 remains unchecked.

### Remaining blockers and unverified items

- No remote operation has been executed; native macOS (and formerly Windows) behavior of the PG* environment fallback, TLS hostname verification for the CLI's default pinned path, and Windows/Wipro certificate store or any inspection proxy are unverified.
- The environment-variable password is visible to the same user's processes and to administrators, so it is a reduced exposure, not confidentiality.
- **Output redaction: implemented and locally validated against synthetic fixtures.** The real CLI output grammar remains partly unestablished (see boundaries 8 above). The redaction gate is open for the first approved read-only RMAP operation. After that operation, the actual output is compared with the allowlist; any deviation withholds the output and blocks further operations until the grammar is extended or the user decides.
- Wipro policy compatibility remains unconfirmed by the user (applies to the Windows development path; this Mac environment has no such restriction).

## Supplemental v3.8.0 trace: PGUSER/PGPASSWORD, project env, TLS and output fixtures (2026-12-29, second investigation)

Same boundaries as the preceding section: official `supabase/cli` tag `v3.8.0` source and tests only; no CLI run, no `.env`/credential read, no connection. Paths below are under `apps/cli/src/`; line numbers are those of the v3.8.0 files. **Each label separates verified source behavior, test evidence, and unvalidated proposals.** Wipro policy is unconfirmed.

### A. Verified source behavior: `--remote=<url>` resolution (shared by `db push` and `migration list`)

1. `commands/db/push/push.handler.ts` (`dbPush`) and `commands/migration/list/list.handler.ts` (`migrationList`) both call `resolveTarget` / `resolveTargetAndRegisterLinkedProject` (`command-internal/target/resolve-target.ts`, `resolveTarget`: `case "DbUrl"` → `{kind:"db-url", url: Redacted.make(...)}`), then `DbConfigResolver.resolveConnection`. A `postgres://`/`postgresql://` value is classified `DbUrl` by `parseNamedRemote` (`target/remote-value.ts`, `DB_URL_PATTERN = /^postgres(ql)?:\/\//i` in `remote-vocabulary.ts`). So **both commands** take the same path.
2. `command-internal/db-config.layer.ts`: `resolveConnection` handles `target.kind === "db-url"` at ~line 1074 by calling `resolveDbUrl` (line 905). `resolveDbUrl` (a) reads `config.toml` through `readDbConfig`, (b) loads project env values with `loadProjectEnvValues` (line 913), (c) calls `parseConnectionString(dbUrl, layeredParseEnv(projectEnv))` (line 914), (d) classifies local vs remote, and for a remote target applies `pinSupabaseTls(conn, profile)` (line 958). No Management API call is made on this path (`--db-url`/URL target never builds the platform API layer).
3. `command-internal/db-config.parse.ts`: `layeredParseEnv` (line 405–414) builds a lookup over exactly 16 names (`PARSE_ENV_NAMES`, lines 19–36, including `PGUSER`, `PGPASSWORD`, `PGHOST`, `PGPORT`, `PGDATABASE`, `PGPASSFILE`, `PGSSLMODE`, `PGSSLROOTCERT`, `PGSSLCERT`, `PGSSLKEY`, `PGSSLPASSWORD`, `PGSERVICE`, `PGSERVICEFILE`, `PGCONNECT_TIMEOUT`, `PGAPPNAME`, `APPDATA`) as `shell.get(name) ?? projectEnv[name]`. A value set in the shell wins over a project file. `libpqEnv` (line ~145) treats an empty value as unset.
4. Username (`parseUrlConnectionString`, lines 544–553): a `?user=` query value (even empty) → URL userinfo user → service `user` → `defaultOsUser(env)` (line 874) = `PGUSER` (non-empty) → OS account (`os.userInfo().username`) → `"postgres"`. A URL with no userinfo and a non-empty `PGUSER` therefore resolves the user from `PGUSER`; **if `PGUSER` is empty or unset, the OS account name silently becomes the user.**
5. Password (lines 665–680 and `resolveLibpqPassword`, lines 291–304): `?password=` → userinfo password (present only when the userinfo contains `:`) → service `password` → `PGPASSWORD` (non-empty) → `.pgpass` (`PGPASSFILE`, or `passfile=`, or the default `~/.pgpass`) → empty. A URL with no `:` in its userinfo (or no userinfo) uses `PGPASSWORD`.
6. Host and port (lines 609–639): `?host=` → URL host → service → `PGHOST` → default; port similar with `PGPORT`. Database: `?dbname=` → path → service → `PGDATABASE` → user. A project env file could therefore silently change host, port, database, user or password if the corresponding shell variable is unset.
7. **Project env loading** (`shared/config/cli-config-env.ts`, `loadCliProjectEnvFiles`, lines 106–140; `candidateDotenvFilenames`, lines 76–81): for `SUPABASE_ENV` (default `development`) the files `.env.development.local`, `.env.local`, `.env.development`, `.env` are read, first under `supabase/` and then in the working directory; the first writer of a key wins, and a key the shell already sets (even empty) is not taken from a file. These include `.env.local`, which this project uses for the public Next.js variables. Only the 16 `PARSE_ENV_NAMES` above (plus `env(VAR)` references in `config.toml`) influence this path, but **any `PG*` value in any of those files would be consumed silently**. Whether a shell variable set to the empty string actually shadows a file value depends on `Config.String` handling of empty env values in `layeredParseEnv`, which was not established; do not rely on empty-string shadowing.

**Conclusion (source-verified, not executed):** a URL such as `postgresql://<db-host>:5432/postgres` with `PGUSER` and `PGPASSWORD` in the shell environment is supported by the parser for both `db push` and `migration list`, and keeps the username and password out of argv. The host, port and database remain in argv. It is not an approved method (see the proposed Requirement 7 in `requirements.md`).

### B. Limits of the approach

- **Process arguments:** URL host/path/query remain visible in argv; username/password do not. Putting `PGUSER`/`PGPASSWORD` in the process environment moves the secret to the environment block, which is readable by the same user's processes, administrators, EDR/endpoint software and crash tooling. This is reduced exposure, **not secrecy**, and Windows runtime behavior is unverified.
- **Accidental inheritance:** unrelated project env files can supply `PG*` values (item 7). Mitigations to be validated before use: set all 16 names explicitly in the session (the shell wins), ensure no project env file defines a `PG*` name (the file contents were not inspected; the user must check this themselves without sharing values), and keep `PGSSLMODE` and `PGSSLROOTCERT` unset unless separately approved.
- **`.pgpass` fallback:** an unset or empty `PGPASSWORD` falls through to `PGPASSFILE`/`~/.pgpass`, and an unset `PGUSER` falls through to the Windows account name. A credential mistake therefore sends the wrong identity rather than failing locally.
- **Windows mechanism (proposal only):** session-scoped variables set in the PowerShell process from a prompt (for example `Read-Host -AsSecureString` converted only inside the process), removed at the end of the session, never `setx`, user/machine-level variables, profiles, files or the project directory. Whether Wipro policy permits this is unconfirmed. Whether PowerShell command history, transcription, or endpoint software captures it is unverified.
- **Terminal, diagnostic and crash output:** `connectFailureMessage` (`command-internal/connect-errors.ts`, lines 370–373) prints `failed to connect to \`host=<host> user=<user> database=<db>\`` — the **username and host appear in failure output**; the password is not in that message, and a parse failure echoes the URL through `redactConnectionString`, which redacts only the authority password and `password=` values. The `--debug` flag output, native crash reports and child-process diagnostics were not examined. `--debug` must not be used.
- **No guarantee:** none of the above can be proved to prevent exposure to a determined local observer.

### C. TLS (verified from source; Windows/Wipro behavior unverified)

Encryption and certificate validation are separate here.

1. **Pinning** (`command-internal/supabase-tls.ts`, `pinSupabaseTls`): for a remote connection whose host is a hosted database host (`db.<ref>.supabase.co`) or a pooler host of the active profile (tests in `supabase-tls.unit.test.ts` lines 15–40, including case/trailing-dot variants and rejection of `db.x.evilsupabase.co`, `db.ref.supabase.co.evil.com`), **and only when `conn.sslmode === undefined`**, it sets `sslmode = "require"` and the bundled Supabase root CA (`sslrootcertInline`). If `sslrootcert` is already set it sets `require` and keeps that file instead. Any other host, and any connection with a `sslmode` from the URL, `PGSSLMODE` (including via a project env file) or a service file, is returned unchanged.
2. **Driver mapping** (`command-internal/db-connection.sql-pg.layer.ts`: `sslOptionFor` lines 433–472, `sslConfigsFor` lines 487–513, CA loading lines 756–778): `require` **with** a CA is promoted to `verify-ca` → `rejectUnauthorized: true`, chain verified against the supplied CA **only** (Node's `ca` option replaces the default trust store), with `checkServerIdentity: () => undefined`, so the **hostname is not verified**. `verify-full` verifies chain and hostname. `require` **without** a CA, `prefer`, and unset → `rejectUnauthorized: false` (encrypted, **not validated**). `prefer`/unset additionally falls back to plaintext after a TLS negotiation failure or SQLSTATE `28000` (`permitsPlaintextDowngrade`, lines 113–114, 873). `disable`/`allow` use plaintext (first for `allow`). The unit and integration tests (`db-config.integration.test.ts` lines 589–631) show that a Supabase host with no `sslmode` resolves to `sslmode: "require"` plus the bundled CA, that an explicit `sslmode=disable` is left as `disable`, and that a non-Supabase host resolves with no `sslmode`.
3. **Findings.** For a correctly named Supabase host with no `sslmode` anywhere: encrypted, chain validated against the bundled Supabase CA, hostname not checked, no plaintext fallback. For an unrecognized host or any `PGSSLMODE`/URL `sslmode` other than `verify-ca`/`verify-full`: certificate **not** validated; `disable` means no encryption. A `PGSSLMODE=require` without a CA is encrypted but unvalidated (the CLI's own `SUGGEST_CA_VERIFICATION` text recommends it; prohibited here). `PGSSLMODE`, `?sslmode=` and `PGSSLROOTCERT` in a project env file would silently alter this.
4. **Custom CA or inspecting proxy:** the pinned bundle replaces, rather than adds to, the Node trust store, so a corporate TLS-inspecting proxy's certificate would **fail** validation (a stop condition). `PGSSLROOTCERT` (or `?sslrootcert=`) substitutes another CA file; trusting a corporate CA that way is a trust change requiring separate approval, and it also would not add hostname checking. Whether the Wipro network performs inspection is unknown.
5. **Unverified:** the contents and validity of the bundled CA templates, `isDirectDbHost` internals beyond its test cases, and actual behavior on this Windows machine.

### D. Integration-test and fixture evidence (what it does and does not prove)

All hosts tests are mocked: `commands/db/push/push.integration.test.ts` and `commands/migration/list/list.integration.test.ts` use a fake `Output` (separate `stdoutText`/`stderrText`), a fake `DbConnection`, and a fake or real resolver; **none runs the compiled binary or a real Postgres**. `commands/db/push/push.e2e.test.ts` (2,130 bytes) was fetched but its behavior was not analyzed beyond its size; it is not treated as evidence.

- `db push` success, text mode: `out.stdoutText` is exactly `"Local database is up to date.\n"` (lines 337, 353, 560, 617, 640, 921; a remote analogue `"Remote database is up to date.\n"` at line 1042); after an apply, stdout `toContain("Finished")` and `toContain("supabase db push")` (lines 378–379, a substring test), stderr `toContain("Applying migration 20240101000000_test.sql...")` (line 377).
- Dry run: stderr `toContain` of `DRY RUN: migrations will *not* be pushed to the database.` (line 423), `Would push these migrations:` (424) and the file name (425); `Would create custom roles`, `Would seed these files:` (1224–1227). These are substring checks, not whole-stream captures. The list lines are ` • <name>` (`command-internal/db-push-core.ts`, `confirmPushAll`, lines 35–36), with `bold(name)` conditionally ANSI-styled.
- Consent: prompt text `"Create custom roles, apply 1 migration and seed 1 file?"` with default false (lines 695–698); under `--yes`, stderr `Confirmed by --yes: Create custom roles, apply 1 migration and seed 1 file` (lines 717–719); a dry run asks nothing (725–736). Hosted consent appends ` on <target>` (`hosted-consent.ts`, lines 109–113), where the target is the announced `custom Postgres (host:port)` text for a URL target.
- JSON mode: `success` messages with `upToDate`, `dryRun`, `migrations: ["20240101000000_test.sql"]`, `seeds`, `roles` (lines 359–365, 847–864; `db-push-core.ts` lines 204–210, 289–295).
- `migration list` text: `stripAnsi(stdout)` is matched with `toContain` for `Local DB`/`Remote`, `Time (UTC)` and backtick-wrapped versions such as `` `20240101000000` `` and an empty cell `` ` ` `` (lines 204–256); the table shape is defined by `renderGlamourTable` (`output/glamour-table.ts`: a blank line, `"  "`, a header row, a dash separator, data rows, a blank line; cells padded, separated by `|`) and `list.format.ts`. JSON mode: `JSON.parse(stdout)` deep-equals `{migrations:[{local,remote,time:"2024-01-02 00:00:00"}], message:"Migrations listed"}` (lines 260–271) — a real exact-structure assertion, but on mocked rows.
- Failures: `DbPushApplyError.message` equals exactly `"ERROR: boom (SQLSTATE 42601)\nAt statement: 0\nBOOM"` and the multi-line caret/Detail/Hint form (lines 1157–1200) — an exact structure, but **it echoes the failing SQL statement text and server detail text**, so it is variable, not a closed grammar. Repair suggestions are asserted not to contain the secret (line 500).
- ANSI: colors are gated by `supportsColor` (`command-internal/colors.ts`, lines 15–30: `NO_COLOR` non-empty disables color; `FORCE_COLOR` is not honored); the migration-list tests strip ANSI before matching.
- The consent, target-announcement and top-level error envelope formats beyond the strings above were not read or are variable (`connectFailureMessage` text, driver causes, `HostedMutationConsentRequiredError` text, `Initialising login role...` is absent on a URL target).
- **What the fixtures prove:** the exact strings the handlers emit through the `Output` abstraction in mocked runs. **What they do not prove:** the byte-exact stdout/stderr of the real binary, stream routing at the process level, the exact target-announcement line and stream, `--output-format json` envelopes and error shapes, behavior under `--yes` with a real prompt gate, Windows newline/encoding behavior, or any failure output.

### E. Can a fail-closed allowlist parser be specified now? — No (not completely)

The success-path structures for `migration list` (JSON object) and `db push` (the strings above, with `NO_COLOR=1`) are partly specified, but the complete input grammar is **not** established: (1) failure output is variable and embeds the username, host, driver text and SQL; (2) the target announcement/banner line, its stream and the JSON-mode error envelope are not read; (3) whether `-o json` or `--output-format json` changes `db push` stderr (the plan and progress lines are `output.raw` calls) is not established; (4) no real captured output exists; (5) behavior on interruption, partial writes and Windows encoding is unknown. A redactor must not be implemented until these are established from additional exact-version source or approved synthetic fixtures.

**Proposed (unvalidated) design, to be reconsidered once the missing items are known:** run only on an approved machine, with `NO_COLOR=1`, capture stdout and stderr separately in memory as bytes, never printing either. Accept stdout only if it is exactly one of: for `migration list`, a single JSON object `{migrations:[{local,remote,time}], message:"Migrations listed"}` whose fields match `^\d{14}$|^$` and the `YYYY-MM-DD HH:MM:SS` pattern; for `db push`, the exact lines `Remote database is up to date.` or `Finished supabase db push.`. Accept stderr only as an ordered set of exact lines from the closed list `DRY RUN: migrations will *not* be pushed to the database.`, `Would push these migrations:`, ` • <14-digit>_<snake_case>.sql` and `Applying migration <14-digit>_<name>.sql...`, plus the consent line `Confirmed by --yes: Apply 1 migration on custom Postgres (<host>:<port>)` where host and port are compared with the configured expected values, which are not echoed. Every other byte, line, stream, multi-line block, unrecognized version, extra role/seed/vault line, or an input over a small size cap yields only `OUTPUT_WITHHELD`. The process exit status is reported separately as `EXIT_ZERO` or `EXIT_NONZERO`; a non-zero exit is **always** reported as a withheld failure with no text, even when the output looks recognized; an interrupted or truncated run (missing terminal line, EOF mid-line, signal) is also withheld. Raw output is never a fallback. Synthetic positive/negative tests must be written before any use. Not implemented and not approved.

### F. Status after this investigation

`PGUSER`/`PGPASSWORD` is source-verified as a candidate for further consideration only. Output redaction remains unresolved. TLS is verified in design for a correctly named Supabase host with no `sslmode` set anywhere, but hostname checking is absent and Windows/Wipro behavior (including inspection proxies) is unverified. No remote operation, credential, `.env` content or CLI execution was involved. Task 18.2 and Task 18 remain unchecked.

## Supplemental finding: TLS hostname verification and PG* isolation (2026-12-29, third investigation)

Local source and non-secret synthetic experiments only. Upstream `supabase/cli` tag `v3.8.0`; `apps/cli/package.json` declares `pg ^8.23.1` and `pg-copy-streams ^7.0.0`, and `pnpm-lock.yaml` resolves `pg@8.23.1`, `pg-connection-string@2.14.1`, `pg-pool@3.14.0`. The installed npm wrapper is `supabase` 3.8.0 (a launcher around a native binary, not independently inspected). The `pg` and Node `tls` source were not read; statements about them are from CLI code comments and general `node:tls` semantics and are marked **unverified at the dependency level**.

### A. TLS findings (each earlier statement re-checked)

1. **Chain validation is enabled only when `rejectUnauthorized: true` is produced.** `sslOptionFor` (`command-internal/db-connection.sql-pg.layer.ts`, lines 433–472) yields it for `verify-ca` and `verify-full` only; `require` (without CA), `prefer` and unset yield `rejectUnauthorized: false`. `sslConfigsFor` (lines 487–513) promotes `require` + a CA to `verify-ca`. **Confirmed.**
2. **Hostname verification** is controlled by the Node `tls` `checkServerIdentity` option passed through the `pg` driver's `ssl` object. The CLI sets `checkServerIdentity: () => undefined` for `verify-ca` (lines 455–463, comment: "skips hostname verification"), and leaves Node's default identity check for `verify-full` (lines 466–468). The behavior therefore originates in **CLI code** (selecting the option); the check itself is **Node `tls`** (via `pg`, unverified here). **Confirmed for the CLI side.**
3. **The bundled-CA pin yields `verify-ca`, hence no hostname check.** `pinSupabaseTls` (`supabase-tls.ts`, lines 25–36) sets `sslmode: "require"` plus the bundled CA only when `conn.sslmode === undefined`; `require` + CA becomes `verify-ca`. **Confirmed: default hosted path = chain validated, hostname NOT verified.** A server presenting any certificate that chains to the bundled Supabase CAs for any hostname would be accepted; this does not prove the server is the intended `nail-up-dev` host.
4. **`sslmode` from any source disables the pin** (line 26), so it also disables the bundled CA. **Confirmed.**
5. **A supported combination that verifies both chain and hostname exists in code:** `sslmode=verify-full` (URL query or `PGSSLMODE`) **plus** a CA supplied with `sslrootcert` (URL query or `PGSSLROOTCERT`, file read at lines 756–778). With `verify-full` the pin is not applied, so no CA is bundled; Node's `ca` option, when given, replaces the default trust store. Without a CA, trust falls to Node's default store, which is not shown to contain the Supabase CA (**unverified**), so a handshake would probably fail (a fail-closed outcome, not a bypass). The CLI documentation of this combination was not located; it is supported by code only.
6. **Not established (blocking inputs):** (a) ~~resolved by synthetic test — see section G below~~: the nail-up-dev server certificate SAN was confirmed as `DNS:db.heedhjdqzkfdspaufagx.supabase.co` in a previous session via `openssl s_client`; (b) ~~resolved by synthetic test — see section G below~~: the macOS arm64 Bun 1.5.0 CLI binary's BoringSSL TLS stack was tested with synthetic certificates and correctly enforced hostname verification under `sslmode=verify-full`; (c) how the CA file would be obtained and stored (it is a trust-configuration change needing separate approval: the Supabase root CA in `supabase-ca-templates/*.ts` is public upstream, its fingerprint is verified — see section G below — but saving it as a local file is a trust-configuration action and must not be done without the user's explicit approval).
7. **Windows certificate store / custom CA / proxy:** nothing in the CLI path reads the Windows certificate store; the pinned or supplied `ca` replaces the default trust, and `NODE_TLS_REJECT_UNAUTHORIZED` is not referenced in the files read (the project's own rule remains: stop if it is `0`). A TLS-inspecting proxy re-signs with a corporate CA that is neither in the bundle nor in a Supabase-only `sslrootcert`, so validation would fail (correctly; a stop condition). Trusting a corporate CA by adding it to `sslrootcert` would make hostname verification trust the proxy and **is not authorized**. `--dns-resolver https` (`db-dns.ts`: Cloudflare `https://1.1.1.1/dns-query`) sends DNS lookups to a third party and must not be used; with it, `servername` keeps hostname checking against the original host (lines 358–403, 700–713).
8. **Prohibited as solutions, and not proposed:** `sslmode=require`, `prefer`, `allow`, `disable`, `rejectUnauthorized=false`, `NODE_TLS_REJECT_UNAUTHORIZED=0`, or any verification bypass.

**Classification (updated by section G synthetic test results):** hostname verification under `sslmode=verify-full` is **now demonstrated** on the macOS arm64 Supabase CLI binary (Bun 1.5.0 / BoringSSL) using synthetic certificates — see section G. The default pinned path (`verify-ca`) still does not check hostnames, so it remains unacceptable for remote use. The `verify-full` + `sslrootcert` candidate configuration is confirmed to enforce chain and hostname verification on this binary and platform. **Remaining blocking items before any real remote operation:** (1) the Supabase Root 2021 CA file must be saved to a path outside the workspace — a trust-configuration decision needing the user's explicit approval; (2) the credential-delivery method (URL-in-argv under existing OD-26 option (d), or the proposed PGUSER/PGPASSWORD approach) must be approved; (3) the first real CLI connection to nail-up-dev is itself the validation of the certificate SAN and of the binary's TLS behavior against the actual server — this cannot be performed locally and requires RMAP step 3 Operation_Approval.

### B. PGUSER/PGPASSWORD isolation findings

- **Source (confirmed):** only the 16 `PARSE_ENV_NAMES` are read by the connection parser; an explicit shell value beats the project `.env*` value for the same name (`layeredParseEnv`); `.env*` files are read from `supabase/` and the project root. Therefore a child environment built **from scratch** (not inherited) that defines *every* name the parser reads either with the intended value or leaves it undefined removes parent-shell leakage, but **does not stop a project file from supplying a name left undefined** (e.g. `PGSSLMODE`, `PGHOST`). The source offers no switch to disable project env loading in v3.8.0 (none found); isolation from project files must therefore be achieved by verifying (by the user, without sharing values) that no such name appears in those files, or by running with a working directory that has no `.env*` files — not yet proven to be supported by `--workdir` (**unverified**).
- **Synthetic experiment (Windows PowerShell 5.1.26100):** a `System.Diagnostics.ProcessStartInfo` with `UseShellExecute=$false`, `Environment.Clear()` and only `PGUSER`/`PGPASSWORD` (synthetic values, only their lengths were printed) gave a child containing exactly those `PG*` variables and not the parent's `PGHOST`; the parent shell did not receive the child's variables, and `Remove-Item Env:` cleared the parent value. **Verified:** per-child environment scoping and non-inheritance of unrelated parent `PG*` variables are technically feasible with `ProcessStartInfo`. **Caveat:** clearing the whole environment also removes variables a native binary may need (`SystemRoot`, `USERPROFILE`, `APPDATA`, `TEMP`, `PATH`); which are required was not tested with the real binary.
- **Command line:** no credential is in argv with this method; host, port, database and any TLS query parameters remain in argv.
- **Files, history, logs:** achievable only if the secret is obtained at run time by a secure prompt (not typed on a command line, not placed in scripts, `.env`, transcripts or `Set-PSReadLine` history); PowerShell transcription, script-block logging and endpoint tooling are **outside our control and unverified**.
- **Retention:** the child's environment ends with the child process; the parent variables in the experiment were removed explicitly. A crash or forced interruption cannot be shown to leave no copy (crash dumps, memory).
- **Limits:** this protects only against accidental exposure (history, output, files, inheritance). It does **not** protect against administrators, endpoint-security software, process or memory inspection, or crash reporting; environment variables are not secret from them.

**Feasibility:** isolation of `PGUSER`/`PGPASSWORD` to a short-lived child process is technically feasible, with the residual risks above.

### C. Proposed Windows invocation design (not implemented; not approved)

1. **Preconditions (all must hold or stop):** Wipro confirmations done; Requirements 7 and 8 approved; separate `Operation_Approval` for the exact operation; hostname-verification path demonstrated and approved; `NODE_TLS_REJECT_UNAUTHORIZED` not `0`; the user has confirmed (without sharing values) that no `.env*` under `supabase/` or the project root defines any of the 16 names.
2. **Launcher:** a PowerShell session started by the user, not an agent, builds a `ProcessStartInfo` with `UseShellExecute=$false`, an explicit minimal environment (documented allowlist of required system variables, plus `PGUSER`, `PGPASSWORD`, `NO_COLOR=1`, and a TLS configuration chosen only from the approved set), `RedirectStandardOutput/Error=$true`, no shell string interpolation of secrets.
3. **Secret acquisition:** from a secure prompt in that process; never from argv, files, the clipboard-to-log path or chat; wiped from variables after the child starts.
4. **Arguments:** `--remote=postgresql://<host>:5432/postgres?sslmode=verify-full&sslrootcert=<approved CA file>` style host-only URL, with the exact host fixed to the approved `nail-up-dev` host and compared before launch; no `--debug`, no `--dns-resolver https`, `--yes` only for an approved mutation.
5. **Output:** both streams read as bytes into memory only; never echoed; passed to a fail-closed allowlist parser **that does not yet exist**; until it exists, nothing from a credential-backed run may be shown, so remote operation stays blocked.
6. **Interruption:** a `try/finally` kills the child process tree, drops buffers, clears variables; a timeout is mandatory; an unrecognized exit or truncated output is reported only as a fixed failure token.
7. **TLS:** chain and hostname verification via `verify-full` plus an approved CA file; any TLS error ends the run; no weakening. Not guaranteed to work (see A.6).
8. **Cannot be guaranteed:** secrecy from administrators/EDR/memory/crash dumps; absence of logging by Wipro tooling; that the native binary needs only the allowlisted variables; that no project `.env*` interferes; that the Supabase certificate carries the expected hostname.

### D. Status

Hostname verification: **demonstrated on macOS arm64 binary with synthetic certificates (section G); real nail-up-dev connection still requires RMAP step 3**. Default TLS path (verify-ca): **not acceptable for remote use** (no hostname check). `verify-full` + `sslrootcert`: **confirmed to enforce both chain and hostname verification on this binary — CA file and delivery-method approval still required**. `PGUSER`/`PGPASSWORD` isolation: **technically feasible with residual risks; proposed, not yet normative**. Output-redaction gate: **locally implemented and tested (see `tests/supabase/support/cli-output-extractor.ts`)**. Wipro policy questions: **not applicable on personal Mac**. CA provenance: **verified (see section G)**. **Remaining blockers:** (1) user approval to save the CA file outside the workspace; (2) user approval of the credential-delivery method; (3) O1 (credential-file path); (4) RMAP step 3 Operation_Approval. Task 18.2 and Task 18 remain unchecked; Proposed Requirements 7, 8 and 9 remain unapproved.

## Supplemental finding: executable runtime, driver sources and later releases (2026-12-29, fourth investigation)

Source, package-metadata and release investigation only. The installed executable was never run (it was read as bytes, plus Windows file metadata). No credentials, `.env`, connection or CLI invocation were involved. Evidence classes are labelled: **[installed]** local package/binary facts, **[CLI src]** CLI v3.8.0 source, **[dep src]** dependency source at the lockfile version, **[runtime src]** Bun source, **[later]** later-release source, **[unverified]**.

### A. What actually runs on Windows

- **[installed]** `node_modules/supabase` 3.8.0 contains only `dist/supabase.js`, a Node shim that spawns `node_modules/@supabase/cli-windows-x64/bin/supabase.exe` (121,995,776 bytes) with `stdio: "inherit"`. The shim honours an environment variable `SUPABASE_CLI_BINARY_OVERRIDE` that substitutes any executable path; it must be confirmed unset before any run (names only).
- **[installed]** `supabase.exe` file metadata: ProductName `Bun`, CompanyName `Oven`, version 1.5.0; embedded strings include `Bun v1.5.0 (9749a871a) Windows x64`, `$bunfs`, `node:tls`, `checkServerIdentity`, `rejectUnauthorized`; no Go build markers; Authenticode status **NotSigned** (relevant to Wipro endpoint controls). The CLI `package.json` build scripts use `bun scripts/build-binary.ts` **[CLI src]**. Conclusion: the executable is a **Bun 1.5.0 compiled binary**; its TLS is Bun's `node:tls` implementation, **not Node.js and not Go**. The TypeScript source path is therefore the right code, but Bun, not Node, interprets it. The embedded `pg` version inside the bundle **cannot be read from the binary reliably**; the lockfile resolves `pg@8.23.1` **[unverified for the shipped bundle]**.

### B. TLS path re-verified from dependency and runtime source

- **[dep src]** `pg@8.23.1` `lib/connection.js` `upgradeToSSL` (lines 96–135): builds `{socket, host, ...ssl}` (spreading the CLI-supplied `ssl` object, so `rejectUnauthorized`, `ca` and `checkServerIdentity` pass through unmodified), sets `servername = host` when `host` is not an IP (lines 121–125), and calls `tls.connect(options)` via `lib/stream.js` (`getSecureStream`, lines 26–28). `pg` adds no identity-check override and no `rejectUnauthorized` default. `pg-pool@3.14.0` (`index.js` lines 69, 241) copies and forwards the options to `new Client(options)` unchanged. `pg-connection-string@2.14.1` only parses a connection string: it affects TLS only for `sslmode`/`sslrootcert` in the **URL**, and the CLI's own URL (`buildConnectionUrl`, `db-connection.sql-pg.layer.ts` lines 381–397) carries only `options`, not `sslmode`. `pg@8.23.1` `connection-parameters.js` lines 85 and 25–37: **if the CLI supplies no `ssl` option, `pg` itself reads `PGSSLMODE` from the process environment** (a second path to check; unverified which CLI cases leave `ssl` undefined).
- **[CLI src]** `sslOptionFor` (lines 433–472): `verify-ca` → `rejectUnauthorized: true` **and `checkServerIdentity: () => undefined` (identity check replaced by a no-op)**; `verify-full` → `rejectUnauthorized: true` with the runtime default identity check (no `checkServerIdentity` supplied); `require`/`prefer`/unset → `rejectUnauthorized: false`; `disable`/`allow` → no TLS. `require` plus a CA is promoted to `verify-ca` (lines 503–510). `sslrootcert` file content or the bundled inline CA is passed as `ca` (lines 756–778, 454). The pin applies only when `sslmode` is unset; any URL `sslmode`, `PGSSLMODE` (including via a project `.env*`), or service-file `sslmode` prevents the pin and the bundled CA.
- **[runtime src]** Bun `bun-v1.5.0` `src/js/node/tls.ts`: the client path honours `options.checkServerIdentity` (lines 653–657: custom function if given, else the built-in `checkServerIdentity`, defined line 358), honours an own-property `rejectUnauthorized` ahead of `NODE_TLS_REJECT_UNAUTHORIZED` (lines 666–668: the environment variable applies **only** when `rejectUnauthorized` is absent; the CLI always sets it on TLS paths), and passes `checkServerIdentity`, `builtinCheckServerIdentity`, `rejectUnauthorized` and `servername` to the native upgrade (lines 949–971). **[unverified]** The native (Zig/C++) code that actually invokes the identity check and the certificate-chain check was not read, nor does anything establish which hostname it compares (`servername` versus `host`); Bun's root-store behaviour on Windows (whether it reads the Windows certificate store) was not established.

**Independent results for 3.8.0:** (1) chain verification runs for `verify-ca`/`verify-full` and for the pinned default, against the supplied CA only; (2) the identity check is **replaced with a no-op** for `verify-ca` and the pinned default (so no hostname verification there), and is **left to the runtime default** for `verify-full`; (3) hostname verification therefore **does not run on the default pinned path**; it should run for `verify-full`, with native enforcement **unverified**; (4) `sslrootcert`/bundled CA are loaded and passed to `tls.connect` as `ca`; (5) a URL or environment `sslmode` overrides the pin and the bundled CA.

### C. Later official releases

- **[later]** Releases newer than `v3.8.0` (2026-12-22, `latest` on npm) are **prereleases only**: `v3.8.1-beta.1`, `v3.9.0-beta.1`…`v3.9.0-beta.4` (npm `beta`), and `v4.0.0-next.156`…`v4.0.0-next.168` (npm `next`). There is **no stable release above 3.8.0**.
- Files compared byte for byte against `v3.8.0` in `v3.8.1-beta.1`, `v3.9.0-beta.4` and `v4.0.0-next.168`: `db-connection.sql-pg.layer.ts` (the `sslOptionFor` logic), `db-config.parse.ts`, `db-push-core.ts`, `cli-config-env.ts` are **identical**; `supabase-tls.ts` changed only in typing (`isBuiltinProfileName`, `ReadonlySet<ProfileName>`), with identical pin logic; `db-config.layer.ts` and `connect-errors.ts` (3.9.0-beta.4 and 4.0.0-next.168, identical to each other) add local-stack suggestions, unrelated to remote TLS; `apps/cli/package.json` keeps `pg ^8.23.1`. `glamour-table.ts` could not be compared (the path used returned a 14-byte not-found response in every tag), so list-output stability in later versions is **unverified**.
- **Conclusion:** no later official version corrects hostname verification, changes the bundled-CA handling, changes credential input, or changes the `db push` text formats compared. **No release "demonstrably resolves the TLS issue"; none is proposed.** No other version was installed or executed.

### D. Decision matrix

| | A. CLI 3.8.0 (installed) | B. Later official release | C. Other official approach |
|---|---|---|---|
| Chain verification | Yes on default pin (bundled Supabase CA) | Same code in all later prereleases | `sslmode=verify-full` + `sslrootcert` in 3.8.0: yes, against that CA |
| Hostname verification | **No** on default pin (no-op); **Yes under `verify-full`** — confirmed by section G synthetic tests on the macOS arm64 binary | **No fixing release exists** | **Confirmed by section G: hostname check runs and rejects mismatched certs under `verify-full`** |
| CA trust | Bundled CAs (staging 2021, prod 2021, prod 2025) | unchanged | CA provenance verified from official v3.8.0 source tag (section G); saving as a local file requires user approval |
| Windows evidence | Bun 1.5.0 binary, unsigned; never run here | none | macOS arm64 binary tested with synthetic certs (section G); Windows binary untested |
| Credential input | URL host + `PGUSER`/`PGPASSWORD` (candidate, unapproved); `.env*` and `PGSSL*` hazards; `SUPABASE_CLI_BINARY_OVERRIDE` hazard | unchanged | unchanged |
| Redaction implications | Real output not captured; output extractor locally implemented but not validated against real binary output | text formats compared unchanged; list format unverified | same |
| Project changes | none possible to fix | none (and unstable) | CA file + approved invocation design; CA provenance established |
| Unknowns | real nail-up-dev connection; Windows binary TLS behavior | all of A | real connection; CA file saving requires approval |

### E. Status and recommendation

**The binary-level TLS blocker is resolved for the macOS arm64 platform by section G synthetic tests.** `sslmode=verify-full` with `sslrootcert` correctly enforces both certificate-chain and hostname verification through Bun 1.5.0 / BoringSSL on this binary. The default pinned path (`verify-ca`) does not check hostnames and remains unacceptable for remote use.

**What remains before RMAP step 3:** (1) user approval to save the verified Supabase Root 2021 CA file to a path outside the workspace; (2) user approval of the credential-delivery method (OD-26 option (d) URL-in-argv already approved, or the proposed PGUSER/PGPASSWORD approach requiring a separate decision — see section H); (3) O1 (credential-file path); (4) RMAP step 3 Operation_Approval. The first real CLI connection to nail-up-dev is itself the validation of the actual server certificate and binary TLS runtime — it cannot be performed locally and is not claimed here.

**Still outstanding:** environment-variable credentials are proposed but not approved; Proposed Requirements 7, 8 and 9 remain unapproved; the SUPABASE_CLI_BINARY_OVERRIDE shim hazard must be confirmed unset before any run; `NO_COLOR=1` should be set to avoid ANSI in captured output. Task 18.2 and Task 18 remain unchecked.

## Supplemental finding: macOS Supabase CLI v3.8.0 synthetic TLS test (2026-12-29, section G)

Local synthetic test only. No real credentials, no remote database connection, no nail-up-dev operation. The Supabase CLI binary at `node_modules/@supabase/cli-darwin-arm64/bin/supabase` (Mach-O arm64, Bun 1.5.0 / BoringSSL, v3.8.0) was invoked with `--remote=<synthetic-url>` pointing at a local TCP server. All certificates were synthetic, generated with OpenSSL in a temporary directory outside the workspace. All URLs used `testuser:testpass@localhost` — no real credential was involved.

### Method

A minimal local TCP server (`node tls-server.mjs`, in `/tmp/`, now deleted) was written in Node.js to speak the PostgreSQL SSL negotiation protocol: accept a `SSLRequest` message, respond `'S'`, then upgrade the socket to TLS using the specified server certificate. This is the same code path the Supabase CLI's `pg` module exercises when it calls `upgradeToSSL`. Three certificate configurations were prepared:

1. A synthetic test CA (`TestCA`), and a server certificate with `SAN=DNS:localhost` signed by that CA.
2. A second synthetic CA (`WrongCA`) not related to `TestCA`.
3. A second server certificate with `SAN=DNS:wrong.hostname.example` signed by `TestCA`.

The CLI binary was invoked for each test via `node_modules/@supabase/cli-darwin-arm64/bin/supabase db push --remote=<url> --dry-run`, where the URL carried `?sslmode=<mode>&sslrootcert=<path>`. `pinSupabaseTls` did not engage because the host is `localhost`, not a hosted Supabase hostname. The CLI's own `sslOptionFor` function therefore used the URL's `sslmode` and `sslrootcert` directly.

### Results

| Test | `sslmode` | CA used | Server cert SAN | Observed CLI output | Conclusion |
|---|---|---|---|---|---|
| 1 | `verify-full` | Correct (`TestCA`) | `DNS:localhost` ✓ | `Connection terminated unexpectedly` — TLS handshake completed; server closed post-handshake | Chain validated and hostname accepted ✅ |
| 2 | `verify-full` | Wrong (`WrongCA`) | `DNS:localhost` | `tls error (unable to verify the first certificate)` | Chain validation rejected wrong CA ✅ |
| 3 | `verify-full` | Correct (`TestCA`) | `DNS:wrong.hostname.example` ✗ | `tls error (Hostname/IP does not match certificate's altnames: Host: localhost. is not in the cert's altnames: DNS:wrong.hostname.example)` | Hostname check correctly rejected mismatched SAN ✅ |
| 4 | `verify-ca` | Correct (`TestCA`) | `DNS:wrong.hostname.example` | `Connection terminated unexpectedly` — TLS handshake completed | Hostname NOT checked under `verify-ca`, as designed ✅ |

### What is established

- The macOS arm64 Supabase CLI binary (Bun 1.5.0 / BoringSSL) **does enforce hostname verification** when `sslmode=verify-full` is used. Test 3 is decisive.
- Chain validation works correctly under `verify-full`: wrong CA is rejected (Test 2).
- `verify-ca` does not check hostnames (Test 4), confirming the design's source analysis.
- The BoringSSL `checkServerIdentity` path is exercised by the actual compiled binary, not by Node.js or psql.

### What is not established

- Real connectivity to `db.heedhjdqzkfdspaufagx.supabase.co`. The tests used only `localhost`.
- That the nail-up-dev server certificate presents `SAN=DNS:db.heedhjdqzkfdspaufagx.supabase.co`. This was observed in a previous session via `openssl s_client` (a separate tool from the CLI binary) and is consistent with the Supabase certificate-issuance pattern, but is not established by the CLI binary itself.
- TLS behavior of the Windows (`cli-windows-x64`) binary, which was never run.
- That the nail-up-dev connection will succeed: TLS errors, network errors, and authentication errors are all possible on the first real run.

### Supabase Root 2021 CA provenance (established, no file created)

The Supabase Root 2021 CA certificate is published in the official `supabase/cli` repository under tag `v3.8.0` at path `apps/cli/src/command-internal/supabase-ca-templates/prod-ca-2021.ts`. It was fetched from `https://raw.githubusercontent.com/supabase/cli/v3.8.0/apps/cli/src/command-internal/supabase-ca-templates/prod-ca-2021.ts` and its SHA-256 fingerprint computed:

```
SHA-256: 80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA
```

This fingerprint is **identical** to the one observed in a previous session when the certificate was extracted from a live TLS connection to `db.heedhjdqzkfdspaufagx.supabase.co:5432` using `openssl s_client`. The certificate is self-signed, issued by and to `CN=Supabase Root 2021 CA, O=Supabase Inc`, valid 2021-04-28 to 2031-04-26.

**No file has been created.** Saving this certificate to a local path is a trust-configuration action that requires the user's explicit approval before it is performed. The path must be outside the workspace and outside the repository. The certificate is a public CA cert distributed by Supabase in their open-source CLI repository; it is not a secret.

## Supplemental finding: proposed PGUSER/PGPASSWORD credential-delivery decision record (section H)

This section presents the proposed Option B decision record for the user's review. It is **not approved**. Normative requirements 7, 8 and 9 remain proposed and unapproved. This record would supersede Proposed Requirement 8(a) only as stated below if approved.

### Proposed approval wording: PGUSER/PGPASSWORD credential delivery

**Scope.** This decision, if approved, amends Proposed Requirements 7, 8 and 9 for use on the personal Mac. All other conditions in OD-26 (Task 7.2), Requirements 23 and 25, and the RMAP remain in force. It does not authorize a remote operation; each operation still needs its own explicit Operation_Approval.

**Decision text (proposed; not normative until the user approves it):**

**(P-B.1) Credential delivery.** For each individually approved CLI operation on the Mac, the database credentials are supplied through `PGUSER` (database username) and `PGPASSWORD` (database password) set as session-scoped environment variables in the user's terminal only. They are never persisted to a file, never typed as command-line arguments, never passed to `--remote`, never placed in shell profiles, `.env*` files, or the credential file in O1. A `trap … EXIT` cleanup in the entry procedure unsets both variables on the success path and on every failure path, so no exit route leaves them set.

**(P-B.2) The `--remote` URL.** This proposed URL contains only the host, port, and database name: `postgresql://db.heedhjdqzkfdspaufagx.supabase.co:5432/postgres`. It carries no userinfo. It must also carry `?sslmode=verify-full&sslrootcert=<absolute-path-to-approved-CA-file>`. **This supersedes Proposed Requirement 8(a)'s prohibition on `sslmode` in the URL for this method only.** The bundled-CA pin is explicitly not used; `verify-full` with the approved CA file provides chain and hostname verification (confirmed by section G synthetic tests). No weaker TLS mode (`require`, `prefer`, `allow`, `disable`) is permitted, and the URL is constructed programmatically from the approved host constant, never from any credential-bearing value. This remains a proposed no-userinfo method and is not the selected option (d) runtime contract; the local option (d) starter requires nonempty URL credentials entered through the hidden prompt.

## Task 18.2 readiness reconciliation

This additive note clarifies which earlier RMAP blockers were superseded by later local work and which still prevent an operation. It grants no CLI or remote-operation authority.

- **Capture and output:** the local in-memory capture core and Darwin arm64 production starter are implemented and covered by synthetic tests. Earlier statements that no bridge or extractor exists are historical. The starter has never been invoked; actual CLI output grammar, target announcement, TLS against nail-up-dev and remote connectivity remain unverified. The stdin-envelope adapter remains for synthetic/already-formed input and must not be used with a file containing real CLI output.
- **Earlier TLS configuration gap (historical):** section G established with synthetic certificates that the Darwin arm64 v3.8.0 binary enforces CA-chain and hostname validation for `sslmode=verify-full` with `sslrootcert`. This does not establish the nail-up-dev server certificate or a real connection. At the time of this earlier note, the starter did not provide the approved CA path or TLS mode. The local starter was subsequently updated to require both; the default pinned `verify-ca` path does not verify hostnames and is not acceptable.
- **Recorded decisions and open approvals:** Task 7.2 selected OD-26 option (d), accepting that the full URL is visible in the CLI process arguments for permitted commands. `db push --dry-run` is permitted to be considered, but still needs a distinct Operation_Approval; the OD-26 decision is not that approval. Option B (`PGUSER`/`PGPASSWORD`) and Proposed Requirements 7–10 remain proposals, not approved input/TLS policy. The current starter requires a credential-bearing URL and rejects query parameters, so it supports neither Option B nor the proposed `verify-full` URL configuration. CA-file creation at the recorded path needs explicit approval, and O1 remains an outstanding path-only prerequisite; the file contents must never be shown to the agent.
- **Executor and platform:** the latest RMAP instruction permits a Windows path only subject to Wipro-policy compatibility, with a personal Mac as an alternative. The current starter is Darwin arm64 only and cannot run on Windows. The operation approval must name the executor and machine; if the current starter is selected, that machine must be Darwin arm64. No executor or machine is selected by this note.
- **Preflight and result:** the approved local preflight must confirm the single migration `20261229135531_private_schema_and_helpers.sql` (version `20261229135531`), Static_Migration_Check and Tier 1 status, pinned package identity, target and environment restrictions, and a P-B.4 names-only scan with no prohibited PostgreSQL environment-variable names or `PG…` config references. The scan does not require `.env*` files themselves to be absent and must not disclose values. A future approved dry-run is successful only if the existing extractor returns `DRY_RUN_PENDING`, exactly `["20261229135531"]`, and all unexpected-change indicators false, followed by an exact comparison with the local inventory and user review confirming no role, seed, vault or other unexpected changes. Non-zero exit, capture failure/overflow, unknown output, target or inventory mismatch, or TLS/certificate/auth/network error means fixed withheld output and immediate stop. No weaker TLS retry, apply, history check or query is covered.
- **Planning text reconciliation:** the old “exactly the expected four changes” preflight is superseded by checking the actual branch/status and reviewing any present local changes; it does not require recreating an obsolete change set. The earlier capture and TLS findings remain as historical evidence, subject to the later implementation and section G results above. Task 18.2 remains incomplete until its separately approved operation and all required RMAP verification steps are complete.

**(P-B.3) Entry-procedure validation (fail closed).** The entry procedure runs as a script file (never pasted inline), begins with `set +x`, and validates the credential source strictly before anything is exported: exactly one line; the Database_URL variable name prefix; a `postgres` or `postgresql` scheme; exactly one literal `@` and exactly one colon in the userinfo; non-empty username and password; a non-empty host matching the approved allowlist host after stripping an optional numeric port; a path of exactly `/postgres`; no query string and no fragment in the credential source. Percent-escapes are decoded strictly (`%` followed by exactly two hex digits); truncated or invalid escapes, control characters, and empty decoded results abort. Every rejection prints only a fixed `RESULT fail:<code>` line, never any decoded or raw credential text, and the script halts before constructing the URL or invoking the CLI. Valid input prints only fixed grammar lines (`LEN url=… user=… pass=…`, `STAGE validated`, `RESULT ok`) — lengths, never values. All 19 synthetic cases (4 valid, 15 malformed) verified: valid cases validate with credential-free argv; every malformed case halts with rc=1 and grammar-conforming output.

**(P-B.4) `.env*` isolation.** Before each operation, the user confirms — without sharing values with Kiro — that none of the 16 CLI-parsed `PARSE_ENV_NAMES` (`PGUSER`, `PGPASSWORD`, `PGHOST`, `PGPORT`, `PGDATABASE`, `PGPASSFILE`, `PGSSLMODE`, `PGSSLROOTCERT`, `PGSSLCERT`, `PGSSLKEY`, `PGSSLPASSWORD`, `PGSERVICE`, `PGSERVICEFILE`, `PGCONNECT_TIMEOUT`, `PGAPPNAME`, `APPDATA`) is defined in any project `.env*` candidate file. The check covers the development candidates (`.env.development.local`, `.env.local`, `.env.development`, `.env`) and the production candidates (`.env.production.local`, `.env.production`) under both `supabase/` and the project root, because the CLI's candidate list follows `SUPABASE_ENV`, which must be unset (defaulting to development) for the operation. The check matches `NAME=`, an optional leading `export NAME=`, and leading whitespace, and prints variable names only — never values. Any name returned stops the operation until the entry is removed. A companion names-only scan of `supabase/config.toml` (if it exists) rejects any `PG…` reference, including `env(VAR)` forms. Known limitations of the check: it covers only `.env*`-style files and `config.toml`; it cannot detect values supplied by a shell profile or an interactive session, which P-B.1's session-scoping addresses; and an unusual filename outside the candidate list would not be read by the CLI either, so it is out of scope.

**(P-B.5) Exposure disclosure.** Environment variables are not secret from administrators, endpoint-security software, process inspection, memory inspection, or crash tooling on this machine. This method removes the password from `--remote` argv; it does not make the password confidential from the operating system or other processes running as the same user. Residual channels that the procedure mitigates but cannot eliminate: shell tracing (guarded by `set +x`), shell history (values are never typed as command text; belt-and-braces `HISTCONTROL=ignorespace` with a space-prefixed invocation, or `set +o history`), terminal transcription or endpoint screen capture outside our control, and memory or crash dumps. No diagnostic command may echo `PGUSER` or `PGPASSWORD`; lengths only are ever printed.

**(P-B.6) Credential file (O1).** The existing credential file at O1 keeps its current single-line form: the Database_URL variable name assigned its full connection-string value in the URL shape already documented in the Database_URL handling section of this design (scheme, authority userinfo, host, port and database). Its format is unchanged by this decision. The entry procedure reads that file privately, extracts the userinfo components, and **percent-decodes them before assignment**, because the credential source stores reserved characters percent-encoded while the environment-variable path performs no URL decoding. The procedure creates no temporary credential-bearing files. The file contents are never shown to Kiro and are never placed in conversation text, command text or any scanned source file; this section deliberately spells the URL shape only as a description, never as a literal string.

**(P-B.7) SUPABASE_CLI_BINARY_OVERRIDE and SUPABASE_ENV.** Before each operation, the user confirms that `SUPABASE_CLI_BINARY_OVERRIDE` is not set (if it is, the operation does not proceed) and that `SUPABASE_ENV` is unset or `development`, so only the development `.env*` candidates influence connection parsing.

**(P-B.8) Remaining restrictions.** No `--debug` flag. `NO_COLOR=1` must be set so that CLI output contains no ANSI escape sequences before it is passed to the output extractor. All other RMAP preconditions, Operation_Approval requirements, and output-redaction requirements remain in force. Nothing in this proposal authorizes any remote operation.

**Hardening validation record (2026-12-30; synthetic only).** The procedure above was exercised against 19 synthetic cases in a temporary directory outside the workspace (since deleted): 4 valid (percent-encoded `@`, `:`, `/`, `%`, `+`; UTF-8 username and password; bare scheme without escapes; encoded userinfo with a port-suffixed host) and 15 malformed (empty host; missing database path; empty username; empty password; userinfo without a colon; truncated `%` escape; invalid hex escape; multiple literal `@`; multiple colon in userinfo; query string in the credential source; fragment in the credential source; host outside the approved allowlist; a two-line file; a wrong variable name; a missing variable prefix). Results: every valid case validated with a credential-free `--remote` argument value; every malformed case aborted with a non-zero exit and only a fixed `RESULT fail:<code>` line, never reaching URL construction or CLI invocation. Output was additionally asserted against a strict grammar (only fixed `RESULT`/`LEN`/`STAGE` line shapes are ever emitted), so any echoed credential value would fail the assertion. Cleanup probes confirmed `PGUSER` and `PGPASSWORD` are unset on the success path and on failure paths (a `trap … EXIT` covers all exits), shell tracing is disabled before any credential-bearing expansion, no temporary credential-bearing files are created by the procedure, and no raw CLI failure output is produced because the CLI is never started by the entry script. These tests used only synthetic values; they do not validate reading the real O1 file or any project `.env*` file, neither of which was accessed.

### Proposed entry procedure (as tested; PROPOSED / NOT APPROVED)

The following is the exact logic exercised by the 19-case synthetic matrix, preserved here so it can be independently reviewed and re-run without the deleted temporary artifacts. It is a **proposal only**: it has not been approved for real credential use, it is not an authorization for any remote operation, and it must not be run against the real O1 credential file or any project `.env*` file unless and until the user approves Option B and the operation-specific approvals that follow. Parameters are placeholders: `CRED_FILE` is the approved credential-file path (O1, once supplied), `EXPECT_HOST` is the approved nail-up-dev database host from the Approved_Project_Allowlist fixture, and `CA_PATH` is the approved absolute path of the saved Supabase Root 2021 CA file (once created with user approval). The script contains no credential literal of any kind; every credential-bearing value exists only in shell variables derived from the credential file at run time.

```bash
#!/bin/bash
# Proposed Option B credential-entry procedure (synthetic-test-validated form).
# Strict single-line credential-source validation, percent-decoding, host
# allowlist check, host-only --remote URL construction. Prints fixed grammar
# lines only (RESULT / LEN / STAGE); never any credential value. Never invokes
# the Supabase CLI itself: CLI execution belongs to the separately approved
# RMAP operation, never to this script.
set +x; set -u
CRED_FILE="$1"; EXPECT_HOST="$2"; CA_PATH="$3"

cleanup() { unset PGUSER PGPASSWORD URL_VALUE LINE rest userinfopart HOSTPART RAW_USER RAW_PASS hostonly dbpart REMOTE_URL 2>/dev/null; }
trap cleanup EXIT

fail() { echo "RESULT fail:$1"; exit 1; }

# --- strict credential-source shape validation (all checks fail closed) ---
[ -f "$CRED_FILE" ] || fail no-file
LINES="$(grep -c '' "$CRED_FILE")" || fail unreadable
[ "$LINES" = "1" ] || fail multiline
IFS= read -r LINE < "$CRED_FILE" || fail unreadable
case "$LINE" in
  NAILUP_DEV_DATABASE_URL=postgres://*|NAILUP_DEV_DATABASE_URL=postgresql://*) ;;
  *) fail bad-shape ;;
esac
case "$LINE" in *$'\n'*|*' '*|*$'\t'*) fail whitespace-or-multiline ;; esac
URL_VALUE="${LINE#NAILUP_DEV_DATABASE_URL=}"
case "$URL_VALUE" in *\?*|*\#*) fail query-or-fragment ;; esac
rest="${URL_VALUE#*://}"
userinfopart="${rest%%@*}"
HOSTPART="${rest#*@}"
case "$rest" in *@*@*) fail multiple-at ;; esac
[ "$userinfopart" = "$rest" ] && fail no-at
case "$userinfopart" in *:*) ;; *) fail no-colon ;; esac
case "$userinfopart" in *:*:*) fail multiple-colon ;; esac
RAW_USER="${userinfopart%%:*}"; RAW_PASS="${userinfopart#*:}"
[ -n "$RAW_USER" ] || fail empty-username
[ -n "$RAW_PASS" ] || fail empty-password
hostonly="${HOSTPART%%/*}"; dbpart="${HOSTPART#*/}"
[ -n "$hostonly" ] || fail empty-host
case "$HOSTPART" in */postgres) ;; *) fail unexpected-path ;; esac
printf '%s' "$hostonly" | grep -Eq '^[A-Za-z0-9][A-Za-z0-9.-]*(:[0-9]+)?$' || fail bad-host-chars
hostbare="${hostonly%%:*}"   # strip an optional numeric port before the allowlist compare
[ "$hostbare" = "$EXPECT_HOST" ] || fail host-not-approved

# --- strict percent-decoding (subshell-safe: nonzero exit = invalid escape) ---
decode_pct() {
  local s="$1" out="" i c h
  for ((i=0;i<${#s};i++)); do
    c="${s:i:1}"
    if [ "$c" = "%" ]; then
      [ $((i+2)) -lt ${#s} ] || return 1
      h="${s:i+1:2}"
      printf '%s' "$h" | grep -Eq '^[0-9A-Fa-f]{2}$' || return 1
      out+="$(printf '\x'"$h")"; i=$((i+2))
    else
      case "$c" in *[[:cntrl:]]*) return 1 ;; esac
      out+="$c"
    fi
  done
  printf '%s' "$out"; return 0
}
PGUSER="$(decode_pct "$RAW_USER")"    || fail bad-user-escape
PGPASSWORD="$(decode_pct "$RAW_PASS")" || fail bad-pass-escape
[ -n "$PGUSER" ] && [ -n "$PGPASSWORD" ] || fail decoded-empty
case "${PGUSER}${PGPASSWORD}" in *[[:cntrl:]]*) fail control-char ;; esac
export PGUSER PGPASSWORD

# --- host-only URL construction and credential-free self-checks ---
REMOTE_URL="postgresql://${EXPECT_HOST}:5432/postgres?sslmode=verify-full&sslrootcert=${CA_PATH}"
case "$REMOTE_URL" in *"@"*|*"$PGUSER"*|*"$PGPASSWORD"*) fail url-credential-leak ;; esac
for a in "db" "push" "--remote=$REMOTE_URL" "--dry-run"; do
  case "$a" in *"$PGUSER"*|*"$PGPASSWORD"*) fail argv-credential-leak ;; esac
done
echo "LEN url=${#REMOTE_URL} user=${#PGUSER} pass=${#PGPASSWORD}"
echo "STAGE validated"
cleanup
echo "RESULT ok"
```

**Provenance of the preserved procedure.** Every rule in this script is the one exercised by the hardening matrix: the single-line `grep -c ''` guard (two-line files abort), the `/postgres`-exact path rule (missing database paths abort), the port-stripped host comparison (valid port-suffixed hosts pass; non-approved hosts abort), the strict `%HH` decoder whose exit status — not a cross-subshell flag — signals truncated or invalid escapes (control characters and empty decoded results also abort), the `set +x` first line, the `trap … EXIT` cleanup covering success and every failure exit, the fixed output grammar (`RESULT fail:<code>`, `LEN url=… user=… pass=…` lengths only, `STAGE validated`, `RESULT ok`), and the URL/argv credential-free self-checks that run before any success line is printed. The script never invokes the Supabase CLI: an approved RMAP operation consumes the exported `PGUSER`, `PGPASSWORD` and `REMOTE_URL` in the user's separately approved command; this script only prepares and validates them.

**Not preserved verbatim, and why that is acceptable.** The throwaway grammar-assertion runner and the nineteen per-case fixture files were part of the deleted temporary harness. Their behaviour is fully specified by two preserved artefacts: the case list in the hardening validation record above (which names every valid and malformed input) and the output grammar asserted against the script's own fixed line shapes. An independent reviewer can regenerate equivalent fixtures from that record and re-run the preserved script against them; no tested behaviour depends on any detail absent from this section. No credential value, real file path, real host password, or `.env*` content appears anywhere in this section, and none was accessed while writing it.

### Why O1 is still required under Option B

O1 is the path to the credential file that holds the full Database_URL. Under Option B, the user reads that file privately to extract `PGUSER` and `PGPASSWORD`. The file itself does not change format and is not read by Kiro. O1 must be recorded so that the RMAP command-preparation step can reference the credential source (by path only, not value) and so the design's Database_URL handling documentation is complete.

### Conflict with Proposed Requirement 8(a) — resolved if approved

Proposed Req 8(a) says: "the URL SHALL name only a hosted nail-up-dev database or pooler host so the CLI's bundled-CA pin applies, with no `sslmode`, `sslrootcert`, `service`, `password` or `user` query parameter." This was written to restrict TLS-weakening parameters. Approving P-B.2 above explicitly supersedes that restriction for `sslmode=verify-full` and `sslrootcert` only, because those parameters strengthen (not weaken) TLS by enabling hostname verification. No `sslmode=require`, `prefer`, `allow`, or `disable` is permitted.

## Task 18.2 TLS URL support and local starter update (2026-12-31)

This source trace and code change supersede the preceding readiness note's statement that the starter cannot use the verified TLS configuration. They do not authorize a CLI run or remote operation.

### Pinned CLI v3.8.0 source evidence

The installed `node_modules/supabase/package.json` and `node_modules/@supabase/cli-darwin-arm64/package.json` identify version `3.8.0` and the Darwin arm64 native package. The installed packages contain the Node shim and native binary, not the CLI's TypeScript implementation. The authoritative implementation trace was therefore checked against the public `supabase/cli` `v3.8.0` source, which resolves to commit `edb86b937cc7130d711efe9f4e3015289c31dc5b`:

- `apps/cli/src/command-internal/db-config.layer.ts`: the `db-url` target calls `parseConnectionString(dbUrl, ...)`, then calls `pinSupabaseTls`. The pinning helper returns an explicit `sslmode` connection unchanged, so explicit `verify-full` is not replaced by the hosted-Supabase default.
- `apps/cli/src/command-internal/db-config.parse.ts`: URL `searchParams` supplies `sslmode` and `sslrootcert` (URL values take precedence over service and `PG*` fallback values); `verify-full` is in the accepted mode set and invalid modes fail parsing. Both values are returned in the `PgConnInput`; `sslrootcert` is a filesystem path, not inline certificate data.
- The same parser documents `application_name` as a forwarded PostgreSQL runtime parameter and parses `connect_timeout` as a numeric seconds value. The starter therefore permits only those two optional query keys, with local bounds on their values; other query parameters remain rejected because they can change connection selection or session behavior.
- `apps/cli/src/command-internal/db-connection.service.ts`: `PgConnInput.sslrootcert` is documented as the CA-bundle path used to verify the server certificate.
- `apps/cli/src/command-internal/db-connection.sql-pg.layer.ts`: the driver reads `cfg.sslrootcert` as UTF-8 CA contents and passes those bytes to the TLS configuration. For `verify-full`, `sslOptionFor` sets `rejectUnauthorized: true`, carries the CA and original server name, and does not replace the runtime hostname identity check. `sslConfigsFor` returns only the TLS configuration for `verify-full`, with no plaintext fallback. The `verify-ca` branch explicitly disables hostname checking and is not accepted by this starter.
- The prior section G synthetic-certificate tests recorded that the Darwin arm64 binary rejected both a wrong CA and a wrong hostname under `verify-full`. They were not rerun for this task; no CLI binary was executed here.

### Starter contract after the local-only update

`tests/supabase/support/cli-output-starter.ts` accepts only a credential-bearing nail-up-dev URL with one `sslmode=verify-full` and one `sslrootcert` whose decoded value is the exact absolute approved path `~/.supabase/nail-up-dev/prod-ca-2021.crt` under the current home directory. It additionally allows a single `application_name` and a single bounded `connect_timeout`; duplicates, absent/malformed required values, weaker modes, and all other query parameters fail before the injected child starter is called. The URL must use the allowlisted host, the default or port 5432, and database `postgres`, with nonempty well-formed percent-encoded credentials. Target failures return fixed reason categories only; no URL component is included. The path is checked lexically against that fixed absolute path; the code does not test whether the file exists or read its contents. The CLI will read the CA file when eventually invoked, so the existing CA materialization and fingerprint approval remains required.

The fixed URL still travels as the single `--remote` argument under already-recorded OD-26 option (d); that accepted exposure is unchanged. The full URL, CA path, and captured streams are not logged, persisted, or included in adapter output. The bounded in-memory capture, adapter, extractor grammar, executable resolver, target restrictions and Darwin arm64 scope are unchanged. `tests/cli-output-starter.test.ts` exercises only synthetic URLs and fake child streams; it does not invoke the production starter or launch a process.

**Option distinction:** the host-only URL plus session `PG*` variables belongs only to proposed Option B. It is not the OD-26 option (d) design and is not implemented. Under option (d), the credential-bearing URL, with only the required TLS query parameters, is passed as the single `--remote` argument.

### Remaining gates

OD-26 option (d) is already recorded, but a separate Operation_Approval for the exact `db push --dry-run` remains mandatory. Option B remains proposed and unapproved; it is not a prerequisite while proceeding under the already-selected option (d). The official CA file has since been provisioned and passed the actual local verifier (see the provisioning record below). O1 credential-source handling and the approved runtime input flow remain unresolved; the operation-specific approval must name the executor and machine. The current starter supports Darwin arm64 only. Real nail-up-dev certificate behavior, CLI output grammar/target announcement, and connectivity remain unverified. Task 18.2 remains unchecked.

### Local-only CA preflight verifier (2026-12-31)

`tests/supabase/support/cli-ca-preflight.ts` provides a read-only, dependency-injected verifier for the exact approved path `~/.supabase/nail-up-dev/prod-ca-2021.crt` and the established SHA-256 fingerprint:

`80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`

The verifier opens the exact path read-only with `O_NOFOLLOW`, checks the opened handle's metadata for a regular file, reads from that same handle, accepts only one PEM certificate block with no trailing content, parses it with Node's X.509 certificate implementation, and requires an exact `fingerprint256` match. This avoids following a final-component symlink or checking one file and reading a replacement. Path mismatch, open/metadata/read/close failure, empty or unparsable content, additional PEM blocks/trailing content, and fingerprint mismatch return only fixed failure codes. It does not expose certificate bytes or filesystem error details, log, create, repair, or change permissions on a file.

This preflight supersedes the earlier TLS-starter note that CA-path checking was lexical only: URL validation still checks the exact path lexically, and the added preflight now validates the opened file and certificate.

The starter awaits this preflight before resolving the CLI executable, preparing its temporary workspace, or starting the injected child. Its test seam accepts an injected verifier; the production entrypoint uses the read-only Node implementation. Synthetic tests inject fake metadata, bytes, parser results, and errors, and do not read the approved CA path.

This synthetic evidence verifies the local component contract only. At the time this checkpoint was recorded, no CA file had been created or read.

**Official CA provisioning and verification (2026-12-31; local-only):** following the user's explicit, limited authorization, the certificate was retrieved from `supabase/cli` v3.8.0 source file `apps/cli/src/command-internal/supabase-ca-templates/prod-ca-2021.ts` at pinned commit `edb86b937cc7130d711efe9f4e3015289c31dc5b`. The extracted certificate was independently parsed by Node X.509 and OpenSSL before installation; both reported the approved SHA-256 fingerprint `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`. It was atomically installed at `/Users/sukhbirsingh/.supabase/nail-up-dev/prod-ca-2021.crt`. Final read-only checks confirmed a regular non-symlink file owned by the current user with mode `0600`, a destination directory with mode `0700`, valid X.509 parsing by Node and OpenSSL, and the exact fingerprint. The production `verifyApprovedCaFile` preflight also returned success for the approved path. No certificate contents were displayed, logged, or persisted elsewhere.

This records only local certificate provisioning and verification. It changes no TLS/trust-store policy and does not invoke the production starter or Supabase CLI, access credentials, connect to Supabase, authorize a remote operation, or complete Task 18.2. The real CLI operation, target behavior, and remote TLS handshake remain unverified.

### Broader Task 18.2 local-readiness audit (2026-12-31; no CLI or remote operation)

The personal Mac on macOS Apple Silicon (`Darwin arm64`) was selected for and used for these local checks. The package metadata identifies root `supabase@3.8.0`, lockfile version 3, and the optional `@supabase/cli-darwin-arm64@3.8.0` package with Darwin/arm64 metadata. The starter's `resolvePinnedSupabaseCliBinary` validation and an independent metadata/path check confirmed the registry lock records, installed package identity, absolute executable path `/Users/sukhbirsingh/Desktop/prsnl_projects/Test-Nail-Up/nail-up/node_modules/@supabase/cli-darwin-arm64/bin/supabase`, regular executable file, non-symlink package and binary, and exact real paths. The executable was not run.

The non-secret allowlist fixes the target as `nail-up-dev` at `db.heedhjdqzkfdspaufagx.supabase.co`; URL validation fixes the database path to `/postgres`, permits only the default or `5432` port, requires nonempty well-formed percent-encoded credentials, and requires `sslmode=verify-full` plus the exact approved CA path. It also permits only the optional `application_name` (1-63 printable ASCII characters) and `connect_timeout` (integer 1-60 seconds) query parameters; duplicates, malformed values, and all other parameters fail closed. These optional values do not change target or TLS policy. The approved CA file passed `verifyApprovedCaFile` on this machine.

**Fixed target-validation diagnostics and in-memory URL preparation.** The Node entrypoint first reads the URL from pipe stdin, then the starter parses and prepares it only in memory before strict target validation. Preparation rejects empty/overlong/whitespace/control or unparsable input as `target-url`; fragments, duplicate query keys (including duplicate TLS keys), unknown or credential/source-selector keys, empty query segments, and invalid optional values fail as fixed `target-query`. It accepts only optional `application_name` (1-63 printable ASCII characters) and `connect_timeout` (integer 1-60 seconds), each at most once. It preserves the original scheme, userinfo, host, port, and database path without serialization, replaces any single existing `sslmode` and `sslrootcert` value, and inserts either if absent. The prepared query contains exactly `sslmode=verify-full` and `sslrootcert=/Users/sukhbirsingh/.supabase/nail-up-dev/prod-ca-2021.crt`, plus valid supported optional values. Duplicate TLS parameters are rejected, not collapsed. The prepared URL then passes the existing strict checks: `target-config`, `target-scheme`, `target-host`, `target-port`, `target-database`, and `target-credentials`. Strict `target-sslmode` and `target-ca` checks remain in place as post-preparation invariants. All failures emit only fixed categories, never URL-derived text, and occur before CA-file preflight, migration inventory, executable resolution, or child startup. A CA-file preflight failure remains `starter-ca-preflight`.

The Supabase Dashboard's **Connect > Direct connection** string is a standard PostgreSQL URI; reserved credential characters must be percent-encoded. To avoid manual query-editing errors:

1. In the Dashboard, select `nail-up-dev` and choose **Connect > Direct connection**. Use that URI only as the input to the documented hidden Terminal prompt. Do not paste it into Copilot/chat, a shell command, shell history, a saved file, or an online URL encoder.
2. Keep the URI credentials in its userinfo and preserve the Dashboard URI as provided. The local starter changes only the in-memory query: it replaces or inserts the approved TLS values above before strict validation. Thus a single `sslmode=require`, a single wrong `sslrootcert`, or either missing TLS parameter is normalized without weakening the required `verify-full` mode or approved CA path.
3. If either TLS key appears more than once, or any unsupported, unknown, credential/source-selector, duplicate, or invalid optional query key is present, the starter stops with fixed `target-query`; it does not discard or reinterpret that parameter. Correct the source URI privately or stop.

The original URL is never printed, logged, saved, or passed to the CLI. Only the prepared in-memory URL is used for the fixed dry-run; as already documented for OD-26 option (d), that prepared URL is present in the child process arguments while the CLI runs. Do not substitute another host, database, port, TLS mode, or CA path, and do not weaken the strict target checks.

**Configuration gap:** `supabase/config.toml` is absent, while the starter currently creates a symlink to that path in its isolated project. Its runtime significance has not been established without invoking the CLI; do not invoke the starter until the missing project-config behavior is resolved. No config file was created.

The only local migration SQL filename is `20261229135531_private_schema_and_helpers.sql`, so the filename-only local inventory is exactly `["20261229135531"]`. The starter now checks local `.sql` filenames before executable resolution/child startup and requires that exact unique 14-digit inventory. For captured output, it accepts only `DRY_RUN_PENDING` with the exact same version set; missing, extra, duplicate, malformed, or unexpected versions and `UP_TO_DATE` are withheld. This is a starter-specific result gate; the generic extractor grammar is unchanged. Synthetic tests also cover nonzero status, unknown/malformed output, launch/stream errors, abnormal close and overflow, all fail-closed.

**O1/path-only boundary:** no O1 path was supplied or accessed, and no credential file was opened. If an approved credential handoff later uses the existing user-managed file, O1 is only its absolute filesystem path, outside the repository/workspace; no credential value or URL is needed in chat. The records disagree about the file's line format: C13 describes a line containing only the URL value, while proposed Option B section H describes a variable assignment. Section H is unapproved and is not to be used under option (d); resolve the credential-source/input procedure before any credential-backed operation rather than infer a format. The starter itself accepts a runtime URL and does not read O1. No `.env` file or environment-variable value was inspected; the P-B.4 names-only check was not run under this task's boundary.

Focused local validation passed: 7 test files, 709 tests; Tier 1 scanner, typecheck, targeted ESLint, and `git diff --check` passed. Tests use synthetic child behavior; the production starter, CLI binary, database, and remote project were not invoked. These results do not resolve the missing project-config behavior, O1/runtime credential handoff, real CLI output/TLS behavior, or the distinct Operation_Approval for `supabase db push --dry-run` to `nail-up-dev`.

### Task 18.2 follow-up: config resolution and local URL handoff

**Pinned CLI configuration evidence (v3.8.0, commit `edb86b937cc7130d711efe9f4e3015289c31dc5b`).** The earlier configuration-gap statement above is superseded. `apps/cli/src/command-internal/db-config.read.ts` says a missing config file yields defaults; `packages/config/src/io/lib/paths.ts` treats config-probe stat failures as absent, and `packages/config/docs/cli-config-loading.md` says no config file loads as `null`. The docs also specify that all `CliConfig` keys are optional and schema defaults form the effective config. The v3.8.0 `--db-url` flag is a hidden deprecated alias for `--remote=<url>`; the starter correctly uses `--remote`. Therefore a URL-targeted dry-run does not require `supabase/config.toml`; no minimum fields or fabricated project settings are needed. A dangling symlink to the absent config target is probed as nonexistent and uses defaults, so the starter no longer creates that link.

The isolated workspace now contains only its private `tmp` directory and the `supabase/migrations` symlink to the fixed repository migration directory. Before executable resolution, the starter requires the migration directory and every entry to be regular non-symlink paths with exact real paths, then checks the exact expected migration version. Synthetic tests verify that the workspace has no config link and that symlinked migration directories/files are rejected. The migration symlink remains an intentional, exact link to the one reviewed directory; no other repository files are exposed through the workspace.

**OD-26 option (d) input handoff.** The local `.mjs` starter entrypoint accepts only FIFO/pipe stdin, bounds the URL to 4,096 bytes plus exactly one LF transport terminator, rejects empty/non-ASCII/malformed UTF-8, multiline, unterminated and oversized input, clears its byte buffer after decoding, and drops its local string reference after the starter returns. These are best-effort reference releases, not secure memory erasure: JavaScript strings are immutable, runtimes may retain copies until garbage collection, and the CLI process argument remains visible to local process inspection while the child runs. That `--remote=<url>` argv exposure is explicitly accepted under OD-26 option (d), not treated as an unresolved vulnerability. The entrypoint does not read a credential file or environment variable, persist or print the URL, or accept command/flag/workdir/executable input. The starter retains the existing target, `verify-full`, exact CA-path, CA-preflight, fixed executable/argv and output-capture gates.

**Manual interaction boundary (not performed here).** The already-approved operation is limited to one `supabase db push --dry-run` against `nail-up-dev`; it does not authorize applying migrations or any other operation. Use standalone macOS Terminal.app outside VS Code/Copilot. To open it at the actual repository root without assuming a path:

1. In VS Code Explorer, use the context menu on the top-level workspace folder and choose **Copy Path**.
2. In Finder, choose **Go > Go to Folder…** (Command-Shift-G), paste that locally copied folder path, and press Return. Verify the folder is the active `nail-up` workspace by its top-level `package.json`, `supabase/` and `tests/`.
3. In Finder, move to the parent folder (Command-Up) and select the `nail-up` folder. Choose **Services > New Terminal at Folder**. If that service is unavailable, enable **System Settings > Keyboard > Keyboard Shortcuts > Services > Files and Folders > New Terminal at Folder**, then repeat.
4. In the new Terminal window, run `pwd -P`, `git rev-parse --show-toplevel`, `git branch --show-current` and `node --version`. Continue only if the first two paths are identical, the branch is `mac`, and Node reports `v26.0.0`.

The draft below repeats those repository, branch, entrypoint and Node-version checks before it reads terminal input. It fails closed unless the physical current directory is exactly the Git root, the support directory resolves inside that root, the root `package.json` parses to the exact package name `nail-up`, and the entrypoint and its registration module are regular non-symlink files at their expected repository paths. The original grep-style ERE was unescaped and matched the actual package, but could also match a nested `"name"` property; the draft now parses the JSON root property instead. The `/usr/bin/env` invocation removes inherited `BASH_ENV`, `SHELLOPTS` and `BASHOPTS` only for this child; Bash profiles/rc files are disabled, history and tracing are disabled inside it, and no user shell configuration is changed. A harmless echo-off test and a harmless echo-restoration test run before the Database URL prompt. `read -r -s` suppresses input echo; the terminal's original settings are restored and verified before Node starts, and the EXIT trap retries restoration on ordinary exit, failure, HUP, INT, QUIT, TERM and TSTP.

The final handoff uses Bash's builtin `printf` in a real pipeline: `printf '%s\n' "$nailup_url" | node ...`. The URL is read only from `/dev/tty`, is not part of the shell's invocation arguments or history, is not exported, and is not written to a file. Bash 3.2.57 on macOS supplies pipe/FIFO-style stdin to Node for this pipeline; this is validated by `tests/supabase/support/cli-output-stdin-pipe.test.sh` using only a synthetic value. The FIFO requirement in the entrypoint is unchanged. The pipeline's last command is Node, so `$?` immediately after it is the entrypoint's exit status; the shell variable is unset immediately afterward and again by EXIT cleanup.

Do not manually edit the Dashboard URL's query. Enter the complete PostgreSQL URL on one line at the hidden prompt; the Node starter prepares the approved TLS query in memory after the pipe bridge decodes input and before strict target validation. Reserved or non-ASCII credential characters must be percent-encoded in the URL; do not enter literal whitespace, CR, or additional lines. The wrapper itself appends the single LF transport terminator, which the bridge removes before URL validation. `starter-input` means the bridge received no pipe bytes or rejected the byte framing/encoding before calling the starter; it does not identify which input condition occurred. The entrypoint now reports unexpected setup/import exceptions as the separate fixed `starter-runtime` code.

```bash
/usr/bin/env -u BASH_ENV -u SHELLOPTS -u BASHOPTS /bin/bash --noprofile --norc -s <<'BASH'
set +o history
set +x
unset nailup_url package_name echo_probe echo_confirmation restore_probe restore_confirmation
unset entry_capture entry_output entry_status entry_line node_status STARTER_RESULT_LINE STARTER_RESULT_EXIT STARTER_COMPLETION_MARKER

current_root=$(/bin/pwd -P) || exit 1
repo_root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 1
branch=$(git branch --show-current 2>/dev/null) || exit 1
support_root=$(cd tests/supabase/support 2>/dev/null && /bin/pwd -P) || exit 1
if [ "$current_root" != "$repo_root" ] ||
   [ "$support_root" != "$current_root/tests/supabase/support" ] ||
   [ "$branch" != "mac" ] ||
   [ ! -f package.json ] ||
   [ -L package.json ] ||
   [ ! -f tests/supabase/support/cli-output-starter.entry.mjs ] ||
   [ -L tests/supabase/support/cli-output-starter.entry.mjs ] ||
   [ ! -f tests/supabase/support/cli-output-starter-register.mjs ] ||
   [ -L tests/supabase/support/cli-output-starter-register.mjs ] ||
   [ ! -f tests/supabase/support/cli-output-starter-result.sh ] ||
   [ -L tests/supabase/support/cli-output-starter-result.sh ]; then
  printf '%s\n' 'Repository verification failed; no operation started.' >&2
  exit 1
fi
if [ "$(node --version 2>/dev/null)" != "v26.0.0" ]; then
  printf '%s\n' 'Node version verification failed; no operation started.' >&2
  exit 1
fi
package_name=$(node -e 'const fs=require("node:fs"); const manifest=JSON.parse(fs.readFileSync("package.json","utf8")); process.stdout.write(typeof manifest.name === "string" ? manifest.name : "");' 2>/dev/null) || {
  printf '%s\n' 'Package manifest verification failed; no operation started.' >&2
  exit 1
}
if [ "$package_name" != "nail-up" ]; then
  printf '%s\n' 'Package name verification failed; no operation started.' >&2
  exit 1
fi
unset package_name
. tests/supabase/support/cli-output-starter-result.sh || {
  printf '%s\n' 'Result validator verification failed; no operation started.' >&2
  exit 1
}
if ! /bin/stty -a </dev/tty | /usr/bin/grep -Eq '(^|[[:space:]])echo([[:space:]]|$)'; then
  printf '%s\n' 'Terminal did not start with echo enabled; no URL read.' >&2
  exit 1
fi
tty_state=$(/bin/stty -g </dev/tty) || exit 1

cleanup() {
  cleanup_status=$?
  trap - EXIT
  trap '' HUP INT QUIT TERM TSTP
  if [ -n "${tty_state:-}" ]; then
    /bin/stty "$tty_state" </dev/tty || cleanup_status=1
  fi
  unset nailup_url package_name tty_state echo_probe echo_confirmation restore_probe restore_confirmation
  unset echo_status confirmation_status restore_status restore_confirmation_status read_status entry_status
  unset entry_capture entry_output entry_line node_status STARTER_RESULT_LINE STARTER_RESULT_EXIT STARTER_COMPLETION_MARKER
  exit "$cleanup_status"
}

trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 131' QUIT
trap 'exit 143' TERM
trap 'exit 148' TSTP

/bin/stty -echo </dev/tty || exit 1
if ! /bin/stty -a </dev/tty | /usr/bin/grep -Eq '(^|[[:space:]])-echo([[:space:]]|$)'; then
  printf '%s\n' 'Echo-off verification failed; no URL read.' >&2
  exit 1
fi
printf '%s' 'Echo-off test: type HIDDEN-CHECK and press Return. It must not appear: ' >/dev/tty || exit 1
IFS= read -r echo_probe </dev/tty
echo_status=$?
printf '\n' >/dev/tty
if [ "$echo_status" -ne 0 ] || [ "$echo_probe" != "HIDDEN-CHECK" ]; then exit 1; fi
printf '%s' 'If HIDDEN-CHECK was not visible, type HIDDEN-OK; otherwise press Ctrl+C: ' >/dev/tty || exit 1
IFS= read -r echo_confirmation </dev/tty
confirmation_status=$?
printf '\n' >/dev/tty
if [ "$confirmation_status" -ne 0 ] || [ "$echo_confirmation" != "HIDDEN-OK" ]; then exit 1; fi

/bin/stty "$tty_state" </dev/tty || exit 1
if ! /bin/stty -a </dev/tty | /usr/bin/grep -Eq '(^|[[:space:]])echo([[:space:]]|$)'; then
  printf '%s\n' 'Echo-restoration verification failed; no URL read.' >&2
  exit 1
fi
printf '%s' 'Echo-on test: type RESTORE-CHECK and press Return. It must appear: ' >/dev/tty || exit 1
IFS= read -r restore_probe </dev/tty
restore_status=$?
printf '\n' >/dev/tty
if [ "$restore_status" -ne 0 ] || [ "$restore_probe" != "RESTORE-CHECK" ]; then exit 1; fi
printf '%s' 'If RESTORE-CHECK was visible, type RESTORE-OK; otherwise press Ctrl+C: ' >/dev/tty || exit 1
IFS= read -r restore_confirmation </dev/tty
restore_confirmation_status=$?
printf '\n' >/dev/tty
if [ "$restore_confirmation_status" -ne 0 ] || [ "$restore_confirmation" != "RESTORE-OK" ]; then exit 1; fi

/bin/stty -echo </dev/tty || exit 1
if ! /bin/stty -a </dev/tty | /usr/bin/grep -Eq '(^|[[:space:]])-echo([[:space:]]|$)'; then
  printf '%s\n' 'Echo-off verification failed; no URL read.' >&2
  exit 1
fi
printf '%s' 'nail-up-dev Database_URL (hidden): ' >/dev/tty || exit 1
IFS= read -r -s nailup_url </dev/tty
read_status=$?
printf '\n' >/dev/tty
/bin/stty "$tty_state" </dev/tty || exit 1
if [ "$read_status" -ne 0 ] || [ -z "$nailup_url" ]; then exit 1; fi
if ! /bin/stty -a </dev/tty | /usr/bin/grep -Eq '(^|[[:space:]])echo([[:space:]]|$)'; then
  printf '%s\n' 'Echo-restoration verification failed; no operation started.' >&2
  exit 1
fi
printf '%s\n' 'Terminal echo restoration verified.' >/dev/tty
unset echo_probe echo_confirmation restore_probe restore_confirmation

entry_capture=$(
  printf '%s\n' "$nailup_url" | node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types \
    tests/supabase/support/cli-output-starter.entry.mjs \
    2> >(if IFS= read -r -n 1 stderr_byte; then printf '\035'; fi
         while IFS= read -r stderr_line; do :; done
         printf '\034')
  node_status=$?
  exit "$node_status"
)
node_status=$?
case "$entry_capture" in
  *$'\034') entry_output=${entry_capture%$'\034'} ;;
  *) entry_output=''; node_status=1 ;;
esac
unset entry_capture
unset nailup_url

normalize_starter_output "$entry_output" "$node_status"
entry_status=$STARTER_RESULT_EXIT
printf '%s\n' "$STARTER_RESULT_LINE" >/dev/tty || entry_status=1
STARTER_COMPLETION_MARKER="STARTER_COMPLETION node_exit=$node_status wrapper_exit=$entry_status"
printf '%s\n' "$STARTER_COMPLETION_MARKER" >/dev/tty || {
  if [ "$entry_status" -eq 0 ]; then entry_status=1; fi
}
unset entry_output node_status
exit "$entry_status"
BASH
```

The harmless text `HIDDEN-CHECK` must not appear while typed; if it appears, press Ctrl+C and do not enter a URL. Proceed only after the script's hidden confirmation. The harmless text `RESTORE-CHECK` must appear while typed; if it does not, press Ctrl+C and do not proceed. Both probes are read from `/dev/tty` only and are never passed to Node. The Database URL is entered only at the hidden prompt. `read -s` suppresses echo while reading; the procedure restores and verifies the original terminal settings before the pipe starts Node. The Bash `EXIT` trap retries exact terminal restoration and unsets the shell variable after success, read failure, entrypoint failure, and handled HUP/INT/QUIT/TERM/TSTP. **Unavoidable limit:** no trap can handle SIGKILL, power loss, or a terminal disappearing before restoration; this procedure cannot promise echo recovery in those cases. If echo remains off in a still-open terminal, the user may manually restore a conventional mode with `/bin/stty sane </dev/tty` (this is recovery, not exact restoration).

The Node normalizer parses the extractor's internal structured JSON and emits only `ADAPTER_RESULT ok:dry-run-pending:20261229135531` for the exact expected migration with every unexpected-change indicator false, or `ADAPTER_RESULT fail:<allowlisted-code>` for a fixed failure. Handled results return normally without a generic stack trace; the shell derives a failing wrapper exit from any fixed failure line. A Bash process substitution consumes stderr without displaying it and writes only a fixed control-byte marker if any stderr byte exists, then writes the trailing capture sentinel. The shell captures Node stdout plus those fixed markers so command substitution cannot silently strip extra trailing lines. It accepts only one exact allowlisted stdout result line terminated by exactly one LF, with no stderr marker and the appropriate Node status. Unknown, malformed, truncated (including a missing line terminator), extra, or stderr output is withheld as `ADAPTER_RESULT fail:starter-output`; Node startup failures are also reduced to this fixed output while their nonzero process status is preserved. The wrapper prints the validated result line and `STARTER_COMPLETION node_exit=<status> wrapper_exit=<status>` only; it never prints captured Node diagnostics or raw CLI output. Success requires `ADAPTER_RESULT ok:dry-run-pending:20261229135531` and `STARTER_COMPLETION node_exit=0 wrapper_exit=0`. An expected adapter failure may show `node_exit=0 wrapper_exit=1`, because the Node entrypoint returns normally with its fixed failure line and the wrapper is authoritative for the result status. Any fixed failure, missing/malformed output, nonzero status, or unexpected-change indicator means stop; do not retry. Share only the approved result and completion lines. A previously reported `STARTER_NODE_EXIT 1` marker and visible generic stack trace are from an older reporting wrapper, not this documented command. System-level monitoring outside this local code is not controlled by the harness.

For the expected pending result, the safe line is `ADAPTER_RESULT ok:dry-run-pending:20261229135531`. Extractor JSON such as `{"ok":false,"reason":"stdout-unrecognised"}` is an internal value only and is converted by the Node normalizer into `ADAPTER_RESULT fail:stdout-unrecognised`; JSON is never an approved terminal result.

**O1 clarification.** No O1 path is required under option (d) when the URL is manually supplied through this local hidden-input procedure; the implementation does not read a credential file. Earlier O1/file-format notes describe a file-based handoff or the unapproved Option B proposal and are superseded for option (d). Option B remains unapproved and unimplemented. No path or URL was requested, provided, read or accessed here.

The stdin-input tests use synthetic bytes and an injected callback. The workspace/migration tests use synthetic child streams and temporary synthetic files. The user reported that the first manual attempt returned `ADAPTER_RESULT fail:starter-input`, printed a generic Node stack, and showed the older `STARTER_NODE_EXIT 1` marker; no URL was shared. Inspection found the cause: the entrypoint destructured four module exports from a three-element `Promise.all`, assigning the stdin reader from the wrong module and leaving it undefined. The call failed before stdin could be read or the starter callback invoked, and the broad catch mislabeled that wiring exception as `starter-input`. The entrypoint now binds the exports from their correct modules and reports unexpected setup/import exceptions as `starter-runtime`; synthetic pipe-entrypoint tests pass. The old marker and visible stack came from the legacy reporting wrapper; the current documented command captures and filters Node output.

The user later reported `ADAPTER_RESULT fail:starter-target` with `STARTER_COMPLETION node_exit=1 wrapper_exit=1` and successful terminal echo restoration; no URL was shared. Under the code at that time, `starter-target` meant the pipe input decoded and then the URL validator rejected it, before CA preflight, migration inventory, executable resolution, or child startup. The old result did not identify which URL field failed. The validator now reports only a fixed category (`target-url`, `target-config`, `target-scheme`, `target-host`, `target-port`, `target-database`, `target-credentials`, `target-query`, `target-sslmode`, or `target-ca`). A subsequent manual result was `target-sslmode` with Node/wrapper status 1. Under the then-current check order, this meant `sslmode` was missing or present once with a value other than `verify-full`; a duplicate was rejected earlier as `target-query`. No value was shared, so the exact mismatch is unknown. No migration application or remote migration-history verification has been reported. Task 18.2 remains unchecked pending a safe result from the corrected wrapper and its remaining acceptance checks.

A later manual attempt reported `{"ok":false,"reason":"stdout-unrecognised"}` and status 1. The source of that fixed reason is `extractCliOutput` after captured child output failed its approved stdout grammar; the starter-specific Node normalizer then preserved the extractor result as JSON, and the then-current Bash allowlist accepted that JSON failure form for terminal display. This was an output-protocol mismatch, not evidence that URL preparation changed the target or output channel. The Node normalizer now consumes that internal JSON and emits `ADAPTER_RESULT fail:stdout-unrecognised`; the shell rejects the old JSON form and every extra or unrecognized output byte/line. This report does not disclose the raw CLI output or establish the remote operation's outcome. Task 18.2 remains unchecked.

### Source-backed v3.8.0 dry-run output correction (local-only)

Local package metadata identifies Supabase CLI v3.8.0; the installed native package does not include the readable TypeScript implementation. The pinned public `supabase/cli` source at commit `edb86b937cc7130d711efe9f4e3015289c31dc5b` establishes the output the starter must handle:

- `db-config.layer.ts` resolves a `--remote=<database URL>` target and calls `commandTarget.announce`. `command-target.layer.ts` writes `Target: <text>\n` to stderr; `target-identity.ts` renders the database-URL target as `custom Postgres (<host>:<port>)`. The fixed starter now removes only the exact `nail-up-dev` target banner from captured stderr in memory. A wrong or repeated banner remains unrecognized. It is never printed.
- In text mode (the default `--output-format`), `db-push-core.ts` writes `DRY RUN: migrations will *not* be pushed to the database.` to stderr before connecting. A pending plan writes `Would push these migrations:` and ` • <filename>` rows to stderr, then the common text-mode tail writes `Finished supabase db push.` plus a newline to stdout. The success text is ANSI-styled in an interactive terminal; the extractor strips ANSI before matching. When there is no work, the earlier up-to-date branch writes `Remote database is up to date.\n` to stdout and returns before the `Finished...` line. The starter removes only the exact approved target announcement from stderr; it does not transform stdout.
- The previous pending-plan extractor rejected the source-confirmed `Finished supabase db push.` stdout line as `stdout-unrecognised`. The extractor now accepts that exact status only with a valid dry-run stderr structure; an empty or other stdout value still fails closed. It recognizes the exact up-to-date-plus-dry-run combination as internal `DRY_RUN_NO_PENDING`; the starter projects that to `ADAPTER_RESULT fail:no-pending-migrations` because the required migration is absent. Only the exact expected pending version can produce `ADAPTER_RESULT ok:dry-run-pending:20261229135531`.

The reported `ADAPTER_RESULT fail:stdout-unrecognised` remains **outcome unknown** because no raw streams are available or requested. Under the code active for that attempt, the exact source-confirmed no-pending structure was already recognized, while the source-confirmed pending structure's `Finished...` stdout was not; the latter is therefore a concrete explanation for a pending-plan run, but the fixed diagnostic alone cannot prove which output was received. No diagnostic requires or permits sharing raw output. In the current capture implementation, this extractor result can occur only after the CLI child has been started and closed with exit status 0. It does not prove a successful database connection, a recognized dry-run, or migration application.

Nonzero CLI output remains wholly uninspected and maps to the fixed `nonzero-exit` code. Authentication/connection, TLS/CA, permission, and migration-history failures are not split into distinct diagnostics: doing so would require inspecting variable error text, contrary to the approved failure-redaction rule. Synthetic cases for those categories all verify the same generic withholding behavior.

Synthetic regression tests include the source-confirmed pending completion line, ANSI-decorated output, missing completion output, no-pending output, contradictory/malformed output, nonzero failures, exact expected migration enforcement and safe terminal projection. The focused run passed 204 tests in 4 files. Tier 1 passed (5 tests; 2 skipped), typecheck, targeted ESLint, Bash syntax and `git diff --check` passed. No CLI, wrapper, credential, CA contents, or remote operation was used for this correction. Task 18.2 remains unchecked. If the separately approved manual dry-run is repeated, share only its fixed `ADAPTER_RESULT` and `STARTER_COMPLETION` lines. A `no-pending-migrations` result is a stop condition, not authorization to apply or verify anything.

**Readiness and next steps (historical checkpoint).** At the time this note was written, only the user-run dry-run had been reported and no migration had been applied. The later user-reported apply and history-verification outcomes are recorded in "Current user-reported migration outcomes" below and in `tasks.md`.

**Dedicated local apply path (implementation checkpoint; not executed during implementation).** The apply path is separate from the dry-run entrypoint and result validator. It reuses the hidden-input bridge and in-memory URL preparation, strict `nail-up-dev` host/port/database allowlist, `sslmode=verify-full`, exact approved CA path and CA preflight, pinned CLI resolution, isolated environment, bounded in-memory capture, and safe output handling. Before pinned executable resolution or child startup, it requires the local SQL migration inventory to consist of exactly `20261229135531_private_schema_and_helpers.sql`. Its only argv is the source-verified v3.8.0 operation `db push --yes --remote=<validated URL>`; the entrypoint accepts no command, flags, environment overrides, executable path, target URL, or migration name arguments. It does not use `--dry-run`, `--include-all`, seed/roles flags, reset, repair, rollback, or any alternate target selection.

The apply extractor accepts success only for zero process exit, the exact approved target announcement, the source-confirmed `--yes` consent line for one migration on the approved host and port, the exact `Applying migration 20261229135531_private_schema_and_helpers.sql...` stderr line, and exact `Finished supabase db push.` stdout. The generic v3.8.0 extractor must also return `FINISHED` with exactly version `20261229135531` and no unexpected indicators. Unexpected stderr, target/output mismatch, capture errors/overflow, nonzero exit, absent or different migration, and no-pending output all fail closed. The separate terminal allowlist emits only `ADAPTER_RESULT ok:applied:20261229135531` for that exact result; otherwise it emits an approved fixed failure code. The Node entrypoint never displays raw streams or the URL, and the shell wrapper consumes stderr and prints only the safe result plus `STARTER_COMPLETION node_exit=<status> wrapper_exit=<status>`.

The inventory check is local and occurs before starting the CLI; it cannot establish a changed remote state after the previously recorded dry-run. The previously approved dry-run must still be current and show exactly this migration. If it is stale or no longer known to be valid, stop and obtain the required separate approval before repeating it. A new explicit apply Operation_Approval is always required. The apply result is not migration-history verification and must not be described as proof that the history matches.

**Protected apply Terminal procedure (historical; do not rerun).** This one-time apply was reported successful in the user-run evidence above. The following is retained to document the procedure, not as the next action. Do not run it again. Before the reported apply, from the verified repository root and after the required approval, the user ran:

```bash
/usr/bin/env -u BASH_ENV -u SHELLOPTS -u BASHOPTS /bin/bash --noprofile --norc tests/supabase/support/cli-output-apply-terminal.sh
```

The wrapper itself checks the physical repository root, `mac` branch, Node `v26.0.0`, package name, and required regular non-symlink support files before reading input. It sources `tests/supabase/support/cli-output-apply-result.sh`, performs the hidden-input and echo-off/echo-restoration probes, reads the URL only from `/dev/tty` with echo disabled, restores and verifies the exact saved terminal state, then passes it through a genuine stdin pipe to `cli-output-apply.entry.mjs`. It drains Node stderr without displaying or persisting it and captures only Node stdout plus a stderr-byte marker/end sentinel. It fails closed if the sentinel is missing, stderr was nonempty, output is extra/malformed, or Node exits nonzero. `normalize_apply_capture` calls `normalize_apply_starter_output`; the wrapper emits only the fixed `ADAPTER_RESULT` line and `STARTER_COMPLETION node_exit=<status> wrapper_exit=<status>` result lines (in addition to its fixed prompts and preflight failure output). On a fixed failure it returns nonzero; success requires exactly `ADAPTER_RESULT ok:applied:20261229135531` and `STARTER_COMPLETION node_exit=0 wrapper_exit=0`. On failure the result is `ADAPTER_RESULT fail:<approved-code>` with a nonzero wrapper status. The URL is never placed in the wrapper command text, Node entrypoint argv, an environment variable, or a file. The existing starter subsequently passes the validated URL to the pinned Supabase CLI as its fixed `--remote=<URL>` argument, as recorded by the prior OD-26 decision.

Do not run `cli-output-apply.entry.mjs` directly or substitute a different command. The wrapper does not remove the need for the separate apply approval naming `db push --yes`, migration `20261229135531_private_schema_and_helpers.sql`, and target `nail-up-dev`. After a successful apply result, a distinct approval is required for remote `migration list` history verification. Only after history exactly matches the local inventory should the user inspect the `private` schema and `status_transitions` in the Supabase Dashboard. Dashboard inspection is not evidence that the remote history check passed.

`tests/supabase/support/cli-output-apply-terminal.test.sh` exercises the wrapper with a PTY and a synthetic Node stub; it does not run the Supabase CLI or perform a remote operation. No apply, remote operation, or history verification occurred during local wrapper implementation or testing. Task 18.2 remains unchecked.

After a separately approved apply, a distinct approval is required for remote `migration list` history verification. Only after the history exactly matches the local inventory should the user inspect the `private` schema and `status_transitions` in the Supabase Dashboard. Dashboard inspection is not evidence that the remote history check passed. No apply, remote operation, or history verification occurred during this local implementation.

### User-reported migration apply and history-verification preparation

The user reported the protected apply result for migration `20261229135531`:

```text
ADAPTER_RESULT ok:applied:20261229135531
STARTER_COMPLETION node_exit=0 wrapper_exit=0
```

This is user-run apply evidence only. It does not establish that the remote migration history matches the local migration inventory, and Task 18.2 remains unchecked.

**Pinned CLI source contract.** Supabase CLI v3.8.0 source at commit `edb86b937cc7130d711efe9f4e3015289c31dc5b` defines the read-only command as `supabase migration list --remote=<database URL> --output-format json`. `list.command.ts` declares a database URL target and the global JSON output format. `list.handler.ts` calls `listRemoteMigrations` and loads local migration filenames. `migration-history.ts` implements the remote read as `SELECT version FROM supabase_migrations.schema_migrations ORDER BY version`; no SQL write operation is part of this listing path. Machine JSON output is one compact JSON object followed by LF; the output layer attaches the announced target's kind, host, and port, while the target announcement itself is written to stderr. The implementation accepts only the pinned target and exact matching local/remote migration row, and rejects absent, duplicate, extra, malformed, or ambiguous rows.

**Protected user-run procedure (not authorized or executed yet).** The dedicated wrapper is `tests/supabase/support/cli-output-history-terminal.sh`. From the repository root, after separately approving this read-only remote verification, the user will run:

```bash
/usr/bin/env -u BASH_ENV -u SHELLOPTS -u BASHOPTS /bin/bash --noprofile --norc tests/supabase/support/cli-output-history-terminal.sh
```

It follows the existing protected hidden-input wrapper pattern and reuses the fixed URL validator, `sslmode=verify-full`, approved CA preflight, pinned CLI resolver, isolated environment, bounded capture, and safe output pipeline. Only this operation is fixed: `migration list --remote=<validated URL> --output-format json`. It reads the URL from `/dev/tty` with echo disabled, restores and verifies terminal settings, and passes the URL through stdin to the entrypoint. Raw CLI streams are not displayed or persisted. Success is allowed only as:

```text
ADAPTER_RESULT ok:history-matched:20261229135531
STARTER_COMPLETION node_exit=0 wrapper_exit=0
```

All mismatches and capture/runtime errors produce a fixed failure result and nonzero wrapper exit. No verification wrapper, Supabase CLI, or remote operation was run during implementation. A separate explicit user approval is required before running the wrapper. Even a successful history result does not finish Task 18.2; the remaining Dashboard check is to verify the created `private` schema and `status_transitions` table after migration history matches.

**Migration 2 RMAP infrastructure (local implementation checkpoint).** Migration-aware runner support now distinguishes Migration 1 from Migration 2. Migration 1 retains exact version `20261229135531` and filename `20261229135531_private_schema_and_helpers.sql` plus its established success lines. Migration 2 requires exact local inventory versions `20261229135531` and `20270101131605` and exact filenames; a pending dry-run may contain only `20270101131605`, an apply may report only that applied version, and history may contain only the exact ordered local/remote pair. Dedicated dry-run, apply and history entrypoints, result gates and protected Terminal wrappers are `cli-output-migration2-dry-run.entry.mjs`, `cli-output-migration2-apply.entry.mjs`, `cli-output-migration2-history.entry.mjs`, `cli-output-migration2-*-result.sh`, and `cli-output-migration2-*-terminal.sh`. They preserve hidden URL input, separate capture, fixed target/TLS/CA protections and fail-closed allowlisting. No remote operation was run during implementation and synthetic tests do not establish remote outcomes; the later user-reported operation results are recorded below.

## Current user-reported migration outcomes (2027-01-02)

This status update supersedes earlier readiness and implementation notes in this document that describe Migration 1 or Migration 2 remote operations, apply, or history verification as outstanding or not yet performed. Those statements remain historical records of their respective checkpoints.

- **Migration 1 — `20261229135531_private_schema_and_helpers.sql`:** the user reports that the dry-run passed, the migration was applied on the personal Apple Silicon Mac, and remote migration history matched.
- **Migration 2 — `20270101131605_admin_registry_and_is_admin.sql`:** the user reports successful dry-run (`ADAPTER_RESULT ok:dry-run-pending:20270101131605`), apply (`ADAPTER_RESULT ok:applied:20270101131605`), and remote history verification (`ADAPTER_RESULT ok:history-matched:20270101131605`) on the personal Apple Silicon Mac. Each returned `STARTER_COMPLETION node_exit=0 wrapper_exit=0`. The user also reports that the Supabase Dashboard visually confirms `public.admin_users`, `private.is_admin()`, both expected authenticated SELECT policies, and enabled RLS. Migration 2 is applied and remote history is verified on `nail-up-dev`.
- **Task status:** Task 18.2 remains complete. Tasks 19.1 and 19.2 remain complete; parent Task 19 and Task 19.3 remain unchecked because the Tier 2a test has not been executed.
- **Unchanged decisions and execution boundary:** the user-run migration operations on the personal Mac do not amend OD-26 or designate that machine for Tier 2a. Tier 2a remains designated for Kiro on Windows; Wipro policy for using the development Database_URL remains unconfirmed. OD-03's MFA/TOTP decision remains unresolved, and this update does not add an `aal2` condition or select an enforcement mechanism.

## OD-26 amendment: Tier 2a execution ownership (2027-01-02, user-approved)

This dated, additive amendment changes only who executes Tier 2a. It supersedes every earlier statement that Tier 2a "remains designated for Kiro on Windows" (including the bullet immediately above and the matching statements in `tasks.md` Tasks 17.1 and 19.3). Those statements remain as historical records.

- **Tier 2a executor.** Tier 2a tests against `nail-up-dev` that require `NAILUP_DEV_DATABASE_URL` and remote database access (`npm run test:supabase`, Vitest with the Tier 2a configuration, or any other start of the Tier 2a remote runner) are executed only on the user's personal Mac.
- **Wipro Windows.** The Wipro-managed Windows laptop remains the primary development machine for ordinary local development, implementation, static checks and tests that need no remote database credential.
- **Credentials.** This change does not authorize storing or using personal Supabase credentials, `NAILUP_DEV_DATABASE_URL` or the user-managed credential file on the Wipro-managed machine.
- **Unchanged.** Remote database operations (dry-run, apply, history verification, Dashboard verification) keep their separately documented procedures and their own explicit operation approvals. Every other OD-26 element, every other decision and every security boundary is unchanged. The OD-26 option (d) text describing Kiro-run CLI operations from Windows is not otherwise amended here, and no Wipro policy finding is made. OD-03 (MFA/TOTP) remains unresolved, with no `aal2` condition added.
- **Status.** Tier 2a has not been run. Task 19.3 and parent Task 19 remain unchecked.
- **Reconciliation with option (d) (2027-01-02).** Option (d) governs Supabase CLI operations that receive the Database_URL; it does not designate a machine for Tier 2a, and it is not amended. The Tier 2a paragraphs above (which say Kiro runs Tier 2a after an Operation_Approval) and the row for OD-26 in the decision register, which describes Kiro-run CLI operations from Windows, are read accordingly. The current single rule is the one recorded under Task 7.2 in `tasks.md`: real Tier 2a runs needing `NAILUP_DEV_DATABASE_URL` execute only on the personal Mac, each with its own naming Operation_Approval; "Kiro runs Tier 2a" means the approval requirement, not the machine; CLI operations under option (d) and ordinary local work keep their own procedures.
