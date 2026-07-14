import { Hono } from 'hono'
import type { Bindings } from '../types'
import { ok } from '../lib/util'

const reference = new Hono<{ Bindings: Bindings }>()

reference.get('/crops', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM crops ORDER BY perishability DESC, name').all()
  return c.json(ok(results))
})

reference.get('/states', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM states ORDER BY name').all()
  return c.json(ok(results))
})

reference.get('/prices', async (c) => {
  const cropId = c.req.query('crop_id')
  let sql = `SELECT mp.*, cr.name AS crop_name, s.name AS state_name FROM market_prices mp
             JOIN crops cr ON cr.id=mp.crop_id LEFT JOIN states s ON s.id=mp.state_id WHERE 1=1`
  const binds: unknown[] = []
  if (cropId) { sql += ' AND mp.crop_id = ?'; binds.push(cropId) }
  sql += ' ORDER BY mp.recorded_at DESC LIMIT 100'
  const { results } = await c.env.DB.prepare(sql).bind(...binds).all()
  return c.json(ok(results))
})

export default reference
