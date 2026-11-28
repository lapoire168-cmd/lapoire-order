-- ========================================================
-- LAPOIRE POS — SUPABASE DATABASE SCHEMA & SEED DATA
-- ========================================================

-- 1. ลบตารางเดิมถ้ามี (เพื่อความสะอาดในการเริ่มต้นใหม่)
DROP TABLE IF EXISTS order_items CASCADE;
DROP TABLE IF EXISTS orders CASCADE;
DROP TABLE IF EXISTS product_options CASCADE;
DROP TABLE IF EXISTS option_groups CASCADE;
DROP TABLE IF EXISTS menu CASCADE;
DROP TABLE IF EXISTS categories CASCADE;
DROP TABLE IF EXISTS settings CASCADE;
DROP TABLE IF EXISTS stock_logs CASCADE;
DROP TABLE IF EXISTS stocks CASCADE;
DROP TABLE IF EXISTS accounting_transactions CASCADE;

-- 2. ตารางหมวดหมู่สินค้า (Categories)
CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_order INTEGER DEFAULT 1,
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. ตารางรายการสินค้า (Menu)
CREATE TABLE menu (
  sku TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  image TEXT DEFAULT '',
  lang2 TEXT DEFAULT '',
  category TEXT DEFAULT 'อื่น ๆ',
  active BOOLEAN DEFAULT true,
  sort_order INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. ตารางกลุ่มตัวเลือก (OptionGroups)
CREATE TABLE option_groups (
  group_id TEXT PRIMARY KEY,
  sku TEXT NOT NULL REFERENCES menu(sku) ON DELETE CASCADE,
  group_name TEXT NOT NULL,
  selection_type TEXT DEFAULT 'SINGLE', -- 'SINGLE' หรือ 'MULTIPLE'
  required BOOLEAN DEFAULT false,
  min_select INTEGER DEFAULT 0,
  max_select INTEGER DEFAULT 1,
  active BOOLEAN DEFAULT true,
  sort_order INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. ตารางตัวเลือกย่อย (ProductOptions)
CREATE TABLE product_options (
  option_id TEXT PRIMARY KEY,
  sku TEXT NOT NULL REFERENCES menu(sku) ON DELETE CASCADE,
  group_id TEXT NOT NULL REFERENCES option_groups(group_id) ON DELETE CASCADE,
  option_group TEXT NOT NULL,
  option_name TEXT NOT NULL,
  extra_price NUMERIC(10,2) DEFAULT 0,
  active BOOLEAN DEFAULT true,
  sort_order INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. ตารางบันทึกการชำระเงิน/หัวบิล (Orders)
CREATE TABLE orders (
  id BIGSERIAL PRIMARY KEY,
  invoice TEXT UNIQUE NOT NULL,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  total NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_type TEXT NOT NULL, -- 'QR', 'CASH', 'PLATFORM'
  cash_received NUMERIC(10,2) DEFAULT 0,
  change_amount NUMERIC(10,2) DEFAULT 0,
  order_note TEXT DEFAULT '',
  status TEXT DEFAULT 'PAID', -- 'PAID', 'CANCELLED'
  source TEXT DEFAULT 'POS',  -- 'POS', 'DELIVERY_APP', 'WEBSITE'
  source_detail TEXT DEFAULT '',
  external_order_id TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. ตารางรายการย่อยในบิล (Order Items)
CREATE TABLE order_items (
  id BIGSERIAL PRIMARY KEY,
  invoice TEXT NOT NULL REFERENCES orders(invoice) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  line_total NUMERIC(10,2) NOT NULL DEFAULT 0,
  note TEXT DEFAULT '',
  options_text TEXT DEFAULT '',
  options_json JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. ตารางการตั้งค่าร้าน (Settings)
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

-- 9. ตารางคลังสต็อกวัตถุดิบและสินค้า (Stocks - สำหรับหน้า Admin)
CREATE TABLE stocks (
  id BIGSERIAL PRIMARY KEY,
  item_name TEXT NOT NULL,
  sku TEXT DEFAULT '',
  category TEXT DEFAULT 'วัตถุดิบ',
  unit TEXT DEFAULT 'ชิ้น',
  current_qty NUMERIC(10,2) NOT NULL DEFAULT 0,
  min_qty NUMERIC(10,2) NOT NULL DEFAULT 5,
  cost_per_unit NUMERIC(10,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. ตารางบันทึกประวัติการเบิก/เข้าสต็อก (Stock Logs)
CREATE TABLE stock_logs (
  id BIGSERIAL PRIMARY KEY,
  stock_id BIGINT REFERENCES stocks(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  type TEXT NOT NULL, -- 'IN' (รับเข้า), 'OUT' (เบิก/ขาย), 'WASTE' (ของเสีย/ทิ้ง)
  qty NUMERIC(10,2) NOT NULL,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 11. ตารางบัญชีรายรับ-รายจ่าย (Accounting Transactions - สำหรับหน้า Admin)
CREATE TABLE accounting_transactions (
  id BIGSERIAL PRIMARY KEY,
  type TEXT NOT NULL, -- 'INCOME' (รายรับ), 'EXPENSE' (รายจ่าย)
  category TEXT NOT NULL, -- 'ค่าวัตถุดิบ', 'ค่าเช่า', 'ค่าไฟ', 'ยอดขายหน้าร้าน', 'อื่นๆ'
  amount NUMERIC(10,2) NOT NULL,
  tx_date DATE NOT NULL DEFAULT CURRENT_DATE,
  note TEXT DEFAULT '',
  invoice TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 12. เปิดใช้งาน Row Level Security (RLS) เพื่อความปลอดภัย
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu ENABLE ROW LEVEL SECURITY;
ALTER TABLE option_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE stocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_transactions ENABLE ROW LEVEL SECURITY;

-- นโยบายสิทธิ์ (Policies) ให้หน้าร้านอ่านและบันทึกได้สะดวก
CREATE POLICY "Public read categories" ON categories FOR SELECT USING (true);
CREATE POLICY "Public write categories" ON categories FOR ALL USING (true);

CREATE POLICY "Public read menu" ON menu FOR SELECT USING (true);
CREATE POLICY "Public write menu" ON menu FOR ALL USING (true);

CREATE POLICY "Public read option_groups" ON option_groups FOR SELECT USING (true);
CREATE POLICY "Public write option_groups" ON option_groups FOR ALL USING (true);

CREATE POLICY "Public read product_options" ON product_options FOR SELECT USING (true);
CREATE POLICY "Public write product_options" ON product_options FOR ALL USING (true);

CREATE POLICY "Public read orders" ON orders FOR SELECT USING (true);
CREATE POLICY "Public insert orders" ON orders FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update orders" ON orders FOR UPDATE USING (true);

CREATE POLICY "Public read order_items" ON order_items FOR SELECT USING (true);
CREATE POLICY "Public insert order_items" ON order_items FOR INSERT WITH CHECK (true);

CREATE POLICY "Public read settings" ON settings FOR SELECT USING (true);
CREATE POLICY "Public write settings" ON settings FOR ALL USING (true);

CREATE POLICY "Public stocks" ON stocks FOR ALL USING (true);
CREATE POLICY "Public stock_logs" ON stock_logs FOR ALL USING (true);
CREATE POLICY "Public accounting" ON accounting_transactions FOR ALL USING (true);

-- ========================================================
-- 13. SEED ข้อมูลเริ่มต้นจาก GOOGLE SHEETS เดิม
-- ========================================================

-- ตั้งค่าร้าน
INSERT INTO settings (key, value) VALUES
('ShopName', 'Lapoire'),
('Currency', 'THB'),
('DefaultPaymentType', 'QR'),
('QRImage', '');

-- หมวดหมู่
INSERT INTO categories (id, name, sort_order, active) VALUES
('CAT001', 'บราวนี่', 1, true),
('CAT002', 'เครปเย็น', 2, true),
('CAT003', 'เค้กและมัฟฟิน', 3, true),
('CAT004', 'บรูกกี้', 4, true),
('CAT005', 'เครื่องดื่ม', 5, true),
('CAT006', 'ขนมปังและอื่น ๆ', 6, true);

-- เมนูสินค้า
INSERT INTO menu (sku, name, price, lang2, category, active, sort_order) VALUES
('LAP001', 'บราวนี่ถาด', 55.00, 'Brownie', 'บราวนี่', true, 1),
('LAP002', 'บราวนี่ถ้วยเล็ก', 20.00, 'Brownie Cup', 'บราวนี่', true, 2),
('LAP003', 'บราวนี่หนึบ', 10.00, 'Chewy Brownie', 'บราวนี่', true, 3),
('LAP004', 'ช็อกโกแลตชิปมัฟฟิน', 15.00, 'Chocolate Chip Muffin', 'เค้กและมัฟฟิน', true, 4),
('LAP005', 'บานาน่าช็อกชิปเค้ก', 45.00, 'Banana Choc Chip Cake', 'เค้กและมัฟฟิน', true, 5),
('LAP006', 'เครปเย็น', 20.00, 'Cold Crepe', 'เครปเย็น', true, 6),
('LAP007', 'เครปเย็นคาราเมลบิสคอฟ', 69.00, 'Caramel Biscoff Crepe', 'เครปเย็น', true, 7),
('LAP008', 'บรูกกี้ชิ้นเล็ก', 20.00, 'Brookie', 'บรูกกี้', true, 8);

-- กลุ่มตัวเลือกรสชาติของเครปเย็น (LAP006)
INSERT INTO option_groups (group_id, sku, group_name, selection_type, required, min_select, max_select, active, sort_order) VALUES
('GRP-CREPE-FLAVOR', 'LAP006', 'รสชาติ', 'SINGLE', true, 1, 1, true, 1);

-- ตัวเลือกย่อยของเครปเย็น
INSERT INTO product_options (option_id, sku, group_id, option_group, option_name, extra_price, active, sort_order) VALUES
('OPT-CREPE-1', 'LAP006', 'GRP-CREPE-FLAVOR', 'รสชาติ', 'โอรีโอ้', 0.00, true, 1),
('OPT-CREPE-2', 'LAP006', 'GRP-CREPE-FLAVOR', 'รสชาติ', 'สตรอว์เบอร์รี', 0.00, true, 2),
('OPT-CREPE-3', 'LAP006', 'GRP-CREPE-FLAVOR', 'รสชาติ', 'บลูเบอร์รี', 0.00, true, 3),
('OPT-CREPE-4', 'LAP006', 'GRP-CREPE-FLAVOR', 'รสชาติ', 'ช็อกชิพ', 0.00, true, 4);

-- ตัวอย่างสต็อกตั้งต้น แยกเป็น 3 หมวด: ขนม, เครื่องดื่ม, วัตถุดิบ
INSERT INTO stocks (item_name, sku, category, unit, current_qty, min_qty, cost_per_unit) VALUES
-- หมวด ขนม
('เซตบราวนี่ถาด 2 ถาด', 'LAP001', 'ขนม', 'เซต', 10, 2, 50.00),
('เซตเค้กกล้วยหอมช็อกโกแลตชิพ 1 โลฟ + บราวนี่ถาด 1 ถาด', 'LAP002', 'ขนม', 'เซต', 10, 2, 50.00),
('เซตเครปเย็นคละรสชาติ 5 กล่อง', 'LAP003', 'ขนม', 'เซต', 10, 2, 50.00),
('เซตขนมปังกรอบเนยน้ำตาลถุงเล็ก 3 ถุง', 'LAP004', 'ขนม', 'เซต', 10, 2, 50.00),
('บราวนี่ถาด', 'LAP005', 'ขนม', 'ถาด', 20, 5, 25.00),
('บราวนี่ถ้วยเล็ก', 'LAP006', 'ขนม', 'ถ้วย', 30, 10, 8.00),
('บราวนี่หนึบ', 'LAP007', 'ขนม', 'ชิ้น', 40, 10, 4.00),
('มัฟฟินช็อกชิพ', 'LAP008', 'ขนม', 'ชิ้น', 25, 5, 6.00),
('เค้กกล้วยหอมช็อกโกแลตชิพ', 'LAP009', 'ขนม', 'โลฟ', 15, 3, 20.00),
('เครปเย็น', 'LAP010', 'ขนม', 'กล่อง', 30, 5, 8.00),
('เครปเย็นคาราเมลบิสคอฟ', 'LAP011', 'ขนม', 'กล่อง', 20, 5, 28.00),
('บรู๊คกี้ชิ้นเล็ก', 'LAP012', 'บรู๊คกี้', 'ชิ้น', 35, 10, 8.00),
('บรู๊คกี้ชิ้นใหญ่', 'LAP013', 'บรู๊คกี้', 'ชิ้น', 20, 5, 22.00),
('ขนมปังกรอบเนยน้ำตาลถุงเล็ก', 'LAP014', 'ขนมปังกรอบ', 'ถุง', 25, 5, 14.00),
('ขนมปังกรอบเนยน้ำตาลซีลแยกถุง', 'LAP015', 'ขนมปังกรอบ', 'กล่อง', 20, 5, 20.00),
('ขนมปังกรอบหัวกะโหลกเนยน้ำตาล', 'LAP016', 'ขนมปังกรอบ', 'กระปุก', 15, 3, 32.00),
('ขนมปังกรอบหัวกะโหลกเนยกระเทียม', 'LAP017', 'ขนมปังกรอบ', 'กระปุก', 15, 3, 32.00),

-- หมวด เครื่องดื่ม
('ชาไทย', 'LAP018', 'เครื่องดื่ม', 'แก้ว', 50, 10, 10.00),
('ชามะนาว', 'LAP019', 'เครื่องดื่ม', 'แก้ว', 50, 10, 10.00),
('ชาเย็น', 'LAP020', 'เครื่องดื่ม', 'แก้ว', 50, 10, 10.00),
('มัทฉะลาเต้', 'LAP021', 'เครื่องดื่ม', 'แก้ว', 40, 10, 12.00),
('ชุดเครื่องดื่มคู่', 'LAP022', 'เครื่องดื่ม', 'ชุด', 30, 5, 18.00),

-- หมวด วัตถุดิบ
('แป้งสาลีเอนกประสงค์', '', 'วัตถุดิบ', 'กก.', 10, 2, 45.00),
('ช็อกโกแลตแท้ 70%', '', 'วัตถุดิบ', 'กก.', 5, 1, 320.00),
('เนยสดแท้', '', 'วัตถุดิบ', 'กก.', 8, 2, 180.00),
('น้ำตาลทรายขาว', '', 'วัตถุดิบ', 'กก.', 15, 3, 28.00),
('ไข่ไก่สด เบอร์ 2', '', 'วัตถุดิบ', 'ฟอง', 60, 15, 4.50),
('ผงโกโก้พรีเมียม', '', 'วัตถุดิบ', 'กก.', 4, 1, 250.00),
('นมสดพาสเจอร์ไรส์', '', 'วัตถุดิบ', 'ลิตร', 12, 3, 45.00),
('ผงชาไทยตรามือ', '', 'วัตถุดิบ', 'ถุง', 6, 2, 75.00),
('ผงมัทฉะเกรดพิธีการ', '', 'วัตถุดิบ', 'ถุง', 3, 1, 350.00);
