-- 0034_panel_operations.sql — the admin panel's daily operations (after spir-lab-manager): the
-- delivery desk (an invoice prepared → shipped → delivered, who took it and who received it), the
-- calendar's own entries (rep visits and reminders), and the staff with their shifts (and
-- substitutes) and attendance. Every statement can run again safely (src/lib/panel/schema.ts).

create table if not exists deliveries (
  id            uuid primary key default gen_random_uuid(),
  sale_id       uuid not null unique references sales (id) on delete cascade,
  status        text not null default 'prepare' check (status in ('prepare', 'shipped', 'delivered', 'failed')),
  planned_date  date,
  driver        text,
  receiver      text,
  note          text,
  shipped_at    timestamptz,
  delivered_at  timestamptz,
  updated_by    uuid references app_users (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists idx_deliveries_planned on deliveries (planned_date);

create table if not exists calendar_events (
  id          uuid primary key default gen_random_uuid(),
  day         date not null,
  at_time     text,
  kind        text not null default 'note' check (kind in ('visit', 'note')),
  title       text not null,
  lab_id      uuid references labs (id) on delete set null,
  who         text,
  done        boolean not null default false,
  created_by  uuid references app_users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists idx_calendar_day on calendar_events (day);

create table if not exists staff (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  phone       text,
  job         text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
create table if not exists staff_shifts (
  id             uuid primary key default gen_random_uuid(),
  staff_id       uuid not null references staff (id) on delete cascade,
  day            date not null,
  start_time     text not null default '08:00',
  end_time       text not null default '16:00',
  substitute_id  uuid references staff (id) on delete set null,
  note           text,
  created_at     timestamptz not null default now()
);
create index if not exists idx_shifts_day on staff_shifts (day);
create table if not exists staff_attendance (
  staff_id   uuid not null references staff (id) on delete cascade,
  day        date not null,
  status     text not null default 'present' check (status in ('present', 'late', 'absent', 'leave')),
  check_in   text,
  check_out  text,
  note       text,
  primary key (staff_id, day)
);
