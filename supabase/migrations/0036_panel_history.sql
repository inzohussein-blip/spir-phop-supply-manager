-- 0036_panel_history.sql — the admin panel's safety nets (after spir-lab-manager): the history of
-- edits to items, labs and suppliers (what each field was and became, undone when asked), the
-- automatic backups kept in the panel itself, and where an invoice brought in from a local
-- station came from (so it is never brought in twice). Every statement can run again safely.

create table if not exists edit_history (
  id          uuid primary key default gen_random_uuid(),
  entity      text not null check (entity in ('item', 'lab', 'supplier')),
  entity_id   uuid not null,
  label       text not null,
  changes     jsonb not null,
  by_user     uuid references app_users (id) on delete set null,
  at          timestamptz not null default now(),
  undone_at   timestamptz,
  undone_by   uuid references app_users (id) on delete set null
);
create index if not exists idx_edit_history_at on edit_history (at desc);

-- Not copied into backup files (src/lib/db/lab.ts NOT_COPIED): a backup never holds backups.
create table if not exists panel_snapshots (
  id     uuid primary key default gen_random_uuid(),
  at     timestamptz not null default now(),
  kind   text not null default 'auto' check (kind in ('auto', 'manual')),
  rows   integer not null default 0,
  bytes  integer not null default 0,
  data   text not null
);
create index if not exists idx_snapshots_at on panel_snapshots (at desc);

alter table sales add column if not exists ext_ref text;
create unique index if not exists uq_sales_ext_ref on sales (ext_ref) where ext_ref is not null;
alter table payments add column if not exists ext_ref text;
create unique index if not exists uq_payments_ext_ref on payments (ext_ref) where ext_ref is not null;
