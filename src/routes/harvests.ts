import { Hono } from 'hono'
import type { Bindings, Crop } from '../types'
import { ok, err, publicRef } from '../lib/util'
import { computeSpoilage } from '../lib/spoilage'

const harvests = new Hono<{ Bindings: Bindings }>()

// List harvests (optionally by farmer or status)
harvests.get('/', async (c) => {
  const farmer = c.req.query('farmer_id')
  const status = c.req.query('status')
  let sql = `SELECT h.*, cr.name AS crop_name, cr.unit AS crop_unit, s.name AS state_name
             FROM harvests h
             JOIN crops cr ON cr.id = h.crop_id
             LEFT JOIN states s ON s.id = h.state_id WHERE 1=1`
  const binds: unknown[] = []
  if (farmer) { sql += ' AND h.farmer_id = ?'; binds.push(farmer) }
  if (status) { sql += ' AND h.status = ?'; binds.push(status) }
  sql += ' ORDER BY h.created_at DESC LIMIT 200'
  const { results } = await c.env.DB.prepare(sql).bind(...binds).all()
  return c.json(ok(results))
})

// Log a new harvest (core action) — also creates a trace event & computes spoilage.
harvests.post('/', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  const {
    farmer_id, crop_id, quantity, quality_grade = 'B', harvest_date, state_id, lga,
    storage_type = 'ambient', temp_c, humidity,
    description, images, variety, organic, moisture_pct, packaging, certifications,
  } = body
  if (!farmer_id || !crop_id || !quantity || !harvest_date) {
    return c.json(err('farmer_id, crop_id, quantity, harvest_date are required'), 400)
  }
  const crop = await c.env.DB.prepare('SELECT * FROM crops WHERE id = ?').bind(crop_id).first<Crop>()
  if (!crop) return c.json(err('crop not found', 404), 404)

  const sp = computeSpoilage({
    crop, harvestDate: harvest_date, storageType: storage_type,
    qualityGrade: quality_grade, tempC: temp_c ?? null, humidity: humidity ?? null,
  })

  const imagesJson = Array.isArray(images) ? JSON.stringify(images) : (images ?? null)
  const certsJson = Array.isArray(certifications) ? JSON.stringify(certifications) : (certifications ?? null)
  const ref = publicRef()
  const res = await c.env.DB.prepare(
    `INSERT INTO harvests (public_ref, farmer_id, crop_id, quantity, unit, quality_grade, harvest_date, state_id, lga, storage_type, spoilage_risk, est_spoil_date, status, description, images, variety, organic, moisture_pct, packaging, certifications)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'stored', ?,?,?,?,?,?,?)`,
  ).bind(ref, farmer_id, crop_id, quantity, crop.unit, quality_grade, harvest_date, state_id ?? null, lga ?? null, storage_type, sp.risk, sp.estSpoilDate,
    description ?? null, imagesJson, variety ?? null, organic ? 1 : 0, moisture_pct ?? null, packaging ?? null, certsJson).run()

  const id = res.meta.last_row_id
  await c.env.DB.prepare(
    `INSERT INTO trace_events (harvest_id, event_type, actor_id, location, notes) VALUES (?, 'harvested', ?, ?, ?)`,
  ).bind(id, farmer_id, lga ?? '', `${crop.name} ${quantity}${crop.unit}, grade ${quality_grade}`).run()

  return c.json(ok({ id, public_ref: ref, spoilage: sp }))
})

// Get one harvest + live spoilage recompute + trace history
harvests.get('/:id', async (c) => {
  const id = c.req.param('id')
  const h = await c.env.DB.prepare(
    `SELECT h.*, cr.name AS crop_name FROM harvests h JOIN crops cr ON cr.id = h.crop_id WHERE h.id = ? OR h.public_ref = ?`,
  ).bind(id, id).first<any>()
  if (!h) return c.json(err('harvest not found', 404), 404)
  const crop = await c.env.DB.prepare('SELECT * FROM crops WHERE id = ?').bind(h.crop_id).first<Crop>()
  const sp = computeSpoilage({ crop: crop!, harvestDate: h.harvest_date, storageType: h.storage_type, qualityGrade: h.quality_grade })
  // refresh cached score
  await c.env.DB.prepare('UPDATE harvests SET spoilage_risk = ?, est_spoil_date = ? WHERE id = ?').bind(sp.risk, sp.estSpoilDate, h.id).run()
  const { results: trace } = await c.env.DB.prepare('SELECT * FROM trace_events WHERE harvest_id = ? ORDER BY created_at ASC').bind(h.id).all()
  return c.json(ok({ ...h, spoilage_risk: sp.risk, spoilage: sp, trace }))
})

// Ad-hoc spoilage prediction (no persistence) — for "what-if" & USSD
harvests.post('/predict', async (c) => {
  const { crop_id, harvest_date, storage_type = 'ambient', quality_grade = 'B', temp_c, humidity } = await c.req.json().catch(() => ({}))
  const crop = await c.env.DB.prepare('SELECT * FROM crops WHERE id = ?').bind(crop_id).first<Crop>()
  if (!crop) return c.json(err('crop not found', 404), 404)
  const sp = computeSpoilage({ crop, harvestDate: harvest_date ?? new Date().toISOString(), storageType: storage_type, qualityGrade: quality_grade, tempC: temp_c, humidity })
  return c.json(ok({ crop: crop.name, ...sp }))
})

export default harvests
