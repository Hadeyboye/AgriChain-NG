import { Hono } from 'hono'
import type { Bindings } from '../types'
import { ok, err, haversineKm } from '../lib/util'

const logistics = new Hono<{ Bindings: Bindings }>()

// Match a transporter to a shipment need (cold-chain aware + proximity + capacity)
logistics.post('/match', async (c) => {
  const { pickup_state_id, dropoff_state_id, weight_kg, need_cold_chain = false } = await c.req.json().catch(() => ({}))
  if (!pickup_state_id || !dropoff_state_id || !weight_kg) {
    return c.json(err('pickup_state_id, dropoff_state_id, weight_kg required'), 400)
  }
  const pickup = await c.env.DB.prepare('SELECT lat, lng, name FROM states WHERE id = ?').bind(pickup_state_id).first<any>()
  const dropoff = await c.env.DB.prepare('SELECT lat, lng, name FROM states WHERE id = ?').bind(dropoff_state_id).first<any>()
  if (!pickup || !dropoff) return c.json(err('invalid state ids', 400), 400)
  const distance = haversineKm(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng)

  let sql = `SELECT t.*, u.full_name, u.phone, s.name AS base_state, s.lat AS b_lat, s.lng AS b_lng
             FROM transporters t JOIN users u ON u.id = t.user_id
             LEFT JOIN states s ON s.id = t.base_state_id
             WHERE t.available = 1 AND t.capacity_kg >= ?`
  const binds: unknown[] = [weight_kg]
  if (need_cold_chain) sql += ' AND t.has_cold_chain = 1'
  const { results } = await c.env.DB.prepare(sql).bind(...binds).all<any>()

  const scored = (results ?? []).map((t) => {
    const toPickup = (t.b_lat != null) ? haversineKm(t.b_lat, t.b_lng, pickup.lat, pickup.lng) : 500
    const estCost = Math.round((t.rate_per_km || 0) * (distance + toPickup))
    // score: closer to pickup + higher rating + cheaper
    const score = (t.rating || 3) * 20 - toPickup * 0.05 - estCost / 100000
    return {
      transporter_id: t.id, name: t.full_name, phone: t.phone, vehicle_type: t.vehicle_type,
      capacity_kg: t.capacity_kg, has_cold_chain: !!t.has_cold_chain, base_state: t.base_state,
      distance_km: distance, deadhead_km: toPickup, est_cost_kobo: estCost, rating: t.rating,
      match_score: Math.round(score * 100) / 100,
    }
  }).sort((a, b) => b.match_score - a.match_score)

  return c.json(ok({ route: { from: pickup.name, to: dropoff.name, distance_km: distance }, transporters: scored }))
})

// Create a shipment for an order
logistics.post('/shipments', async (c) => {
  const { order_id, transporter_id, pickup_state_id, dropoff_state_id, cold_chain = false } = await c.req.json().catch(() => ({}))
  if (!order_id || !pickup_state_id || !dropoff_state_id) return c.json(err('order_id, pickup_state_id, dropoff_state_id required'), 400)
  const pickup = await c.env.DB.prepare('SELECT lat,lng FROM states WHERE id=?').bind(pickup_state_id).first<any>()
  const dropoff = await c.env.DB.prepare('SELECT lat,lng FROM states WHERE id=?').bind(dropoff_state_id).first<any>()
  const distance = pickup && dropoff ? haversineKm(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng) : null
  let cost = null
  if (transporter_id && distance) {
    const t = await c.env.DB.prepare('SELECT rate_per_km FROM transporters WHERE id=?').bind(transporter_id).first<any>()
    if (t) cost = Math.round(t.rate_per_km * distance)
  }
  const res = await c.env.DB.prepare(
    `INSERT INTO shipments (order_id, transporter_id, pickup_state_id, dropoff_state_id, distance_km, cost, cold_chain, status)
     VALUES (?,?,?,?,?,?,?, ?)`,
  ).bind(order_id, transporter_id ?? null, pickup_state_id, dropoff_state_id, distance, cost, cold_chain ? 1 : 0, transporter_id ? 'assigned' : 'requested').run()
  await c.env.DB.prepare(`UPDATE orders SET fulfillment_status = ? WHERE id = ?`).bind(transporter_id ? 'assigned' : 'pending', order_id).run()
  return c.json(ok({ id: res.meta.last_row_id, distance_km: distance, cost }))
})

// Update shipment status (driver app / dispatcher) + write trace event
logistics.patch('/shipments/:id', async (c) => {
  const id = c.req.param('id')
  const { status } = await c.req.json().catch(() => ({}))
  const allowed = ['assigned', 'picked_up', 'in_transit', 'delivered']
  if (!allowed.includes(status)) return c.json(err('invalid status'), 400)
  await c.env.DB.prepare('UPDATE shipments SET status = ? WHERE id = ?').bind(status, id).run()
  // link back to harvest trace
  const sh = await c.env.DB.prepare(
    `SELECT h.id AS harvest_id FROM shipments sh JOIN orders o ON o.id=sh.order_id
     JOIN listings l ON l.id=o.listing_id JOIN harvests h ON h.id=l.harvest_id WHERE sh.id = ?`,
  ).bind(id).first<any>()
  if (sh) {
    const evMap: Record<string, string> = { picked_up: 'picked_up', in_transit: 'in_transit', delivered: 'delivered' }
    if (evMap[status]) {
      await c.env.DB.prepare(`INSERT INTO trace_events (harvest_id, event_type, notes) VALUES (?, ?, ?)`)
        .bind(sh.harvest_id, evMap[status], `Shipment #${id} ${status}`).run()
    }
    if (status === 'delivered') {
      await c.env.DB.prepare(`UPDATE harvests SET status='delivered' WHERE id=?`).bind(sh.harvest_id).run()
    }
  }
  return c.json(ok({ id, status }))
})

export default logistics
