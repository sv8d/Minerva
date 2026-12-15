-- MINERVA cloud sync schema (Supabase / PostgreSQL)
--
-- Run in your Supabase project's SQL editor once, then paste your project URL
-- and anon key into MINERVA's Cloud panel. Sign in with an email/password
-- account in the Cloud panel to scope rows to that user.
--
-- user_id defaults to auth.uid() from the signed-in JWT; RLS ensures a user
-- can only read/write their own rows. The anon key alone cannot read anything
-- until a user signs in (no permissive policies).

create table if not exists projects (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);

create table if not exists boards (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);

create table if not exists elements (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);

create table if not exists project_identity (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);

create table if not exists docs (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);

alter table projects enable row level security;
alter table boards enable row level security;
alter table elements enable row level security;
alter table project_identity enable row level security;
alter table docs enable row level security;

-- One policy per operation per table, scoped to auth.uid().
grant usage on schema public to authenticated;
do $$
declare t text;
begin
  foreach t in array array['projects','boards','elements','project_identity','docs'] loop
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('drop policy if exists minerva_select on %I', t);
    execute format('drop policy if exists minerva_insert on %I', t);
    execute format('drop policy if exists minerva_update on %I', t);
    execute format('drop policy if exists minerva_delete on %I', t);
    execute format('create policy minerva_select on %I for select to authenticated using (auth.uid() = user_id)', t);
    execute format('create policy minerva_insert on %I for insert to authenticated with check (auth.uid() = user_id)', t);
    execute format('create policy minerva_update on %I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('create policy minerva_delete on %I for delete to authenticated using (auth.uid() = user_id)', t);
  end loop;
end $$;

-- Realtime (optional; only exists on hosted Supabase).
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['projects','boards','elements','project_identity','docs'] loop
      execute format('alter publication supabase_realtime add table %I', t);
    end loop;
  end if;
end $$;
