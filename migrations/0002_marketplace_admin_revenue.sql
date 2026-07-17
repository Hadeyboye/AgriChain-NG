-- AgriChain NG — Migration 0002
-- Advanced product logging, 2026 marketplace, admin, and revenue engine.

-- ---- Users: password (admin login), avatar, business info ----
ALTER TABLE users ADD COLUMN password_hash TEXT;              -- for admin/staff login
ALTER TABLE users ADD COLUMN avatar_url TEXT;
ALTER TABLE users ADD COLUMN business_name TEXT;
ALTER TABLE users ADD COLUMN bio TEXT;
ALTER TABLE users ADD COLUMN subscription_tier TEXT NOT NULL DEFAULT 'free'; -- free | pro | enterprise
ALTER TABLE users ADD COLUMN rating REAL DEFAULT 5.0;
ALTER TABLE users ADD COLUMN total_sales INTEGER NOT NULL DEFAULT 0;  -- kobo lifetime

-- ---- Harvests: advanced product attributes ----
ALTER TABLE harvests ADD COLUMN description TEXT;
ALTER TABLE harvests ADD COLUMN images TEXT;                  -- JSON array of image URLs
ALTER TABLE harvests ADD COLUMN variety TEXT;                 -- e.g. "UTC tomato", "Ofada rice"
ALTER TABLE harvests ADD COLUMN organic INTEGER NOT NULL DEFAULT 0;
ALTER TABLE harvests ADD COLUMN moisture_pct REAL;
ALTER TABLE harvests ADD COLUMN packaging TEXT;               -- e.g. "50kg bag", "wooden crate"
ALTER TABLE harvests ADD COLUMN certifications TEXT;          -- JSON array

-- ---- Listings: rich marketplace fields ----
ALTER TABLE listings ADD COLUMN title TEXT;
ALTER TABLE listings ADD COLUMN description TEXT;
ALTER TABLE listings ADD COLUMN images TEXT;                  -- JSON array (falls back to harvest images)
ALTER TABLE listings ADD COLUMN boosted INTEGER NOT NULL DEFAULT 0;   -- paid promotion
ALTER TABLE listings ADD COLUMN boost_expires TEXT;
ALTER TABLE listings ADD COLUMN views INTEGER NOT NULL DEFAULT 0;
ALTER TABLE listings ADD COLUMN delivery_available INTEGER NOT NULL DEFAULT 1;
ALTER TABLE listings ADD COLUMN negotiable INTEGER NOT NULL DEFAULT 1;

-- ---- Platform settings (admin-controlled revenue knobs) ----
CREATE TABLE IF NOT EXISTS platform_settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  description TEXT,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---- Revenue ledger: every platform earning event ----
CREATE TABLE IF NOT EXISTS revenue_ledger (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  source        TEXT NOT NULL,     -- commission | boost | subscription | insurance_margin | logistics_fee | listing_fee
  order_id      INTEGER,
  user_id       INTEGER,
  amount        INTEGER NOT NULL,  -- kobo earned by platform
  currency      TEXT NOT NULL DEFAULT 'NGN',
  paystack_ref  TEXT,              -- if collected via Paystack
  status        TEXT NOT NULL DEFAULT 'accrued', -- accrued | collected | settled
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_revenue_source ON revenue_ledger(source);
CREATE INDEX IF NOT EXISTS idx_revenue_status ON revenue_ledger(status);

-- ---- Product reviews (2026 marketplace standard) ----
CREATE TABLE IF NOT EXISTS reviews (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id  INTEGER,
  seller_id   INTEGER NOT NULL,
  buyer_id    INTEGER NOT NULL,
  rating      INTEGER NOT NULL,  -- 1..5
  comment     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---- Default platform settings & revenue config ----
INSERT OR IGNORE INTO platform_settings (key, value, description) VALUES
('commission_pct', '5.0', 'Platform commission on each completed sale (%)'),
('listing_fee_kobo', '0', 'Flat fee to publish a listing (kobo). 0 = free'),
('boost_fee_kobo', '50000', 'Fee to boost/promote a listing for 7 days (kobo) = ₦500'),
('insurance_margin_pct', '20.0', 'Platform margin on insurance premiums (%)'),
('logistics_fee_pct', '8.0', 'Platform fee on logistics bookings (%)'),
('sub_pro_kobo', '250000', 'Pro subscription monthly (kobo) = ₦2,500'),
('sub_enterprise_kobo', '1500000', 'Enterprise subscription monthly (kobo) = ₦15,000'),
('payout_email', 'owner@agrichain.ng', 'Platform owner settlement email'),
('currency', 'NGN', 'Platform currency');
