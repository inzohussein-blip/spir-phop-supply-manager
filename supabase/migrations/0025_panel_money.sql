-- 0025_panel_money.sql — the admin panel catches up with the sales station: credit invoices and
-- payments (lab balances, statements, overdue), editing a saved invoice, and the trash.
-- Every statement can run again safely: the app also applies this file on first use
-- (src/lib/panel/schema.ts), so databases made before it need no manual step.

-- ── Invoices: cash or credit, due date, last edit, the trash ────────────────
alter table sales add column if not exists pay text not null default 'cash';
alter table sales add column if not exists due_date date;
alter table sales add column if not exists edited_at timestamptz;
alter table sales add column if not exists deleted_at timestamptz;
alter table sales add column if not exists status_before text;
alter table sales drop constraint if exists sales_status_check;
alter table sales add constraint sales_status_check check (status in ('done', 'cancelled', 'deleted'));
alter table sales drop constraint if exists sales_pay_check;
alter table sales add constraint sales_pay_check check (pay in ('cash', 'credit'));
create index if not exists idx_sales_deleted on sales (deleted_at) where deleted_at is not null;

-- ── A lab's account: what it owed before (رصيد سابق) and the most it may owe ─
alter table labs add column if not exists opening_balance numeric(14, 2) not null default 0;
alter table labs add column if not exists credit_limit numeric(14, 2) not null default 0;

-- ── Payments from labs (سندات القبض) ────────────────────────────────────────
create sequence if not exists receipt_no_seq start 1;
create table if not exists payments (
  id          uuid primary key default gen_random_uuid(),
  receipt_no  integer not null unique default nextval('receipt_no_seq'),
  lab_id      uuid not null references labs (id) on delete cascade,
  lab_name    text not null,
  pay_date    date not null default current_date,
  amount      numeric(14, 2) not null check (amount > 0),
  method      text not null default 'cash' check (method in ('cash', 'transfer', 'cheque')),
  note        text,
  sale_id     uuid references sales (id) on delete set null,
  created_by  uuid references app_users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists idx_payments_lab on payments (lab_id, pay_date);
create index if not exists idx_payments_sale on payments (sale_id);
