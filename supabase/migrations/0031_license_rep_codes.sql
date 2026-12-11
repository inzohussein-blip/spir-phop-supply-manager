-- 0031_license_rep_codes.sql — a rep's short sign-in code (XXXX-XXXX-XXXX, like a company code):
-- only its hash, and which company and rep it belongs to. The rep's details stay in the company's
-- own database. The app also creates this on first use, so existing databases need no manual step.

create table if not exists license_rep_codes (
  hash       text primary key,  -- sha256 of the normalised code
  license_id text not null,     -- the company's code
  rep_id     text not null      -- the rep, in the company's own «محطة المندوب»
);
create index if not exists license_rep_codes_license on license_rep_codes (license_id);
