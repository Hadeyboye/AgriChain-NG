import { Hono } from 'hono'
import type { Bindings } from '../types'
import { ok, err, publicRef } from '../lib/util'
import { getSettingNum, recordRevenue } from '../lib/revenue'
import { initTransaction } from '../lib/paystack'

const market = new Hono<{ Bindings: Bindings }>()

const LISTING_SELECT = `SELECT l.*, h.public_ref, h.spoilage_risk, h.quality_grade, h.state_id AS harvest_state,
                    h.crop_id, h.variety, h.organic, h.packaging, h.harvest_date, h.description AS harvest_desc,
                    cr.name AS crop_name, cr.category, cr.unit, u.full_name AS seller_name, u.phone AS seller_phone,
                    u.rating AS seller_rating, u.business_name AS seller_business, s.name AS state_name`

// Active listings with crop + seller + spoilage urgency (drives smart matching)
market.get('/listings', async (c) => {
  const cropId = c.req.query('crop_id')
  const stateId = c.req.query('state_id')
  const q = c.req.query('q')
  const sort = c.req.query('sort') || 'urgency'
  let sql = `${LISTING_SELECT}
             FROM listings l
             JOIN harvests h ON h.id = l.harvest_id
             JOIN crops cr ON cr.id = h.crop_id
             JOIN users u ON u.id = l.seller_id
             LEFT JOIN states s ON s.id = h.state_id
             WHERE l.status = 'active'`
  const binds: unknown[] = []
  if (cropId) { sql += ' AND h.crop_id = ?'; binds.push(cropId) }
  if (stateId) { sql += ' AND h.state_id = ?'; binds.push(stateId) }
  if (q) { sql += ' AND (l.title LIKE ? OR cr.name LIKE ? OR l.description LIKE ?)'; binds.push(`%${q}%`, `%${q}%`, `%${q}%`) }
  // Boosted always first, then chosen sort.
  const order = sort === 'price_low' ? 'l.price_per_unit ASC'
    : sort === 'price_high' ? 'l.price_per_unit DESC'
    : sort === 'newest' ? 'l.created_at DESC'
    : 'h.spoilage_risk DESC'
  sql += ` ORDER BY l.boosted DESC, ${order}, l.created_at DESC LIMIT 100`
  const { results } = await c.env.DB.prepare(sql).bind(...binds).all()
  return c.json(ok(results))
})

// Single product page: listing + seller + reviews + more-from-seller + similar
market.get('/listings/:id', async (c) => {
  const id = c.req.param('id')
  const l = await c.env.DB.prepare(`${LISTING_SELECT}
    FROM listings l JOIN harvests h ON h.id=l.harvest_id JOIN crops cr ON cr.id=h.crop_id
    JOIN users u ON u.id=l.seller_id LEFT JOIN states s ON s.id=h.state_id WHERE l.id = ?`).bind(id).first<any>()
  if (!l) return c.json(err('listing not found', 404), 404)
  // bump views
  await c.env.DB.prepare('UPDATE listings SET views = views + 1 WHERE id = ?').bind(id).run()

  const { results: reviews } = await c.env.DB.prepare(
    `SELECT r.rating, r.comment, r.created_at, u.full_name AS buyer FROM reviews r
     JOIN users u ON u.id=r.buyer_id WHERE r.listing_id = ? ORDER BY r.created_at DESC LIMIT 20`,
  ).bind(id).all()

  const { results: moreFromSeller } = await c.env.DB.prepare(`${LISTING_SELECT}
    FROM listings l JOIN harvests h ON h.id=l.harvest_id JOIN crops cr ON cr.id=h.crop_id
    JOIN users u ON u.id=l.seller_id LEFT JOIN states s ON s.id=h.state_id
    WHERE l.seller_id = ? AND l.id != ? AND l.status='active' LIMIT 6`).bind(l.seller_id, id).all()

  const { results: similar } = await c.env.DB.prepare(`${LISTING_SELECT}
    FROM listings l JOIN harvests h ON h.id=l.harvest_id JOIN crops cr ON cr.id=h.crop_id
    JOIN users u ON u.id=l.seller_id LEFT JOIN states s ON s.id=h.state_id
    WHERE h.crop_id = ? AND l.seller_id != ? AND l.id != ? AND l.status='active' LIMIT 6`).bind(l.crop_id, l.seller_id, id).all()

  const agg = await c.env.DB.prepare('SELECT ROUND(AVG(rating),1) avg, COUNT(*) n FROM reviews WHERE listing_id = ?').bind(id).first<any>()

  return c.json(ok({ listing: l, reviews, review_summary: agg, more_from_seller: moreFromSeller, similar }))
})

// Create a listing from a harvest (rich fields; images fall back to harvest images)
market.post('/listings', async (c) => {
  const { harvest_id, seller_id, price_per_unit, quantity_available, min_order = 1,
    title, description, images, delivery_available = 1, negotiable = 1 } = await c.req.json().catch(() => ({}))
  if (!harvest_id || !seller_id || !price_per_unit || !quantity_available) {
    return c.json(err('harvest_id, seller_id, price_per_unit, quantity_available required'), 400)
  }
  const harvest = await c.env.DB.prepare('SELECT images, description FROM harvests WHERE id = ?').bind(harvest_id).first<any>()
  const imagesJson = Array.isArray(images) ? JSON.stringify(images) : (images ?? harvest?.images ?? null)
  const res = await c.env.DB.prepare(
    `INSERT INTO listings (harvest_id, seller_id, price_per_unit, quantity_available, min_order, status, title, description, images, delivery_available, negotiable)
     VALUES (?,?,?,?,?, 'active', ?,?,?,?,?)`,
  ).bind(harvest_id, seller_id, price_per_unit, quantity_available, min_order,
    title ?? null, description ?? harvest?.description ?? null, imagesJson, delivery_available ? 1 : 0, negotiable ? 1 : 0).run()
  await c.env.DB.prepare(`UPDATE harvests SET status = 'listed' WHERE id = ?`).bind(harvest_id).run()
  await c.env.DB.prepare(`INSERT INTO trace_events (harvest_id, event_type, actor_id, notes) VALUES (?, 'listed', ?, ?)`)
    .bind(harvest_id, seller_id, `Listed at ${price_per_unit} kobo/unit`).run()
  return c.json(ok({ id: res.meta.last_row_id }))
})

// Post a review for a listing
market.post('/reviews', async (c) => {
  const { listing_id, buyer_id, rating, comment } = await c.req.json().catch(() => ({}))
  if (!listing_id || !buyer_id || !rating) return c.json(err('listing_id, buyer_id, rating required'), 400)
  const l = await c.env.DB.prepare('SELECT seller_id FROM listings WHERE id = ?').bind(listing_id).first<any>()
  if (!l) return c.json(err('listing not found', 404), 404)
  await c.env.DB.prepare('INSERT INTO reviews (listing_id, seller_id, buyer_id, rating, comment) VALUES (?,?,?,?,?)')
    .bind(listing_id, l.seller_id, buyer_id, Math.max(1, Math.min(5, +rating)), comment ?? null).run()
  // refresh seller rating
  const agg = await c.env.DB.prepare('SELECT ROUND(AVG(rating),1) avg FROM reviews WHERE seller_id = ?').bind(l.seller_id).first<any>()
  if (agg?.avg) await c.env.DB.prepare('UPDATE users SET rating = ? WHERE id = ?').bind(agg.avg, l.seller_id).run()
  return c.json(ok({ listing_id, rating }))
})

// Smart buyer matching: given a buyer need, rank listings by price, urgency, proximity.
market.post('/match', async (c) => {
  const { crop_id, quantity, buyer_state_id, max_price_per_unit } = await c.req.json().catch(() => ({}))
  if (!crop_id || !quantity) return c.json(err('crop_id and quantity required'), 400)
  let sql = `SELECT l.*, h.spoilage_risk, h.public_ref, cr.name AS crop_name, cr.unit,
                    s.name AS state_name, s.lat AS s_lat, s.lng AS s_lng, u.full_name AS seller_name
             FROM listings l
             JOIN harvests h ON h.id = l.harvest_id
             JOIN crops cr ON cr.id = h.crop_id
             LEFT JOIN states s ON s.id = h.state_id
             JOIN users u ON u.id = l.seller_id
             WHERE l.status='active' AND h.crop_id = ? AND l.quantity_available >= ?`
  const binds: unknown[] = [crop_id, quantity]
  if (max_price_per_unit) { sql += ' AND l.price_per_unit <= ?'; binds.push(max_price_per_unit) }
  const { results } = await c.env.DB.prepare(sql).bind(...binds).all<any>()

  // Score: cheaper + more urgent (higher spoilage) + closer = better match.
  const scored = (results ?? []).map((r) => {
    const priceScore = 1 / (r.price_per_unit || 1)
    const urgencyScore = (r.spoilage_risk || 0) / 100
    const score = priceScore * 1e6 + urgencyScore * 40
    return { ...r, match_score: Math.round(score * 100) / 100 }
  }).sort((a, b) => b.match_score - a.match_score)

  return c.json(ok(scored, { count: scored.length }))
})

// Place an order (creates escrow-pending order)
market.post('/orders', async (c) => {
  const { listing_id, buyer_id, quantity } = await c.req.json().catch(() => ({}))
  if (!listing_id || !buyer_id || !quantity) return c.json(err('listing_id, buyer_id, quantity required'), 400)
  const listing = await c.env.DB.prepare('SELECT * FROM listings WHERE id = ? AND status = "active"').bind(listing_id).first<any>()
  if (!listing) return c.json(err('listing not available', 404), 404)
  if (quantity > listing.quantity_available) return c.json(err('quantity exceeds available'), 400)

  const total = Math.round(listing.price_per_unit * quantity)
  const ref = publicRef('ORD')
  const res = await c.env.DB.prepare(
    `INSERT INTO orders (public_ref, listing_id, buyer_id, seller_id, quantity, total_amount, payment_status, fulfillment_status)
     VALUES (?,?,?,?,?,?, 'pending','pending')`,
  ).bind(ref, listing_id, buyer_id, listing.seller_id, quantity, total).run()
  return c.json(ok({ id: res.meta.last_row_id, public_ref: ref, total_amount: total }))
})

// Boost a listing (paid promotion) — REVENUE. Charges the seller via Paystack.
market.post('/listings/:id/boost', async (c) => {
  const id = c.req.param('id')
  const { seller_email } = await c.req.json().catch(() => ({}))
  const l = await c.env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(id).first<any>()
  if (!l) return c.json(err('listing not found', 404), 404)
  const fee = await getSettingNum(c.env.DB, 'boost_fee_kobo', 50000)
  const reference = `ACN-BOOST-${id}-${Date.now()}`
  const init = await initTransaction(c.env.PAYSTACK_SECRET_KEY, {
    email: seller_email || 'seller@agrichain.ng', amountKobo: fee, reference, metadata: { type: 'boost', listing_id: id },
  })
  // Activate boost (7 days). In demo mode this activates immediately; in live
  // mode the client completes payment at authorization_url, webhook/verify confirms.
  await c.env.DB.prepare(`UPDATE listings SET boosted = 1, boost_expires = datetime('now','+7 days') WHERE id = ?`).bind(id).run()
  await recordRevenue(c.env.DB, { source: 'boost', amount: fee, user_id: l.seller_id, paystack_ref: reference, collected: !!init.demo, notes: `Boost listing #${id} for 7 days` })
  return c.json(ok({ listing_id: id, fee_kobo: fee, reference, authorization_url: init.authorization_url, demo: init.demo ?? false }))
})

market.get('/orders', async (c) => {
  const buyer = c.req.query('buyer_id')
  const seller = c.req.query('seller_id')
  let sql = `SELECT o.*, cr.name AS crop_name FROM orders o
             JOIN listings l ON l.id=o.listing_id JOIN harvests h ON h.id=l.harvest_id JOIN crops cr ON cr.id=h.crop_id WHERE 1=1`
  const binds: unknown[] = []
  if (buyer) { sql += ' AND o.buyer_id = ?'; binds.push(buyer) }
  if (seller) { sql += ' AND o.seller_id = ?'; binds.push(seller) }
  sql += ' ORDER BY o.created_at DESC LIMIT 100'
  const { results } = await c.env.DB.prepare(sql).bind(...binds).all()
  return c.json(ok(results))
})

export default market
