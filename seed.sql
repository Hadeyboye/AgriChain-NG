-- AgriChain NG — Seed data (Nigerian states + crops + demo users)

-- ---------- States (36 + FCT) with geopolitical zones ----------
INSERT OR IGNORE INTO states (name, zone, capital, lat, lng) VALUES
('Abia','South East','Umuahia',5.5320,7.4860),
('Adamawa','North East','Yola',9.3265,12.3984),
('Akwa Ibom','South South','Uyo',5.0072,7.8536),
('Anambra','South East','Awka',6.2104,7.0700),
('Bauchi','North East','Bauchi',10.3103,9.8439),
('Bayelsa','South South','Yenagoa',4.9267,6.2676),
('Benue','North Central','Makurdi',7.7322,8.5391),
('Borno','North East','Maiduguri',11.8333,13.1500),
('Cross River','South South','Calabar',4.9757,8.3417),
('Delta','South South','Asaba',6.2000,6.7333),
('Ebonyi','South East','Abakaliki',6.3249,8.1137),
('Edo','South South','Benin City',6.3350,5.6037),
('Ekiti','South West','Ado Ekiti',7.6210,5.2210),
('Enugu','South East','Enugu',6.4584,7.5464),
('Gombe','North East','Gombe',10.2897,11.1673),
('Imo','South East','Owerri',5.4836,7.0332),
('Jigawa','North West','Dutse',11.7566,9.3389),
('Kaduna','North West','Kaduna',10.5222,7.4383),
('Kano','North West','Kano',12.0022,8.5920),
('Katsina','North West','Katsina',12.9908,7.6018),
('Kebbi','North West','Birnin Kebbi',12.4539,4.1975),
('Kogi','North Central','Lokoja',7.8023,6.7333),
('Kwara','North Central','Ilorin',8.5000,4.5500),
('Lagos','South West','Ikeja',6.6018,3.3515),
('Nasarawa','North Central','Lafia',8.4939,8.5155),
('Niger','North Central','Minna',9.6139,6.5569),
('Ogun','South West','Abeokuta',7.1608,3.3483),
('Ondo','South West','Akure',7.2508,5.2103),
('Osun','South West','Osogbo',7.7719,4.5566),
('Oyo','South West','Ibadan',7.3775,3.9470),
('Plateau','North Central','Jos',9.8965,8.8583),
('Rivers','South South','Port Harcourt',4.8156,7.0498),
('Sokoto','North West','Sokoto',13.0059,5.2476),
('Taraba','North East','Jalingo',8.8833,11.3667),
('Yobe','North East','Damaturu',11.7466,11.9608),
('Zamfara','North West','Gusau',12.1704,6.6641),
('FCT','North Central','Abuja',9.0765,7.3986);

-- ---------- Crops with perishability profiles ----------
-- perishability 1=stable .. 5=highly perishable
INSERT OR IGNORE INTO crops
(name,name_ha,name_yo,name_ig,category,perishability,ambient_shelf_days,cold_shelf_days,ideal_temp_min,ideal_temp_max,ideal_humidity_min,ideal_humidity_max,unit) VALUES
('Tomato','Tumatir','Tomati','Tomato','vegetable',5,7,21,10,13,85,95,'crate'),
('Pepper','Barkono','Ata','Ose','vegetable',4,10,28,7,10,90,95,'bag'),
('Onion','Albasa','Alubosa','Yabasi','vegetable',2,90,180,0,4,65,70,'bag'),
('Maize','Masara','Agbado','Oka','grain',1,365,540,10,15,60,70,'bag'),
('Rice','Shinkafa','Iresi','Osikapa','grain',1,365,720,10,15,60,70,'bag'),
('Yam','Doya','Isu','Ji','tuber',3,120,180,15,16,70,80,'tuber'),
('Cassava','Rogo','Ege','Akpu','tuber',5,3,14,0,5,85,90,'kg'),
('Plantain','Ayaba','Ogede agbagba','Ojoko','fruit',4,10,28,13,14,85,95,'bunch'),
('Cocoa','Koko','Koko','Koko','cash',2,180,365,15,18,55,65,'bag'),
('Groundnut','Gyada','Epa','Ahuekere','legume',1,180,365,5,10,60,70,'bag'),
('Cowpea/Beans','Wake','Ewa','Agwa','legume',2,180,365,10,15,60,70,'bag'),
('Sorghum','Dawa','Oka baba','Okili','grain',1,365,540,10,15,60,70,'bag'),
('Millet','Gero','Jero','Ero','grain',1,365,540,10,15,60,70,'bag'),
('Watermelon','Kankana','Bara','Anyu','fruit',4,14,28,10,15,85,90,'kg'),
('Okra','Kubewa','Ila','Okwuru','vegetable',5,5,14,7,10,90,95,'bag'),
('Ginger','Chitta','Jinja','Jinja','cash',2,90,180,12,14,65,70,'bag'),
('Sweet Potato','Dankali','Anamo','Ji bekee','tuber',3,90,150,13,16,85,90,'bag'),
('Mango','Mangwaro','Mangoro','Mango','fruit',4,10,28,10,13,85,90,'crate');

-- ---------- Demo users (phones are placeholders / test) ----------
INSERT OR IGNORE INTO users (phone, full_name, role, language, state_id, lga, verified, consent_ndpr) VALUES
('+2348030000001','Amina Yusuf','farmer','ha',19,'Nassarawa',1,1),
('+2348030000002','Chinedu Okafor','farmer','ig',4,'Awka North',1,1),
('+2348030000003','Bola Adeyemi','buyer','yo',24,'Ikeja',1,1),
('+2348030000004','Ibrahim Musa','transporter','ha',18,'Kaduna North',1,1),
('+2348030000005','Grace Effiong','aggregator','en',3,'Uyo',1,1),
('+2348030000009','AgriChain Admin','admin','en',37,'AMAC',1,1);

INSERT OR IGNORE INTO transporters (user_id, vehicle_type, capacity_kg, has_cold_chain, base_state_id, rate_per_km, available, rating) VALUES
(4,'refrigerated',5000,1,18,15000,1,4.8);

-- ---------- Demo harvests ----------
INSERT OR IGNORE INTO harvests (public_ref, farmer_id, crop_id, quantity, unit, quality_grade, harvest_date, state_id, lga, storage_type, spoilage_risk, status) VALUES
('ACN-100001',1,1,200,'crate','A',date('now','-3 days'),19,'Nassarawa','ambient',62,'listed'),
('ACN-100002',2,6,150,'tuber','B',date('now','-10 days'),4,'Awka North','ventilated',18,'listed'),
('ACN-100003',1,4,50,'bag','A',date('now','-30 days'),19,'Nassarawa','ambient',5,'stored');

INSERT OR IGNORE INTO listings (harvest_id, seller_id, price_per_unit, quantity_available, min_order, status) VALUES
(1,1,350000,200,5,'active'),   -- tomato ₦3,500/crate
(2,2,180000,150,10,'active');  -- yam ₦1,800/tuber

INSERT OR IGNORE INTO trace_events (harvest_id, event_type, actor_id, location, notes) VALUES
(1,'harvested',1,'Nasarawa','Grade A tomato harvest'),
(1,'stored',1,'Nasarawa','Ambient storage'),
(1,'listed',1,'Nasarawa','Listed on marketplace'),
(2,'harvested',2,'Anambra','Yam harvest'),
(2,'stored',2,'Anambra','Ventilated barn');

INSERT OR IGNORE INTO market_prices (crop_id, state_id, price_per_unit, unit, source) VALUES
(1,24,420000,'crate','platform'),
(1,19,300000,'crate','platform'),
(6,24,220000,'tuber','platform'),
(4,18,4500000,'bag','platform');
