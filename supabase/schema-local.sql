-- Permissive local schema for the live transport verification stack
-- (embedded Postgres + bare PostgREST with an anon JWT). Mirrors the table
-- shape of supabase/schema.sql but without auth.users / auth.uid().
create table if not exists projects (
  id text primary key,
  user_id text,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);
create table if not exists boards (
  id text primary key,
  user_id text,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);
create table if not exists elements (
  id text primary key,
  user_id text,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);
create table if not exists project_identity (
  id text primary key,
  user_id text,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);
create table if not exists docs (
  id text primary key,
  user_id text,
  project_id text,
  payload jsonb not null,
  hash text not null,
  updated_at bigint not null
);
