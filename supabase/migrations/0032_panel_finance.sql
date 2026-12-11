-- 0032_panel_finance.sql — «الحسابات» in the admin panel (as in spir-lab-manager): expenses, and the
-- daily cash box closing. Every statement can run again safely (also applied on first use by
-- src/lib/panel/schema.ts).

-- ── Expenses (المصروفات): rent, salaries, transport, customs… ───────────────
create table if not exists expenses (
  id          uuid primary key default gen_random_uuid(),
  spent_on    date not null default current_date,
  title       text not null,
  category    text,
  amount      numeric(14, 2) not null check (amount > 0),
  -- Paid from the cash box, or by transfer / cheque (only cash leaves the drawer).
  method      text not null default 'cash' check (method in ('cash', 'transfer', 'cheque')),
  note        text,
  created_by  uuid references app_users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists idx_expenses_spent_on on expenses (spent_on);

-- ── The cash box closing (إغلاق الصندوق): one per day, the cash counted against the records ─
create table if not exists cash_closings (
  day        date primary key,
  expected   numeric(14, 2) not null default 0,  -- cash in − cash out, by the records
  counted    numeric(14, 2) not null default 0,  -- counted in the drawer
  notes      text,
  closed_by  uuid references app_users (id) on delete set null,
  closed_at  timestamptz not null default now()
);

create index if not exists idx_payments_pay_date on payments (pay_date);
create index if not exists idx_returns_date on sale_returns (return_date);
