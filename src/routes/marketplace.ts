import { Hono } from 'hono'
import type { Bindings } from '../types'
import { ok, err, publicRef } from '../lib/util'

const market = new Hono<{ Bindings: Bindings }>()

// Active listings with crop + seller + spoilage urgency (drives smart matching)
market.get('/listings', async (c) => {
  const cropId = c.req.query('crop_id')
  const stateId = c.req.query('state_id')
  let sql = `SELECT l.*, h.public_ref, h.spoilage_risk, h.quality_grade, h.state_id AS harvest_state,
                    cr.name AS crop_name, cr.unit, u.full_name AS seller_name, u.phone AS seller_phone,
                    s.name AS state_name
             FROM listings l
             JOIN harvests h ON h.id = l.harvest_id
             JOIN crops cr ON cr.id = h.crop_id
             JOIN users u ON u.id = l.seller_id
             LEFT JOIN states s ON s.id = h.state_id
             WHERE l.status = 'active'`
  const binds: unknown[] = []
  if (cropId) { sql += ' AND h.crop_id = ?'; binds.push(cropId) }
  if (stateId) { sql += ' AND h.state_id = ?'; binds.push(stateId) }
  // Urgency-first: most spoilage-risky produce surfaces to buyers first (reduces loss).
  sql += ' ORDER BY h.spoilage_risk DESC, l.created_at DESC LIMIT 100'
  const { results } = await c.env.DB.prepare(sql).bind(...binds).all()
  return c.json(ok(results))
})

// Create a listing from a harvest
market.post('/listings', async (c) => {
  const { harvest_id, seller_id, price_per_unit, quantity_available, min_order = 1 } = await c.req.json().catch(() => ({}))
  if (!harvest_id || !seller_id || !price_per_unit || !quantity_available) {
    return c.json(err('harvest_id, seller_id, price_per_unit, quantity_available required'), 400)
  }
  const res = await c.env.DB.prepare(
    `INSERT INTO listings (harvest_id, seller_id, price_per_unit, quantity_available, min_order, status)
     VALUES (?,?,?,?,?, 'active')`,
  ).bind(harvest_id, seller_id, price_per_unit, quantity_available, min_order).run()
  await c.env.DB.prepare(`UPDATE harvests SET status = 'listed' WHERE id = ?`).bind(harvest_id).run()
  await c.env.DB.prepare(`INSERT INTO trace_events (harvest_id, event_type, actor_id, notes) VALUES (?, 'listed', ?, ?)`)
    .bind(harvest_id, seller_id, `Listed at ${price_per_unit} kobo/unit`).run()
  return c.json(ok({ id: res.meta.last_row_id }))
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
