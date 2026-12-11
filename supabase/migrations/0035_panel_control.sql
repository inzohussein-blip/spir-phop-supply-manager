-- 0035_panel_control.sql — the admin panel's controls (after spir-lab-manager): limits per user
-- (the most discount an invoice may carry, returns, selling past a lab's credit limit) and the
-- approvals the admin decides on (an invoice past those limits, a return, a cancellation).
-- Every statement can run again safely (src/lib/panel/schema.ts).

alter table app_users add column if not exists max_discount numeric(5, 2);
alter table app_users add column if not exists can_return boolean not null default true;
alter table app_users add column if not exists can_over_limit boolean not null default false;

create sequence if not exists approval_no_seq start 1;
create table if not exists approvals (
  id            uuid primary key default gen_random_uuid(),
  approval_no   integer not null unique default nextval('approval_no_seq'),
  kind          text not null check (kind in ('sale', 'return', 'cancel')),
  title         text not null,
  reason        text,
  amount        numeric(14, 2) not null default 0,
  payload       jsonb not null default '{}'::jsonb,
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'failed')),
  requested_by  uuid references app_users (id) on delete set null,
  decided_by    uuid references app_users (id) on delete set null,
  decided_at    timestamptz,
  result        text,
  ref_id        uuid,
  created_at    timestamptz not null default now()
);
create index if not exists idx_approvals_status on approvals (status, created_at);
