import { Hono } from 'hono'
import type { Bindings } from '../types'
import { ok } from '../lib/util'

const admin = new Hono<{ Bindings: Bindings }>()

// Platform analytics dashboard data
admin.get('/analytics', async (c) => {
  const db = c.env.DB
  const [users, farmers, harvests, listings, orders, atRisk, delivered, lost] = await Promise.all([
    db.prepare('SELECT COUNT(*) n FROM users').first<any>(),
    db.prepare("SELECT COUNT(*) n FROM users WHERE role='farmer'").first<any>(),
    db.prepare('SELECT COUNT(*) n, COALESCE(SUM(quantity),0) q FROM harvests').first<any>(),
    db.prepare("SELECT COUNT(*) n FROM listings WHERE status='active'").first<any>(),
    db.prepare('SELECT COUNT(*) n, COALESCE(SUM(total_amount),0) v FROM orders').first<any>(),
    db.prepare('SELECT COUNT(*) n FROM harvests WHERE spoilage_risk >= 55').first<any>(),
    db.prepare("SELECT COUNT(*) n FROM harvests WHERE status='delivered'").first<any>(),
    db.prepare("SELECT COUNT(*) n FROM harvests WHERE status='lost'").first<any>(),
  ])

  // Harvests by crop
  const { results: byCrop } = await db.prepare(
    `SELECT cr.name, COUNT(*) count, COALESCE(SUM(h.quantity),0) qty, ROUND(AVG(h.spoilage_risk)) avg_risk
     FROM harvests h JOIN crops cr ON cr.id=h.crop_id GROUP BY cr.id ORDER BY count DESC`,
  ).all()

  // Harvests by state
  const { results: byState } = await db.prepare(
    `SELECT s.name, s.zone, COUNT(*) count FROM harvests h JOIN states s ON s.id=h.state_id GROUP BY s.id ORDER BY count DESC LIMIT 10`,
  ).all()

  return c.json(ok({
    totals: {
      users: users.n, farmers: farmers.n, harvests: harvests.n, total_quantity: harvests.q,
      active_listings: listings.n, orders: orders.n, gmv_kobo: orders.v,
      at_risk_harvests: atRisk.n, delivered: delivered.n, lost: lost.n,
    },
    by_crop: byCrop,
    by_state: byState,
  }))
})

// Loss-prevention impact estimate (headline metric for investors/regulators)
admin.get('/impact', async (c) => {
  const db = c.env.DB
  const delivered = await db.prepare("SELECT COALESCE(SUM(o.total_amount),0) v FROM orders o WHERE o.fulfillment_status='delivered'").first<any>()
  const atRisk = await db.prepare('SELECT COUNT(*) n FROM harvests WHERE spoilage_risk>=55').first<any>()
  const matched = await db.prepare("SELECT COUNT(*) n FROM harvests WHERE status IN ('sold','in_transit','delivered')").first<any>()
  return c.json(ok({
    value_moved_kobo: delivered.v,
    high_risk_flagged: atRisk.n,
    harvests_matched_to_market: matched.n,
    note: 'Loss-prevention value = produce matched to buyers before est. spoil date. Real impact requires longitudinal outcome tracking.',
  }))
})

export default admin
