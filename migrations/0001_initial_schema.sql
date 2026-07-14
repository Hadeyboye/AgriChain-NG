-- AgriChain NG — Initial Schema
-- Post-harvest agritech supply-chain platform for Nigeria
-- Design: mobile/offline-first. All timestamps are ISO8601 UTC strings.
-- Money is stored in kobo (integer) to avoid floating point errors (100 kobo = 1 NGN).

-- ============================================================
-- Reference / master data
-- ============================================================

-- Nigerian states (36 + FCT). Used for geo-matching & logistics zones.
CREATE TABLE IF NOT EXISTS states (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL UNIQUE,
  zone          TEXT NOT NULL,            -- geopolitical zone
  capital       TEXT NOT NULL,
  lat           REAL,
  lng           REAL
);

-- Crops with post-harvest perishability profile (drives spoilage engine).
CREATE TABLE IF NOT EXISTS crops (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  name                  TEXT NOT NULL UNIQUE,
  name_ha               TEXT,             -- Hausa
  name_yo               TEXT,             -- Yoruba
  name_ig               TEXT,             -- Igbo
  category              TEXT NOT NULL,    -- grain | tuber | vegetable | fruit | legume | cash
  -- perishability: 1 (very stable, e.g. maize) .. 5 (highly perishable, e.g. tomato)
  perishability         INTEGER NOT NULL DEFAULT 3,
  -- baseline shelf life in days under ambient Nigerian conditions
  ambient_shelf_days    INTEGER NOT NULL DEFAULT 14,
  -- shelf life with proper cold-chain storage
  cold_shelf_days       INTEGER NOT NULL DEFAULT 30,
  -- ideal storage temperature range (Celsius)
  ideal_temp_min        REAL,
  ideal_temp_max        REAL,
  ideal_humidity_min    INTEGER,
  ideal_humidity_max    INTEGER,
  unit                  TEXT NOT NULL DEFAULT 'kg'  -- kg | bag | crate | tonne
);

-- ============================================================
-- Users: farmers, buyers, transporters, aggregators, admins
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  phone         TEXT NOT NULL UNIQUE,     -- E.164, primary identity (USSD/WhatsApp friendly)
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'farmer', -- farmer | buyer | transporter | aggregator | admin
  language      TEXT NOT NULL DEFAULT 'en',     -- en | ha | yo | ig | pcm (pidgin)
  state_id      INTEGER,
  lga           TEXT,                     -- Local Government Area
  lat           REAL,
  lng           REAL,
  -- KYC / verification for fintech & trust
  verified      INTEGER NOT NULL DEFAULT 0,     -- 0 | 1
  bvn_hash      TEXT,                     -- hashed BVN, never store raw (NDPR)
  paystack_recipient_code TEXT,          -- for payouts
  consent_ndpr  INTEGER NOT NULL DEFAULT 0,     -- explicit data-processing consent
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (state_id) REFERENCES states(id)
);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_state ON users(state_id);

-- ============================================================
-- Harvest logs — the core event a farmer records
-- ============================================================
CREATE TABLE IF NOT EXISTS harvests (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  public_ref        TEXT NOT NULL UNIQUE,      -- human/QR traceability code e.g. ACN-XXXXXX
  farmer_id         INTEGER NOT NULL,
  crop_id           INTEGER NOT NULL,
  quantity          REAL NOT NULL,             -- in crop.unit
  unit              TEXT NOT NULL DEFAULT 'kg',
  quality_grade     TEXT DEFAULT 'B',          -- A | B | C
  harvest_date      TEXT NOT NULL,
  state_id          INTEGER,
  lga               TEXT,
  -- storage context (drives spoilage prediction)
  storage_type      TEXT DEFAULT 'ambient',    -- ambient | shaded | ventilated | cold
  -- latest computed spoilage risk snapshot (cached; recomputed on read too)
  spoilage_risk     INTEGER DEFAULT 0,         -- 0..100
  est_spoil_date    TEXT,
  status            TEXT NOT NULL DEFAULT 'stored', -- stored | listed | sold | in_transit | delivered | lost
  synced            INTEGER NOT NULL DEFAULT 1, -- offline-sync flag
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (farmer_id) REFERENCES users(id),
  FOREIGN KEY (crop_id) REFERENCES crops(id),
  FOREIGN KEY (state_id) REFERENCES states(id)
);
CREATE INDEX IF NOT EXISTS idx_harvests_farmer ON harvests(farmer_id);
CREATE INDEX IF NOT EXISTS idx_harvests_status ON harvests(status);
CREATE INDEX IF NOT EXISTS idx_harvests_crop ON harvests(crop_id);

-- ============================================================
-- Marketplace listings
-- ============================================================
CREATE TABLE IF NOT EXISTS listings (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  harvest_id        INTEGER NOT NULL,
  seller_id         INTEGER NOT NULL,
  price_per_unit    INTEGER NOT NULL,          -- kobo per unit
  quantity_available REAL NOT NULL,
  min_order         REAL DEFAULT 1,
  status            TEXT NOT NULL DEFAULT 'active', -- active | reserved | sold | expired
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (harvest_id) REFERENCES harvests(id),
  FOREIGN KEY (seller_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status);

-- ============================================================
-- Orders (buyer commits to a listing)
-- ============================================================
CREATE TABLE IF NOT EXISTS orders (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  public_ref        TEXT NOT NULL UNIQUE,
  listing_id        INTEGER NOT NULL,
  buyer_id          INTEGER NOT NULL,
  seller_id         INTEGER NOT NULL,
  quantity          REAL NOT NULL,
  total_amount      INTEGER NOT NULL,          -- kobo
  payment_status    TEXT NOT NULL DEFAULT 'pending', -- pending | escrow | paid | refunded
  payment_ref       TEXT,                      -- Paystack reference
  fulfillment_status TEXT NOT NULL DEFAULT 'pending', -- pending | assigned | in_transit | delivered | cancelled
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (listing_id) REFERENCES listings(id),
  FOREIGN KEY (buyer_id) REFERENCES users(id),
  FOREIGN KEY (seller_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_orders_buyer ON orders(buyer_id);
CREATE INDEX IF NOT EXISTS idx_orders_seller ON orders(seller_id);

-- ============================================================
-- Logistics / cold-chain coordination
-- ============================================================
CREATE TABLE IF NOT EXISTS transporters (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id           INTEGER NOT NULL,
  vehicle_type      TEXT NOT NULL DEFAULT 'truck', -- truck | van | motorcycle | refrigerated
  capacity_kg       REAL NOT NULL DEFAULT 1000,
  has_cold_chain    INTEGER NOT NULL DEFAULT 0,
  base_state_id     INTEGER,
  rate_per_km       INTEGER DEFAULT 0,         -- kobo
  available         INTEGER NOT NULL DEFAULT 1,
  rating            REAL DEFAULT 5.0,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (base_state_id) REFERENCES states(id)
);

CREATE TABLE IF NOT EXISTS shipments (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id          INTEGER NOT NULL,
  transporter_id    INTEGER,
  pickup_state_id   INTEGER,
  dropoff_state_id  INTEGER,
  distance_km       REAL,
  cost              INTEGER,                   -- kobo
  cold_chain        INTEGER NOT NULL DEFAULT 0,
  status            TEXT NOT NULL DEFAULT 'requested', -- requested | assigned | picked_up | in_transit | delivered
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (transporter_id) REFERENCES transporters(id)
);

-- ============================================================
-- Traceability events (immutable-ish audit trail per harvest)
-- ============================================================
CREATE TABLE IF NOT EXISTS trace_events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  harvest_id    INTEGER NOT NULL,
  event_type    TEXT NOT NULL,   -- harvested | stored | listed | sold | picked_up | in_transit | delivered | inspected
  actor_id      INTEGER,
  location      TEXT,
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (harvest_id) REFERENCES harvests(id)
);
CREATE INDEX IF NOT EXISTS idx_trace_harvest ON trace_events(harvest_id);

-- ============================================================
-- Fintech: payments & micro-insurance
-- ============================================================
CREATE TABLE IF NOT EXISTS payments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id      INTEGER,
  user_id       INTEGER NOT NULL,
  amount        INTEGER NOT NULL,     -- kobo
  type          TEXT NOT NULL,        -- charge | payout | refund | insurance_premium | insurance_payout
  provider      TEXT DEFAULT 'paystack',
  provider_ref  TEXT,
  status        TEXT NOT NULL DEFAULT 'pending', -- pending | success | failed
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS insurance_policies (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  harvest_id    INTEGER NOT NULL,
  farmer_id     INTEGER NOT NULL,
  premium       INTEGER NOT NULL,     -- kobo
  coverage      INTEGER NOT NULL,     -- kobo
  status        TEXT NOT NULL DEFAULT 'active', -- active | claimed | expired
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (harvest_id) REFERENCES harvests(id),
  FOREIGN KEY (farmer_id) REFERENCES users(id)
);

-- ============================================================
-- Weather / market price snapshots (feeds spoilage + pricing)
-- ============================================================
CREATE TABLE IF NOT EXISTS weather_snapshots (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  state_id      INTEGER NOT NULL,
  temp_c        REAL,
  humidity      INTEGER,
  rainfall_mm   REAL,
  recorded_at   TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (state_id) REFERENCES states(id)
);

CREATE TABLE IF NOT EXISTS market_prices (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  crop_id       INTEGER NOT NULL,
  state_id      INTEGER,
  price_per_unit INTEGER NOT NULL,    -- kobo
  unit          TEXT DEFAULT 'kg',
  source        TEXT DEFAULT 'platform',
  recorded_at   TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (crop_id) REFERENCES crops(id),
  FOREIGN KEY (state_id) REFERENCES states(id)
);

-- USSD/WhatsApp session store (stateful menu navigation)
CREATE TABLE IF NOT EXISTS ussd_sessions (
  session_id    TEXT PRIMARY KEY,
  phone         TEXT NOT NULL,
  state         TEXT,                 -- current menu node
  context       TEXT,                 -- JSON blob of in-progress data
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
