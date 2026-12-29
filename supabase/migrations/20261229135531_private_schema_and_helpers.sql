-- Purpose: Create private schema helpers and the status transition registry.
-- Requirements: 2.1, 2.2, 2.3, 3.4, 3.12, 3.13

create schema private;

revoke all on schema private from public;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$function$;

create or replace function private.stamp_published_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if new.published then
      new.published_at := pg_catalog.now();
    else
      new.published_at := null;
    end if;
  elsif new.published is distinct from old.published then
    if new.published then
      new.published_at := pg_catalog.now();
    else
      new.published_at := null;
    end if;
  elsif new.published then
    new.published_at := coalesce(old.published_at, pg_catalog.now());
  else
    new.published_at := null;
  end if;

  return new;
end;
$function$;

create table private.status_transitions (
  machine text not null,
  from_status text not null,
  to_status text not null,
  primary key (machine, from_status, to_status)
);
