-- 0001_core.sql — extensions and staff logins.
-- Compatible with both PGlite (embedded) and hosted Postgres (Supabase).

create extension if not exists pgcrypto;

-- ── App users (staff login to the full admin panel) ─────────────────────────
create table if not exists app_users (
  id            uuid primary key default gen_random_uuid(),
  username      text not null unique,
  password_hash text not null,
  full_name     text not null,
  role          text not null default 'sales'
                  check (role in ('admin', 'sales', 'accountant')),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);
