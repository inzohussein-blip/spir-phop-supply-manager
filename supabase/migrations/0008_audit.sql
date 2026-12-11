-- 0008_audit.sql — immutable audit trail: every meaningful action (sale created or cancelled,
-- item or lab changed, settings saved) is appended here with who/when/what, for traceability.

create table if not exists audit_log (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid,
  actor_name  text,
  action      text not null,   -- 'sale.created' | 'sale.cancelled' | 'item.updated' | 'lab.created' | …
  entity      text,            -- 'sale' | 'item' | 'lab' | 'letter' | 'settings' | 'user'
  entity_id   uuid,
  details     jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists idx_audit_created on audit_log (created_at desc);
create index if not exists idx_audit_entity on audit_log (entity, entity_id);
