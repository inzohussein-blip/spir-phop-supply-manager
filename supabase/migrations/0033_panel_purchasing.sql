-- 0033_panel_purchasing.sql — the admin panel's purchasing (after spir-lab-manager): the suppliers
-- with their contacts and an opening balance, purchase orders (drafted from «اقتراح الشراء» or by
-- hand, sent to the supplier, received in full or in part into stock with batch and expiry), and
-- the payments made to suppliers. A supplier's balance = opening + what was received from it at
-- cost − what it was paid. Every statement can run again safely (src/lib/panel/schema.ts).

create table if not exists suppliers (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  phone            text,
  address          text,
  notes            text,
  opening_balance  numeric(14, 2) not null default 0,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now()
);
create unique index if not exists uq_suppliers_name on suppliers (lower(name));

create sequence if not exists purchase_order_no_seq start 1;
create table if not exists purchase_orders (
  id             uuid primary key default gen_random_uuid(),
  po_no          integer not null unique default nextval('purchase_order_no_seq'),
  supplier_id    uuid references suppliers (id) on delete set null,
  supplier_name  text,
  order_date     date not null default current_date,
  expected_date  date,
  status         text not null default 'draft' check (status in ('draft', 'sent', 'partial', 'received', 'cancelled')),
  notes          text,
  created_by     uuid references app_users (id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists idx_po_supplier on purchase_orders (supplier_id);
create table if not exists purchase_order_items (
  id            uuid primary key default gen_random_uuid(),
  po_id         uuid not null references purchase_orders (id) on delete cascade,
  item_id       uuid references items (id) on delete set null,
  item_name     text not null,
  qty           integer not null check (qty > 0),
  unit_cost     numeric(14, 2) not null default 0,
  received_qty  integer not null default 0
);
create index if not exists idx_po_items_po on purchase_order_items (po_id);

create sequence if not exists supplier_payment_no_seq start 1;
create table if not exists supplier_payments (
  id           uuid primary key default gen_random_uuid(),
  payment_no   integer not null unique default nextval('supplier_payment_no_seq'),
  supplier_id  uuid not null references suppliers (id) on delete cascade,
  pay_date     date not null default current_date,
  amount       numeric(14, 2) not null check (amount > 0),
  method       text not null default 'cash' check (method in ('cash', 'transfer', 'cheque')),
  note         text,
  created_by   uuid references app_users (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists idx_supplier_payments_supplier on supplier_payments (supplier_id);
create index if not exists idx_supplier_payments_date on supplier_payments (pay_date);

alter table stock_receipts add column if not exists supplier_id uuid references suppliers (id) on delete set null;
alter table stock_receipts add column if not exists po_item_id uuid references purchase_order_items (id) on delete set null;
create index if not exists idx_receipts_supplier on stock_receipts (supplier_id) where supplier_id is not null;
