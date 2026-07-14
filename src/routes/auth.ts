import { Hono } from 'hono'
import type { Bindings } from '../types'
import { ok, err, sha256Hex, signToken } from '../lib/util'

const auth = new Hono<{ Bindings: Bindings }>()

// Register / login by phone (OTP is stubbed for demo; wire Africa's Talking SMS in prod)
auth.post('/register', async (c) => {
  const { phone, full_name, role = 'farmer', language = 'en', state_id, lga, consent_ndpr } = await c.req.json().catch(() => ({}))
  if (!phone || !full_name) return c.json(err('phone and full_name are required'), 400)
  if (!consent_ndpr) return c.json(err('NDPR consent is required to process your data'), 400)

  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE phone = ?').bind(phone).first()
  if (existing) return c.json(err('phone already registered', 409), 409)

  const res = await c.env.DB.prepare(
    `INSERT INTO users (phone, full_name, role, language, state_id, lga, consent_ndpr)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
  ).bind(phone, full_name, role, language, state_id ?? null, lga ?? null).run()

  const id = res.meta.last_row_id
  const token = await signToken({ uid: id, role }, c.env.JWT_SECRET ?? 'dev-secret')
  return c.json(ok({ id, phone, full_name, role, language, token }))
})

// Simplified login: phone -> token (production: verify OTP first)
auth.post('/login', async (c) => {
  const { phone } = await c.req.json().catch(() => ({}))
  if (!phone) return c.json(err('phone is required'), 400)
  const user = await c.env.DB.prepare('SELECT id, phone, full_name, role, language FROM users WHERE phone = ?').bind(phone).first<any>()
  if (!user) return c.json(err('user not found — please register', 404), 404)
  const token = await signToken({ uid: user.id, role: user.role }, c.env.JWT_SECRET ?? 'dev-secret')
  return c.json(ok({ ...user, token }))
})

// Store hashed BVN for verification (NDPR: never store raw)
auth.post('/verify-bvn', async (c) => {
  const { user_id, bvn } = await c.req.json().catch(() => ({}))
  if (!user_id || !bvn || String(bvn).length !== 11) return c.json(err('valid user_id and 11-digit bvn required'), 400)
  const hash = await sha256Hex(String(bvn))
  await c.env.DB.prepare('UPDATE users SET bvn_hash = ?, verified = 1 WHERE id = ?').bind(hash, user_id).run()
  return c.json(ok({ user_id, verified: true }))
})

export default auth
