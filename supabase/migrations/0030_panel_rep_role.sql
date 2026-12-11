-- 0030_panel_rep_role.sql — the «مندوب» role: an account that opens only «طلب مندوب» and sends
-- orders in its own name. Safe to run again (the app also applies it on first use:
-- src/lib/panel/schema.ts).
alter table app_users drop constraint if exists app_users_role_check;
alter table app_users add constraint app_users_role_check check (role in ('admin', 'sales', 'accountant', 'rep'));
