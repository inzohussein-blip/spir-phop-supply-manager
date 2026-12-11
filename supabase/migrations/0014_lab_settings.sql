-- 0014_lab_settings.sql — company identity and report settings typed in Settings (no built-in text).
-- Key/value pairs: "settings" (the report customizer as JSON) and the images img_logo,
-- img_signature and img_stamp (small data URLs).
-- The app also creates this table on first use, so existing databases need no manual step.

create table if not exists lab_settings (
  key        text primary key,
  value      text not null default '',
  updated_at timestamptz not null default now()
);
