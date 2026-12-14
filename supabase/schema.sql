-- MINERVA cloud sync schema (Supabase / PostgreSQL)
--
-- Run this in your Supabase project's SQL editor once, then paste your
-- project URL and anon key into MINERVA's Cloud panel.
--
-- Each table mirrors one local entity type. Rows are upserted by `id`;
-- `payload` holds the full JSON DTO, `hash` is the client's content hash
-- used for conflict detection, and `updated_at` is epoch milliseconds.
--
-- SECURITY: the policies below are permissive examples so sync works out
-- of the box. Restrict them per authenticated user (e.g. using auth.uid())
-- before using this schema with real user data.

create table if not exists projects (
  id text primary key,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);

create table if not exists boards (
  id text primary key,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);

create table if not exists elements (
  id text primary key,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);

create table if not exists project_identity (
  id text primary key,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);

create table if not exists docs (
  id text primary key,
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

create policy "minerva_sync_all_projects" on projects
  for all using (true) with check (true);
create policy "minerva_sync_all_boards" on boards
  for all using (true) with check (true);
create policy "minerva_sync_all_elements" on elements
  for all using (true) with check (true);
create policy "minerva_sync_all_identity" on project_identity
  for all using (true) with check (true);
create policy "minerva_sync_all_docs" on docs
  for all using (true) with check (true);
