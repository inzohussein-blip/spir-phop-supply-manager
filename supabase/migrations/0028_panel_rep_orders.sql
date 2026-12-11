-- 0028_panel_rep_orders.sql — orders a rep takes on the phone («طلب مندوب») land as open
-- quotations marked with where they came from and who took them. Safe to run again (the app also
-- applies it on first use: src/lib/panel/schema.ts).
alter table quotes add column if not exists origin text not null default 'desk';
alter table quotes add column if not exists rep text;
create index if not exists idx_quotes_origin_date on quotes (origin, quote_date);
