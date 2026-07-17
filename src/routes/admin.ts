import { Hono } from 'hono'
import type { Bindings } from '../types'
import { ok, err, verifyToken } from '../lib/util'
import { allSettings } from '../lib/revenue'

const admin = new Hono<{ Bindings: Bindings }>()

// --- Admin auth guard: require a valid admin JWT on all mutating routes ---
admin.use('*', async (c, next) => {
  // Only the public dashboard reads stay open (analytics, impact). Everything
  // else — all mutations AND management list reads (users, revenue, settings,
  // harvests, listings) — requires a valid admin JWT.
  const method = c.req.method
  const path = new URL(c.req.url).pathname
  const PUBLIC_READS = ['/api/admin/analytics', '/api/admin/impact']
  const isPublicRead = method === 'GET' && PUBLIC_READS.some((p) => path.endsWith(p) || path.endsWith(p.replace('/api/admin', '')))
  if (isPublicRead) return next()
  const auth = c.req.header('Authorization') || ''
  const token = auth.replace('Bearer ', '')
  const payload = token ? await verifyToken(token, c.env.JWT_SECRET ?? 'dev-secret') : null
  if (!payload || payload.role !== 'admin') return c.json(err('admin authorization required', 401), 401)
  return next()
})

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

// ============ REVENUE (owner income) ============
admin.get('/revenue', async (c) => {
  const db = c.env.DB
  const { results: bySource } = await db.prepare(
    `SELECT source, COUNT(*) n, COALESCE(SUM(amount),0) total,
            COALESCE(SUM(CASE WHEN status='collected' THEN amount ELSE 0 END),0) collected
     FROM revenue_ledger GROUP BY source ORDER BY total DESC`,
  ).all()
  const totals = await db.prepare(
    `SELECT COALESCE(SUM(amount),0) total, COALESCE(SUM(CASE WHEN status='collected' THEN amount ELSE 0 END),0) collected FROM revenue_ledger`,
  ).first<any>()
  const { results: recent } = await db.prepare(
    `SELECT source, amount, status, notes, created_at FROM revenue_ledger ORDER BY created_at DESC LIMIT 25`,
  ).all()
  return c.json(ok({ total_kobo: totals.total, collected_kobo: totals.collected, by_source: bySource, recent }))
})

// ============ PLATFORM SETTINGS (revenue knobs) ============
admin.get('/settings', async (c) => c.json(ok(await allSettings(c.env.DB))))

admin.patch('/settings', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  const entries = Object.entries(body || {})
  if (!entries.length) return c.json(err('no settings provided'), 400)
  for (const [key, value] of entries) {
    await c.env.DB.prepare(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')`,
    ).bind(key, String(value)).run()
  }
  return c.json(ok(await allSettings(c.env.DB)))
})

// ============ MANAGE: USERS ============
admin.get('/users', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.phone, u.full_name, u.role, u.language, u.verified, u.subscription_tier, u.rating, u.total_sales, s.name AS state
     FROM users u LEFT JOIN states s ON s.id=u.state_id ORDER BY u.created_at DESC LIMIT 500`,
  ).all()
  return c.json(ok(results))
})
admin.patch('/users/:id', async (c) => {
  const id = c.req.param('id')
  const { full_name, role, verified, subscription_tier } = await c.req.json().catch(() => ({}))
  await c.env.DB.prepare(
    `UPDATE users SET full_name=COALESCE(?,full_name), role=COALESCE(?,role),
       verified=COALESCE(?,verified), subscription_tier=COALESCE(?,subscription_tier) WHERE id=?`,
  ).bind(full_name ?? null, role ?? null, verified ?? null, subscription_tier ?? null, id).run()
  return c.json(ok({ id }))
})
admin.delete('/users/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM users WHERE id=? AND role!="admin"').bind(c.req.param('id')).run()
  return c.json(ok({ deleted: c.req.param('id') }))
})

// ============ MANAGE: HARVESTS (edit quantity/quality/spoilage/status) ============
admin.get('/harvests', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT h.*, cr.name AS crop_name, u.full_name AS farmer FROM harvests h
     JOIN crops cr ON cr.id=h.crop_id JOIN users u ON u.id=h.farmer_id ORDER BY h.created_at DESC LIMIT 500`,
  ).all()
  return c.json(ok(results))
})
admin.patch('/harvests/:id', async (c) => {
  const id = c.req.param('id')
  const b = await c.req.json().catch(() => ({}))
  await c.env.DB.prepare(
    `UPDATE harvests SET quantity=COALESCE(?,quantity), quality_grade=COALESCE(?,quality_grade),
       spoilage_risk=COALESCE(?,spoilage_risk), status=COALESCE(?,status), description=COALESCE(?,description),
       variety=COALESCE(?,variety), packaging=COALESCE(?,packaging) WHERE id=?`,
  ).bind(b.quantity ?? null, b.quality_grade ?? null, b.spoilage_risk ?? null, b.status ?? null,
    b.description ?? null, b.variety ?? null, b.packaging ?? null, id).run()
  return c.json(ok({ id }))
})
admin.delete('/harvests/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM harvests WHERE id=?').bind(c.req.param('id')).run()
  return c.json(ok({ deleted: c.req.param('id') }))
})

// ============ MANAGE: LISTINGS / PRODUCTS ============
admin.get('/listings', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT l.*, cr.name AS crop_name, u.full_name AS seller FROM listings l
     JOIN harvests h ON h.id=l.harvest_id JOIN crops cr ON cr.id=h.crop_id JOIN users u ON u.id=l.seller_id
     ORDER BY l.created_at DESC LIMIT 500`,
  ).all()
  return c.json(ok(results))
})
admin.patch('/listings/:id', async (c) => {
  const id = c.req.param('id')
  const b = await c.req.json().catch(() => ({}))
  const imagesJson = Array.isArray(b.images) ? JSON.stringify(b.images) : (b.images ?? null)
  await c.env.DB.prepare(
    `UPDATE listings SET title=COALESCE(?,title), description=COALESCE(?,description),
       price_per_unit=COALESCE(?,price_per_unit), quantity_available=COALESCE(?,quantity_available),
       status=COALESCE(?,status), boosted=COALESCE(?,boosted), images=COALESCE(?,images) WHERE id=?`,
  ).bind(b.title ?? null, b.description ?? null, b.price_per_unit ?? null, b.quantity_available ?? null,
    b.status ?? null, b.boosted ?? null, imagesJson, id).run()
  return c.json(ok({ id }))
})
admin.delete('/listings/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM listings WHERE id=?').bind(c.req.param('id')).run()
  return c.json(ok({ deleted: c.req.param('id') }))
})

// ============ MANAGE: CROPS (add / edit catalogue) ============
admin.post('/crops', async (c) => {
  const b = await c.req.json().catch(() => ({}))
  if (!b.name || !b.category) return c.json(err('name and category required'), 400)
  const res = await c.env.DB.prepare(
    `INSERT INTO crops (name, name_ha, name_yo, name_ig, category, perishability, ambient_shelf_days, cold_shelf_days, ideal_temp_min, ideal_temp_max, ideal_humidity_min, ideal_humidity_max, unit)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(b.name, b.name_ha ?? null, b.name_yo ?? null, b.name_ig ?? null, b.category,
    b.perishability ?? 3, b.ambient_shelf_days ?? 14, b.cold_shelf_days ?? 30,
    b.ideal_temp_min ?? null, b.ideal_temp_max ?? null, b.ideal_humidity_min ?? null, b.ideal_humidity_max ?? null, b.unit ?? 'kg').run()
  return c.json(ok({ id: res.meta.last_row_id }))
})
admin.patch('/crops/:id', async (c) => {
  const id = c.req.param('id')
  const b = await c.req.json().catch(() => ({}))
  await c.env.DB.prepare(
    `UPDATE crops SET name=COALESCE(?,name), category=COALESCE(?,category), perishability=COALESCE(?,perishability),
       ambient_shelf_days=COALESCE(?,ambient_shelf_days), cold_shelf_days=COALESCE(?,cold_shelf_days), unit=COALESCE(?,unit) WHERE id=?`,
  ).bind(b.name ?? null, b.category ?? null, b.perishability ?? null, b.ambient_shelf_days ?? null, b.cold_shelf_days ?? null, b.unit ?? null, id).run()
  return c.json(ok({ id }))
})

// ============ MANAGE: set/update market price ============
admin.post('/prices', async (c) => {
  const b = await c.req.json().catch(() => ({}))
  if (!b.crop_id || !b.price_per_unit) return c.json(err('crop_id and price_per_unit required'), 400)
  await c.env.DB.prepare('INSERT INTO market_prices (crop_id, state_id, price_per_unit, unit, source) VALUES (?,?,?,?, "admin")')
    .bind(b.crop_id, b.state_id ?? null, b.price_per_unit, b.unit ?? 'kg').run()
  return c.json(ok({ saved: true }))
})

export default admin
