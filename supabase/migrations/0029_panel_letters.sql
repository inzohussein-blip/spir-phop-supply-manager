-- 0029_panel_letters.sql — the admin panel's authorization letter gets what the letters station's
-- has (after Spir-Margin's transport authorisation): validity, from/to governorate, destination and
-- purpose, the bearer's phone, driver, vehicle and plate, item lines, and cancel. Safe to run again
-- (the app also applies it on first use: src/lib/panel/schema.ts).
alter table authorization_letters add column if not exists items jsonb not null default '[]'::jsonb;
alter table authorization_letters add column if not exists valid_from date;
alter table authorization_letters add column if not exists valid_to date;
alter table authorization_letters add column if not exists from_gov text;
alter table authorization_letters add column if not exists to_gov text;
alter table authorization_letters add column if not exists destination text;
alter table authorization_letters add column if not exists purpose text;
alter table authorization_letters add column if not exists phone text;
alter table authorization_letters add column if not exists driver text;
alter table authorization_letters add column if not exists vehicle text;
alter table authorization_letters add column if not exists plate text;
alter table authorization_letters add column if not exists status text not null default 'issued';
alter table authorization_letters add column if not exists cancelled_at timestamptz;
