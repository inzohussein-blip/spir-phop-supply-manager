-- 0027_panel_stock_service.sql — the rest of the sales station's stock, reports and after-sales in
-- the admin panel: batches with expiry dates (sold first-expiring-first), stock receipts from
-- suppliers (weighted cost), stocktakes, reorder levels, sales reps on invoices, and the labs'
-- devices with their maintenance and fault reports. Every statement can run again safely: the app
-- also applies this file on first use (src/lib/panel/schema.ts).

-- ── Batches (رقم الدفعة وتاريخ الانتهاء); a batch's balance is the sum of its movements ─
create table if not exists item_lots (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references items (id) on delete cascade,
  lot         text not null,
  expiry      date,
  created_at  timestamptz not null default now(),
  unique (item_id, lot)
);
alter table stock_movements add column if not exists lot_id uuid references item_lots (id) on delete set null;
alter table stock_movements add column if not exists receipt_id uuid;
alter table stock_movements add column if not exists count_id uuid;
create index if not exists idx_moves_lot on stock_movements (lot_id) where lot_id is not null;
-- The batches each invoice line was taken from.
create table if not exists sale_item_lots (
  sale_item_id  uuid not null references sale_items (id) on delete cascade,
  lot_id        uuid not null references item_lots (id) on delete cascade,
  qty           integer not null check (qty > 0),
  primary key (sale_item_id, lot_id)
);
alter table items add column if not exists min_qty integer;

-- ── Stock receipts (استلام من مورّد): quantity in at a cost, into a batch ────
create sequence if not exists stock_receipt_no_seq start 1;
create table if not exists stock_receipts (
  id           uuid primary key default gen_random_uuid(),
  receipt_no   integer not null unique default nextval('stock_receipt_no_seq'),
  receipt_date date not null default current_date,
  supplier     text,
  ref          text,
  item_id      uuid references items (id) on delete set null,
  item_name    text not null,
  qty          integer not null check (qty > 0),
  unit_cost    numeric(14, 2) not null default 0,
  lot_id       uuid references item_lots (id) on delete set null,
  note         text,
  created_by   uuid references app_users (id) on delete set null,
  created_at   timestamptz not null default now()
);

-- ── Stocktakes (الجرد): counted against the system, differences written as adjustments ─
create table if not exists stock_counts (
  id          uuid primary key default gen_random_uuid(),
  count_date  date not null default current_date,
  note        text,
  created_by  uuid references app_users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create table if not exists stock_count_lines (
  id         uuid primary key default gen_random_uuid(),
  count_id   uuid not null references stock_counts (id) on delete cascade,
  item_id    uuid references items (id) on delete set null,
  item_name  text not null,
  lot_id     uuid references item_lots (id) on delete set null,
  lot        text,
  system     integer not null,
  counted    integer not null,
  diff       integer not null,
  value      numeric(14, 2) not null default 0
);

-- ── Sales reps on invoices (commission rates are in the panel's settings) ───
alter table sales add column if not exists rep text;

-- ── The labs' devices, their visits and fault reports ────────────────────────
create table if not exists lab_units (
  id              uuid primary key default gen_random_uuid(),
  lab_id          uuid not null references labs (id) on delete cascade,
  model           text not null,
  serial          text not null default '',
  installed_on    date not null default current_date,
  warranty_until  date,
  service_months  integer not null default 0,
  sale_id         uuid references sales (id) on delete set null,
  notes           text,
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);
create table if not exists unit_visits (
  id          uuid primary key default gen_random_uuid(),
  unit_id     uuid not null references lab_units (id) on delete cascade,
  visit_date  date not null default current_date,
  kind        text not null check (kind in ('install', 'maintenance', 'repair', 'calibration')),
  tech        text,
  note        text,
  ticket_id   uuid,
  created_at  timestamptz not null default now()
);
create sequence if not exists ticket_no_seq start 1;
create table if not exists unit_tickets (
  id          uuid primary key default gen_random_uuid(),
  ticket_no   integer not null unique default nextval('ticket_no_seq'),
  unit_id     uuid not null references lab_units (id) on delete cascade,
  opened      date not null default current_date,
  problem     text not null,
  urgent      boolean not null default false,
  status      text not null default 'open' check (status in ('open', 'done')),
  closed      date,
  fix         text,
  tech        text,
  created_at  timestamptz not null default now()
);
