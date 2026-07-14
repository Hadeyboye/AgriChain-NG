import { Hono } from 'hono'
import type { Bindings } from '../types'
import { ok, err } from '../lib/util'

const trace = new Hono<{ Bindings: Bindings }>()

// Public traceability lookup by QR/ref — the "farm to fork" journey.
// No auth: buyers/consumers scan a QR to verify provenance.
trace.get('/:ref', async (c) => {
  const ref = c.req.param('ref')
  const h = await c.env.DB.prepare(
    `SELECT h.public_ref, h.quantity, h.unit, h.quality_grade, h.harvest_date, h.status,
            cr.name AS crop_name, cr.category, u.full_name AS farmer, s.name AS state
     FROM harvests h JOIN crops cr ON cr.id=h.crop_id
     JOIN users u ON u.id=h.farmer_id LEFT JOIN states s ON s.id=h.state_id
     WHERE h.public_ref = ?`,
  ).bind(ref).first<any>()
  if (!h) return c.json(err('reference not found', 404), 404)
  const { results: events } = await c.env.DB.prepare(
    'SELECT event_type, location, notes, created_at FROM trace_events WHERE harvest_id = (SELECT id FROM harvests WHERE public_ref = ?) ORDER BY created_at ASC',
  ).bind(ref).all()
  return c.json(ok({ product: h, journey: events }))
})

// Add a manual trace event (e.g. inspection)
trace.post('/:ref/events', async (c) => {
  const ref = c.req.param('ref')
  const { event_type, actor_id, location, notes } = await c.req.json().catch(() => ({}))
  if (!event_type) return c.json(err('event_type required'), 400)
  const h = await c.env.DB.prepare('SELECT id FROM harvests WHERE public_ref = ?').bind(ref).first<any>()
  if (!h) return c.json(err('reference not found', 404), 404)
  await c.env.DB.prepare('INSERT INTO trace_events (harvest_id, event_type, actor_id, location, notes) VALUES (?,?,?,?,?)')
    .bind(h.id, event_type, actor_id ?? null, location ?? null, notes ?? null).run()
  return c.json(ok({ ref, event_type }))
})

export default trace
