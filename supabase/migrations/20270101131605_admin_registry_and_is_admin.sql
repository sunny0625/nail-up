-- Purpose: Add the administrator registry and authorization helper.
-- Requirements: 10.1 to 10.5, 11.1 to 11.3, 11.11

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);

create index admin_users_created_by_idx
  on public.admin_users (created_by);

alter table public.admin_users enable row level security;

revoke all on table public.admin_users from anon, authenticated;
grant select on table public.admin_users to authenticated;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.admin_users
    where user_id = (select auth.uid())
  );
$function$;

revoke all on function private.is_admin() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

create policy "users can read own admin row"
  on public.admin_users
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "administrators can read all admin rows"
  on public.admin_users
  for select
  to authenticated
  using ((select private.is_admin()));
