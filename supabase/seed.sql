-- seed.sql — sample data for local (PGlite) development.
-- Passwords are bcrypt-hashed via pgcrypto so the same hash verifies on
-- PGlite and hosted Postgres. Default login:  admin / admin123

insert into app_users (username, password_hash, full_name, role)
  values ('admin', crypt('admin123', gen_salt('bf')), 'مدير الشركة', 'admin')
  on conflict (username) do nothing;

-- ── Devices ─────────────────────────────────────────────────────────────────
insert into devices (id, name, kind) values
  ('d0000000-0000-0000-0000-000000000001', 'العناية بالبشرة', 'Skincare — عناية بالبشرة'),
  ('d0000000-0000-0000-0000-000000000002', 'المكياج', 'Makeup — مكياج'),
  ('d0000000-0000-0000-0000-000000000003', 'الملابس', 'Clothing — ملابس'),
  ('d0000000-0000-0000-0000-000000000004', 'الأدوات والإكسسوارات', 'Tools — أدوات')
  on conflict do nothing;

-- ── Items (kits) ────────────────────────────────────────────────────────────
insert into items (id, name, device_id, price, discount_pct, cost, quantity, notes) values
  ('10000000-0000-0000-0000-000000000001', 'COSRX Snail Essence 100ml', 'd0000000-0000-0000-0000-000000000001', 150000, 5, 110000, 37, null),
  ('10000000-0000-0000-0000-000000000002', 'Beauty of Joseon Sunscreen', 'd0000000-0000-0000-0000-000000000001', 120000, 0, 85000, 30, null),
  ('10000000-0000-0000-0000-000000000003', 'Fit Me Foundation', 'd0000000-0000-0000-0000-000000000002', 45000, 10, 30000, 58, null),
  ('10000000-0000-0000-0000-000000000004', 'Rom&nd Lip Tint', 'd0000000-0000-0000-0000-000000000002', 50000, 10, 32000, 49, 'يحفظ بعيداً عن الشمس'),
  ('10000000-0000-0000-0000-000000000005', 'SHEIN Summer Dress', 'd0000000-0000-0000-0000-000000000003', 250000, 5, 180000, 19, null),
  ('10000000-0000-0000-0000-000000000006', 'Oversized Hoodie', 'd0000000-0000-0000-0000-000000000003', 300000, 0, 210000, 15, null),
  ('10000000-0000-0000-0000-000000000007', 'Makeup Brush Set 12pcs', 'd0000000-0000-0000-0000-000000000004', 180000, 0, 130000, 25, null)
  on conflict do nothing;

-- ── Labs ────────────────────────────────────────────────────────────────────
insert into labs (id, name, owner_name, phone, city, address, is_active) values
  ('1a000000-0000-0000-0000-000000000001', 'زينب علي', 'زينب علي', '07701234567', 'بغداد', 'الكرادة - شارع 62', true),
  ('1a000000-0000-0000-0000-000000000002', 'مريم حسين', 'مريم حسين', '07809876543', 'بغداد', 'المنصور', true),
  ('1a000000-0000-0000-0000-000000000003', 'نور كاظم', 'نور كاظم', '07501112233', 'النجف', 'شارع الكوفة', false)
  on conflict do nothing;

-- ── Two sample sales (one with a free item) ─────────────────────────────────
insert into sales (id, lab_id, lab_name, sale_date, gross_total, discount_total, free_value, net_total, cost_total) values
  ('5a000000-0000-0000-0000-000000000001', '1a000000-0000-0000-0000-000000000001', 'زينب علي', current_date - 3, 340000, 21500, 50000, 318500, 272000),
  ('5a000000-0000-0000-0000-000000000002', '1a000000-0000-0000-0000-000000000002', 'مريم حسين', current_date - 1, 450000, 22500, 0, 427500, 330000)
  on conflict do nothing;

insert into sale_items (sale_id, item_id, item_name, device_name, device_kind, qty, unit_price, discount_pct, is_free, line_gross, line_discount, line_total, unit_cost) values
  ('5a000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'Fit Me Foundation', 'المكياج', 'Makeup — مكياج', 2, 45000, 10, false, 90000, 9000, 81000, 30000),
  ('5a000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', 'SHEIN Summer Dress', 'الملابس', 'Clothing — ملابس', 1, 250000, 5, false, 250000, 12500, 237500, 180000),
  ('5a000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', 'Rom&nd Lip Tint', 'المكياج', 'Makeup — مكياج', 1, 50000, 0, true, 0, 0, 0, 32000),
  ('5a000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'COSRX Snail Essence 100ml', 'العناية بالبشرة', 'Skincare — عناية بالبشرة', 3, 150000, 5, false, 450000, 22500, 427500, 110000);
