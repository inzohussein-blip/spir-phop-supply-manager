-- 0002_supply.sql — the supply business: labs (customers), devices, items with prices and
-- stock, stock movements, direct sales with their lines, and authorization letters.

-- ── Labs directory (the customers) ──────────────────────────────────────────
create table if not exists labs (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  owner_name  text,                       -- صاحب الزبون / الشخص المسؤول
  phone       text,
  city        text,
  address     text,
  is_active   boolean not null default true,  -- نشط / غير نشط
  notes       text,
  created_at  timestamptz not null default now()
);
create index if not exists idx_labs_name on labs (name);

-- ── Devices (analysers) that items belong to ────────────────────────────────
create table if not exists devices (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,        -- اسم الجهاز
  kind        text,                        -- نوع الجهاز (Hematology, Chemistry, …)
  notes       text,
  created_at  timestamptz not null default now()
);

-- ── Items (kits / materials) with price, discount and stock ─────────────────
create table if not exists items (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,              -- اسم المنتج
  device_id     uuid references devices (id) on delete set null,
  price         numeric(14, 2) not null default 0 check (price >= 0),        -- السعر الأصلي
  discount_pct  numeric(5, 2) not null default 0 check (discount_pct between 0 and 100),
  cost          numeric(14, 2) not null default 0 check (cost >= 0),         -- كلفة الشراء (للأرباح)
  quantity      integer not null default 0,                                  -- الرصيد في المخزن
  unit          text not null default 'قطعة',
  notes         text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (name, device_id)
);
create index if not exists idx_items_device on items (device_id);

-- ── Stock movements (entries in, sales out, manual adjustments) ─────────────
create table if not exists stock_movements (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references items (id) on delete cascade,
  qty         integer not null,             -- +in / −out
  kind        text not null check (kind in ('in', 'sale', 'free', 'adjust', 'return')),
  unit_cost   numeric(14, 2),
  sale_id     uuid,
  note        text,
  created_by  uuid references app_users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists idx_moves_item on stock_movements (item_id, created_at);

-- ── Sales (direct sales / POS invoices) ─────────────────────────────────────
create sequence if not exists sale_no_seq start 1001;
create table if not exists sales (
  id              uuid primary key default gen_random_uuid(),
  sale_no         integer not null unique default nextval('sale_no_seq'),
  lab_id          uuid references labs (id) on delete set null,
  lab_name        text not null,            -- copied: the invoice keeps the name it was issued to
  sale_date       date not null default current_date,
  gross_total     numeric(14, 2) not null default 0,  -- قبل الخصم (بدون المنتجات المجانية)
  discount_total  numeric(14, 2) not null default 0,  -- الخصومات الممنوحة
  free_value      numeric(14, 2) not null default 0,  -- قيمة المنتجات المجانية بسعرها الأصلي
  net_total       numeric(14, 2) not null default 0,  -- صافي الفاتورة
  cost_total      numeric(14, 2) not null default 0,  -- كلفة كل ما خرج من المخزن (مع المجاني)
  status          text not null default 'done' check (status in ('done', 'cancelled')),
  notes           text,
  created_by      uuid references app_users (id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists idx_sales_date on sales (sale_date);
create index if not exists idx_sales_lab on sales (lab_id);

create table if not exists sale_items (
  id            uuid primary key default gen_random_uuid(),
  sale_id       uuid not null references sales (id) on delete cascade,
  item_id       uuid references items (id) on delete set null,
  item_name     text not null,
  device_name   text,
  device_kind   text,
  qty           integer not null check (qty > 0),
  unit_price    numeric(14, 2) not null default 0,
  discount_pct  numeric(5, 2) not null default 0,
  is_free       boolean not null default false,
  line_gross    numeric(14, 2) not null default 0,
  line_discount numeric(14, 2) not null default 0,
  line_total    numeric(14, 2) not null default 0,
  unit_cost     numeric(14, 2) not null default 0,
  note          text
);
create index if not exists idx_sale_items_sale on sale_items (sale_id);

-- ── Authorization letters (كتاب تخويل) ──────────────────────────────────────
create sequence if not exists letter_no_seq start 1;
create table if not exists authorization_letters (
  id               uuid primary key default gen_random_uuid(),
  letter_no        text not null,
  letter_date      date not null default current_date,
  recipient        text not null,           -- الجهة: المتجر / الشركة
  authorized_name  text not null,           -- اسم الشخص المخوّل
  authorized_id    text,                    -- رقم الهوية
  authorized_title text,                    -- الصفة / الوظيفة
  materials        text,                    -- المنتجات المراد استلامها
  notes            text,
  created_by       uuid references app_users (id) on delete set null,
  created_at       timestamptz not null default now()
);
