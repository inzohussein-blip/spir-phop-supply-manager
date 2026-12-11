-- 0026_panel_sales_extras.sql — more of the sales station in the admin panel: quotations that
-- become invoices, partial returns from an invoice, a lab's own prices and promotions (buy N, get
-- M free). Every statement can run again safely: the app also applies this file on first use
-- (src/lib/panel/schema.ts).

-- ── Quotations (عروض الأسعار): the invoice's lines, without touching the stock ─
create sequence if not exists quote_no_seq start 1;
create table if not exists quotes (
  id              uuid primary key default gen_random_uuid(),
  quote_no        integer not null unique default nextval('quote_no_seq'),
  lab_id          uuid references labs (id) on delete set null,
  lab_name        text not null,
  quote_date      date not null default current_date,
  valid_until     date not null,
  gross_total     numeric(14, 2) not null default 0,
  discount_total  numeric(14, 2) not null default 0,
  free_value      numeric(14, 2) not null default 0,
  net_total       numeric(14, 2) not null default 0,
  notes           text,
  status          text not null default 'open' check (status in ('open', 'converted', 'cancelled')),
  sale_id         uuid references sales (id) on delete set null,
  created_by      uuid references app_users (id) on delete set null,
  created_at      timestamptz not null default now()
);
create table if not exists quote_items (
  id            uuid primary key default gen_random_uuid(),
  quote_id      uuid not null references quotes (id) on delete cascade,
  item_id       uuid references items (id) on delete set null,
  item_name     text not null,
  device_name   text,
  qty           integer not null check (qty > 0),
  unit_price    numeric(14, 2) not null default 0,
  discount_pct  numeric(5, 2) not null default 0,
  is_free       boolean not null default false,
  line_total    numeric(14, 2) not null default 0,
  note          text
);
create index if not exists idx_quote_items_quote on quote_items (quote_id);
alter table sales add column if not exists quote_id uuid;

-- ── Partial returns (إشعار مرتجع): items back to the stock, off the balance or paid back ─
create sequence if not exists return_no_seq start 1;
create table if not exists sale_returns (
  id          uuid primary key default gen_random_uuid(),
  return_no   integer not null unique default nextval('return_no_seq'),
  sale_id     uuid not null references sales (id) on delete cascade,
  lab_id      uuid references labs (id) on delete set null,
  lab_name    text not null,
  return_date date not null default current_date,
  refund      text not null default 'credit' check (refund in ('credit', 'cash')),
  total       numeric(14, 2) not null default 0,
  cost_total  numeric(14, 2) not null default 0,
  note        text,
  created_by  uuid references app_users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists idx_returns_sale on sale_returns (sale_id);
create table if not exists return_items (
  id            uuid primary key default gen_random_uuid(),
  return_id     uuid not null references sale_returns (id) on delete cascade,
  sale_item_id  uuid,
  item_id       uuid references items (id) on delete set null,
  item_name     text not null,
  qty           integer not null check (qty > 0),
  unit_price    numeric(14, 2) not null default 0,
  amount        numeric(14, 2) not null default 0,
  unit_cost     numeric(14, 2) not null default 0
);
create index if not exists idx_return_items_return on return_items (return_id);

-- ── A lab's own price / discount for an item ────────────────────────────────
create table if not exists lab_prices (
  lab_id        uuid not null references labs (id) on delete cascade,
  item_id       uuid not null references items (id) on delete cascade,
  price         numeric(14, 2),
  discount_pct  numeric(5, 2),
  primary key (lab_id, item_id)
);

-- ── Promotions: buy `buy`, get `free` free — for one item or every item of a device ─
create table if not exists promos (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  item_id    uuid references items (id) on delete cascade,
  device_id  uuid references devices (id) on delete cascade,
  buy        integer not null check (buy > 0),
  free       integer not null check (free > 0),
  date_from  date,
  date_to    date,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
