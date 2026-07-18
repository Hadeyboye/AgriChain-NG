# 🌾 AgriChain NG

AI-powered **post-harvest agritech supply-chain platform** for Nigeria. Built to cut the
**$2.3–3.7B / ₦3.5tn+ annual post-harvest losses** suffered by smallholder farmers.

Mobile-first, offline-first, and reachable on **any phone via USSD** — in English, Hausa,
Yoruba, Igbo and Pidgin.

## 🌍 Live URLs

- **Production app**: https://agrichain-ng.pages.dev
- **Health check**: https://agrichain-ng.pages.dev/api/health
- **Marketplace API**: https://agrichain-ng.pages.dev/api/market/listings

### 🔐 Admin access
- **URL**: open the app → bottom nav **Insights** → **Admin login** (or the **Admin login** link on the Join screen)
- **Email**: `admin@agrichain.ng`
- **Password**: `AgriChain@2026`
- The admin dashboard manages **users, harvests, listings/products, crops, market prices, revenue and platform settings** (commission %, boost fee, subscription prices, insurance/logistics margins).

## ✅ Currently completed features

| Module | What it does |
|---|---|
| **Harvest logging** | Farmers record crop, quantity, grade, storage & environment. Each harvest gets a QR-friendly public ref (`ACN-XXXXXX`). |
| **AI spoilage engine** | Transparent, agronomy-informed risk score (0–100) per harvest, with reasons + recommended actions. Factors in crop perishability, days since harvest, storage type, temperature, humidity & quality grade. |
| **Marketplace** | Listings ranked **urgency-first** (highest spoilage risk surfaces first, so nothing rots). Smart buyer↔seller matching by price + urgency. |
| **Orders & escrow payments** | Order placement + Paystack payment init/verify (real API when key set; safe demo mode otherwise). Fees computed to Nigerian model (1.5% + ₦100, capped ₦2,000). |
| **Logistics / cold-chain** | Transporter matching by route (Haversine distance across 37 states), capacity, cold-chain capability, deadhead distance & rating. |
| **Traceability** | Public farm-to-fork journey lookup by QR/ref — no login needed. |
| **Micro-insurance** | Risk-based premium quotes (2–8% of coverage) + policy purchase. |
| **USSD gateway** | Africa's Talking-compatible callback: log harvest, check spoilage, market prices, sell, change language. |
| **Admin analytics** | Platform totals, harvests by crop/state, avg risk, GMV, loss-prevention impact. |
| **PWA** | Installable, offline app shell + write-queue that syncs when back online. |
| **NDPR compliance** | Explicit consent required; BVN stored only as an irreversible SHA-256 hash. |

## 🔌 Functional entry URIs (API)

Base: `/api`

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Health check |
| POST | `/api/auth/register` | Register (needs `consent_ndpr`) |
| POST | `/api/auth/login` | Login by phone |
| POST | `/api/auth/verify-bvn` | Store hashed BVN |
| GET | `/api/harvests?farmer_id=&status=` | List harvests |
| POST | `/api/harvests` | Log harvest (returns spoilage) |
| GET | `/api/harvests/:id` | Harvest + live spoilage + trace |
| POST | `/api/harvests/predict` | What-if spoilage (no save) |
| GET | `/api/market/listings?crop_id=&state_id=` | Active listings (urgency-ranked) |
| POST | `/api/market/listings` | Create listing |
| POST | `/api/market/match` | Smart buyer matching |
| GET/POST | `/api/market/orders` | List / place orders |
| POST | `/api/logistics/match` | Match transporters |
| POST | `/api/logistics/shipments` | Create shipment |
| PATCH | `/api/logistics/shipments/:id` | Update shipment status |
| GET | `/api/trace/:ref` | Public traceability |
| POST | `/api/trace/:ref/events` | Add trace event |
| POST | `/api/fintech/pay/init` \| `/verify` | Paystack payment |
| POST | `/api/fintech/insurance/quote` \| `/buy` | Micro-insurance |
| GET | `/api/admin/analytics` \| `/impact` | Dashboards |
| GET | `/api/ref/crops` \| `/states` \| `/prices` | Reference data |
| POST | `/ussd` | Africa's Talking USSD callback |
| GET | `/api/openapi.json` | OpenAPI 3.0 spec |

## 🗃️ Data architecture

- **Storage**: Cloudflare **D1** (SQLite at the edge). Local dev uses `--local` SQLite.
- **Money**: stored in **kobo** (integer) to avoid floating-point errors.
- **Core tables**: `users`, `crops`, `states`, `harvests`, `listings`, `orders`,
  `transporters`, `shipments`, `trace_events`, `payments`, `insurance_policies`,
  `weather_snapshots`, `market_prices`, `ussd_sessions`.
- **Seed data**: 37 states (with geo-coords & zones), 18 Nigerian crops with
  perishability profiles + local-language names, demo users/harvests/listings.

## 🧠 About the "AI" (honest note)

The spoilage engine (`src/lib/spoilage.ts`) is a **transparent, rule-based v1** — not a
black-box trained model. It uses agronomy heuristics (shelf-life curves, the Q10
temperature rule, humidity deviation). It's explainable by design and built behind a clean
interface so a trained ML model can replace it once real harvest→outcome data is collected.

## 👤 User guide

1. Open the app → **Get started** → register (name, phone, role, state, NDPR consent).
2. **Harvest** tab → *Log harvest* → pick crop, quantity, storage → get instant risk score.
3. Open a harvest → *List on marketplace* to sell.
4. **Market** tab → buyers see urgency-ranked listings → *Order now* → pay via Paystack.
5. **Trace** tab → enter a ref (try `ACN-100001`) to see the full journey.
6. **Insights** tab → platform analytics & charts.
7. No smartphone? Home → *Try the USSD simulator*.

## 🚀 Deployment

- **Platform**: Cloudflare Pages + Workers + D1 (edge, NDPR-friendly, low cost).
- **Status**: ✅ **LIVE on Cloudflare Pages** — https://agrichain-ng.pages.dev
- **Platform**: Cloudflare Pages + Workers, D1 (production DB `agrichain-ng-production`).
- **Tech**: Hono + TypeScript + Vite + Tailwind (CDN) + Chart.js. Zero heavy deps.
- **Secrets set (Cloudflare, never in repo)**: `PAYSTACK_SECRET_KEY` (live test key), `JWT_SECRET`.
- **Paystack**: verified live — payment init returns a real `checkout.paystack.com` URL. Revenue routes to the platform Paystack account.

### Local dev
```bash
npm install
npm run build
npm run db:migrate:local && npm run db:seed
pm2 start ecosystem.config.cjs        # http://localhost:3000
```

### Production (Cloudflare)
```bash
npx wrangler d1 create agrichain-ng-production   # put database_id in wrangler.jsonc
npm run db:migrate:prod
npm run deploy                                    # wrangler pages deploy dist
# secrets:
npx wrangler pages secret put PAYSTACK_SECRET_KEY
npx wrangler pages secret put AT_API_KEY
npx wrangler pages secret put JWT_SECRET
```

## 💰 Revenue automation (owner income)

Legitimate, Nigeria-tuned income streams that accrue to the platform's Paystack account
and are tracked in the `revenue_ledger` (visible in the Admin → Revenue tab):

| Source | Default | How it earns |
|---|---|---|
| **Sales commission** | 5% | Deducted per completed/paid order. |
| **Listing boost** | ₦500 / 7 days | Sellers pay to feature a listing at the top. |
| **Subscriptions** | Pro ₦2,500 / Enterprise ₦15,000 per month | Premium seller tiers. |
| **Insurance margin** | 20% | Platform cut on micro-insurance premiums. |
| **Logistics fee** | 8% | Cut on delivery bookings. |

All rates are editable live from **Admin → Settings** (no redeploy needed).

## 🛣️ Not yet implemented / next steps

- Real OTP verification via Africa's Talking SMS (currently phone-only login).
- Live weather API ingestion into `weather_snapshots` (schema + hooks ready).
- Trained ML spoilage model (v1 heuristic is the transparent baseline — **not** a trained model).
- WhatsApp Business API handler (USSD flow is reusable for it).
- Paystack **webhook** to auto-confirm boost/subscription payments (currently verified on-demand).
- Image upload to R2 (listings currently accept image URLs).
- Automated payout split to farmers via Paystack Transfers after escrow release.

---
*Solving post-harvest loss, one harvest at a time. Last updated: 2026-07-18. Live: https://agrichain-ng.pages.dev*
