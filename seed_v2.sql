-- AgriChain NG — Seed v2: admin account + rich marketplace products
-- Admin login: username(email) admin@agrichain.ng  /  password AgriChain@2026
-- (password stored as SHA-256 hash, matching src/lib/util sha256Hex)

-- Admin user (id 6 already exists from seed.sql as 'AgriChain Admin'); set credentials.
UPDATE users
SET password_hash = '9f56bfc67cfaf1c34e13e4101aa7439b09ed470de21610723a0030d7f1060f2e',
    business_name = 'AgriChain NG (Platform)',
    subscription_tier = 'enterprise'
WHERE phone = '+2348030000009';

-- Ensure the admin has a stable email-style phone/login handle for username login.
-- We allow login by phone OR by the admin email stored in bio-tagged field.
UPDATE users SET bio = 'admin-email:admin@agrichain.ng' WHERE phone = '+2348030000009';

-- Enrich existing harvests with descriptions, images, variety
UPDATE harvests SET
  description = 'Freshly harvested Grade A plum tomatoes from Nasarawa. Firm, deep-red, ideal for stew and paste. Harvested at peak ripeness.',
  images = '["https://sspark.genspark.ai/cfimages?u1=FYYHtokEFnYqOE%2BXH0hDz4qBhdEhiAjD8NTxNJKYNo4dolM9XZ3sZ9bjOxG1FZdGbJMTzsOKyhEnKA8AEauyJqeyWEPjfdrm4uGxbiZniLyvEmott9V2&u2=mQm%2FZlH9TKOBJ2Ti&width=2560","https://sspark.genspark.ai/cfimages?u1=AZz88jo10j7%2BgmnJ%2FFUkymrSs9d9eG4WHBwguMJfKjCUZ%2FK0DWd1JcHP8m97SXzHz2vFDwhHBkoxwBBd25VTS%2BdFsXH%2FSBTpdC9fehKLIkyll5bMPSvyF1LYuus%3D&u2=W%2BiGS6x1tIrCl08G&width=2560"]',
  variety = 'UTC / Plum', organic = 0, moisture_pct = 92, packaging = 'Wooden crate (~25kg)'
WHERE public_ref = 'ACN-100001';

UPDATE harvests SET
  description = 'Large white yam tubers from Anambra. Stored in a ventilated barn, low bruising, excellent for pounding and boiling. Long shelf life.',
  images = '["https://sspark.genspark.ai/cfimages?u1=dB1yySC3kuOVGSCx%2BFv4pdA%2BmsCCyi5BAfAGXTFeM7gt5vpgPliulzbswFdRX62tmo4DQnOElEmsV%2BVqitEHMRzvn1VxWVz70w%2Fo3ars&u2=BqC%2Bsi%2BgYQqdyILW&width=2560"]',
  variety = 'White Yam (Puna)', organic = 1, packaging = 'Loose tubers'
WHERE public_ref = 'ACN-100002';

UPDATE harvests SET
  description = 'Dried yellow maize, 50kg bags, moisture ~13%. Clean, well-dried, suitable for feed and milling. Bulk quantities available.',
  images = '["https://sspark.genspark.ai/cfimages?u1=a%2F8pzmRrRFOPuEjPVlgQVHyPf%2FvOvLoB19d6G%2Bzd10yNCZRczMqbMFtREpErlWFES2GOA8WkXE8Kg6pzpZlFL%2FtlVGpSrZFtZ%2BNbJ9D1&u2=AXizNgr6%2Fq%2BCWFJh&width=2560"]',
  variety = 'Yellow Maize', moisture_pct = 13, packaging = '50kg bag'
WHERE public_ref = 'ACN-100003';

-- Enrich existing listings
UPDATE listings SET
  title = 'Grade A Plum Tomatoes — Nasarawa (fresh, sell fast)',
  description = 'Premium plum tomatoes, harvested 3 days ago. Firm and red. Highly perishable — buy now for best quality. Delivery available across North-Central & Lagos.',
  images = (SELECT images FROM harvests WHERE id = listings.harvest_id),
  boosted = 1, boost_expires = datetime('now','+7 days'), views = 128, delivery_available = 1, negotiable = 1
WHERE harvest_id = (SELECT id FROM harvests WHERE public_ref='ACN-100001');

UPDATE listings SET
  title = 'White Yam Tubers — Anambra (bulk, organic)',
  description = 'Organic white yam, ventilated storage, minimal bruising. Perfect for pounding. Bulk orders welcome. Nationwide logistics via AgriChain cold/dry transport.',
  images = (SELECT images FROM harvests WHERE id = listings.harvest_id),
  views = 64, delivery_available = 1, negotiable = 1
WHERE harvest_id = (SELECT id FROM harvests WHERE public_ref='ACN-100002');

-- Add a maize listing (from ACN-100003, currently 'stored') so marketplace has variety
INSERT OR IGNORE INTO listings (harvest_id, seller_id, price_per_unit, quantity_available, min_order, status, title, description, images, views, delivery_available, negotiable)
SELECT h.id, h.farmer_id, 4500000, 50, 5, 'active',
  'Dried Yellow Maize — 50kg bags (feed/milling grade)',
  'Well-dried yellow maize, ~13% moisture. Clean and weevil-treated. Ideal for poultry feed and milling. Volume discounts for 10+ bags.',
  h.images, 39, 1, 1
FROM harvests h WHERE h.public_ref='ACN-100003';
UPDATE harvests SET status='listed' WHERE public_ref='ACN-100003';

-- A pepper harvest + listing from Chinedu (id 2) for "similar items" richness
INSERT OR IGNORE INTO harvests (public_ref, farmer_id, crop_id, quantity, unit, quality_grade, harvest_date, state_id, lga, storage_type, spoilage_risk, status, description, images, variety, packaging)
VALUES ('ACN-100004', 2, 2, 80, 'bag', 'A', date('now','-2 days'), 4, 'Awka North', 'shaded', 45, 'listed',
  'Fresh red rodo/tatashe peppers, vibrant and hot. Harvested 2 days ago. Great for pepper soup and stew.',
  '["https://sspark.genspark.ai/cfimages?u1=XKI3%2FvJGElTE5%2F0MdgUyLeVKZ%2B2tj2Pkx1IOKAo%2BIP%2Fd6azd0fE39qbzEQFUKsvcceAeiTtfpApB9NZf76bPlMQ1liChg85SqjIbxoR4%2B5K3l4P3CNNAZF3p5spQmVzFm%2FE6MPkW%2FjvxDhd3i8Bv9SCXelNvmLv5Xc1BFn0iId5nLw6zfVq7%2B0rJ4JuzV51obplvOSv%2BUu04QCYfJRDwQLoNAKfm0ivOoFuGZG%2B5EUs9SfIY%2FkGq8mqK8RM0Liib758Evp08ZEUJ8trR9lqqjwbV2w7B%2FP4iF6HImmZQ7YqHqmb0GyvLVihvHN2oyufFqAX06IX8IC3zvlcZW2g5dwPrTRkhiMTLs0wn3jQ6jDtcMIWCfe5FOA7QzyE%2Fj1hDm2hwZCBmZGey3Y%2BJe5Jq10mRO57MObPxhFKT39qu3UI0Hxewhysi7L%2BUqwORXLThYXlWzrfA09011XfbKdpGRCMHakk7TRpIKtGWE%2B%2F383s3w0Oz3flmVs5YCoWWy6k8309xAB1QtKq0pPQaqyMYP95tKMl8e7ByFu4bANYZT1UsWKTkuQx%2FIBDiAI8YPfYqg3pfA56%2F7qeE8lguTT7gluBRDo6tUmbGSHnwioaKtwLearPL3%2BPutw6Y7pFkI6LGGpTav%2FYj00fY6qRnJuhYVsiW6ZJcYBzxbBxVXFv8txWY8edbHQk%3D&u2=87ccapS6JZW4uKeY&width=2560"]',
  'Rodo / Tatashe', 'Raffia bag');

INSERT OR IGNORE INTO listings (harvest_id, seller_id, price_per_unit, quantity_available, min_order, status, title, description, images, views, delivery_available, negotiable)
SELECT h.id, 2, 850000, 80, 2, 'active',
  'Fresh Red Pepper (Rodo/Tatashe) — Anambra',
  'Hot, fresh red peppers harvested this week. Rich colour, strong flavour. Sold per bag. Bulk buyers get priority dispatch.',
  h.images, 87, 1, 1
FROM harvests h WHERE h.public_ref='ACN-100004';

-- Trace events for new items
INSERT OR IGNORE INTO trace_events (harvest_id, event_type, actor_id, location, notes)
SELECT id, 'harvested', 2, 'Anambra', 'Red pepper harvest, Grade A' FROM harvests WHERE public_ref='ACN-100004';
INSERT OR IGNORE INTO trace_events (harvest_id, event_type, actor_id, location, notes)
SELECT id, 'listed', 2, 'Anambra', 'Listed on marketplace' FROM harvests WHERE public_ref='ACN-100004';

-- Sample reviews
INSERT OR IGNORE INTO reviews (listing_id, seller_id, buyer_id, rating, comment) VALUES
(1, 1, 3, 5, 'Very fresh tomatoes, arrived fast. Will buy again!'),
(1, 1, 5, 4, 'Good quality, a few soft ones but overall great value.'),
(2, 2, 3, 5, 'Excellent yams, exactly as described.');
