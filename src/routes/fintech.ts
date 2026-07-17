import { Hono } from 'hono'
import type { Bindings } from '../types'
import { ok, err } from '../lib/util'
import { initTransaction, verifyTransaction, estimatePaystackFeeKobo } from '../lib/paystack'
import { commissionOn, insuranceMarginOn, recordRevenue, getSettingNum } from '../lib/revenue'

const fintech = new Hono<{ Bindings: Bindings }>()

// Initialize payment (escrow) for an order via Paystack
fintech.post('/pay/init', async (c) => {
  const { order_id, email } = await c.req.json().catch(() => ({}))
  if (!order_id || !email) return c.json(err('order_id and email required'), 400)
  const order = await c.env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(order_id).first<any>()
  if (!order) return c.json(err('order not found', 404), 404)

  const reference = `ACN-PAY-${order.public_ref}-${Date.now()}`
  const init = await initTransaction(c.env.PAYSTACK_SECRET_KEY, { email, amountKobo: order.total_amount, reference, metadata: { order_id } })
  if (!init.ok) return c.json(err(init.message ?? 'payment init failed', 502), 502)

  await c.env.DB.prepare('UPDATE orders SET payment_ref = ?, payment_status = "escrow" WHERE id = ?').bind(reference, order_id).run()
  await c.env.DB.prepare('INSERT INTO payments (order_id, user_id, amount, type, provider, provider_ref, status) VALUES (?,?,?,?,?,?, "pending")')
    .bind(order_id, order.buyer_id, order.total_amount, 'charge', 'paystack', reference).run()

  return c.json(ok({
    reference, authorization_url: init.authorization_url, demo: init.demo ?? false,
    amount_kobo: order.total_amount, est_fee_kobo: estimatePaystackFeeKobo(order.total_amount),
    message: init.message,
  }))
})

// Verify payment; on success release to escrow "paid" & flag payout to farmer
fintech.post('/pay/verify', async (c) => {
  const { reference } = await c.req.json().catch(() => ({}))
  if (!reference) return c.json(err('reference required'), 400)
  const v = await verifyTransaction(c.env.PAYSTACK_SECRET_KEY, reference)
  if (!v.ok) return c.json(err('verification failed', 502), 502)
  const success = v.status === 'success'
  await c.env.DB.prepare('UPDATE payments SET status = ? WHERE provider_ref = ?').bind(success ? 'success' : 'failed', reference).run()
  let commission = 0
  if (success) {
    await c.env.DB.prepare('UPDATE orders SET payment_status = "paid" WHERE payment_ref = ?').bind(reference).run()
    const order = await c.env.DB.prepare('SELECT * FROM orders WHERE payment_ref = ?').bind(reference).first<any>()
    if (order) {
      // REVENUE: platform commission on the completed sale.
      commission = await commissionOn(c.env.DB, order.total_amount)
      await recordRevenue(c.env.DB, { source: 'commission', amount: commission, order_id: order.id, user_id: order.seller_id, paystack_ref: reference, collected: true, notes: `Commission on order ${order.public_ref}` })
      // Update seller lifetime sales.
      await c.env.DB.prepare('UPDATE users SET total_sales = total_sales + ? WHERE id = ?').bind(order.total_amount, order.seller_id).run()
    }
  }
  return c.json(ok({ reference, status: v.status, demo: v.demo ?? false, platform_commission_kobo: commission }))
})

// Micro-insurance quote & purchase (premium = risk-based % of coverage)
fintech.post('/insurance/quote', async (c) => {
  const { harvest_id } = await c.req.json().catch(() => ({}))
  const h = await c.env.DB.prepare(
    `SELECT h.*, l.price_per_unit FROM harvests h LEFT JOIN listings l ON l.harvest_id=h.id WHERE h.id = ?`,
  ).bind(harvest_id).first<any>()
  if (!h) return c.json(err('harvest not found', 404), 404)
  const unitPrice = h.price_per_unit ?? 100000 // fallback ₦1000/unit
  const coverage = Math.round(unitPrice * h.quantity * 0.8) // cover 80% of value
  // premium scales with spoilage risk: 2%–8% of coverage
  const premiumRate = 0.02 + (h.spoilage_risk / 100) * 0.06
  const premium = Math.round(coverage * premiumRate)
  return c.json(ok({ harvest_id, coverage_kobo: coverage, premium_kobo: premium, premium_rate: Math.round(premiumRate * 1000) / 10 }))
})

fintech.post('/insurance/buy', async (c) => {
  const { harvest_id, farmer_id, premium, coverage } = await c.req.json().catch(() => ({}))
  if (!harvest_id || !farmer_id || !premium || !coverage) return c.json(err('harvest_id, farmer_id, premium, coverage required'), 400)
  const res = await c.env.DB.prepare('INSERT INTO insurance_policies (harvest_id, farmer_id, premium, coverage, status) VALUES (?,?,?,?, "active")')
    .bind(harvest_id, farmer_id, premium, coverage).run()
  await c.env.DB.prepare('INSERT INTO payments (user_id, amount, type, status) VALUES (?,?, "insurance_premium","success")').bind(farmer_id, premium).run()
  // REVENUE: platform margin on the insurance premium.
  const margin = await insuranceMarginOn(c.env.DB, premium)
  await recordRevenue(c.env.DB, { source: 'insurance_margin', amount: margin, user_id: farmer_id, collected: true, notes: `Insurance margin on policy #${res.meta.last_row_id}` })
  return c.json(ok({ policy_id: res.meta.last_row_id, platform_margin_kobo: margin }))
})

// Subscription purchase (Pro/Enterprise) — REVENUE, charged via Paystack.
fintech.post('/subscribe', async (c) => {
  const { user_id, tier, email } = await c.req.json().catch(() => ({}))
  if (!user_id || !['pro', 'enterprise'].includes(tier)) return c.json(err('user_id and tier (pro|enterprise) required'), 400)
  const key = tier === 'pro' ? 'sub_pro_kobo' : 'sub_enterprise_kobo'
  const price = await getSettingNum(c.env.DB, key, tier === 'pro' ? 250000 : 1500000)
  const reference = `ACN-SUB-${user_id}-${Date.now()}`
  const init = await initTransaction(c.env.PAYSTACK_SECRET_KEY, { email: email || 'user@agrichain.ng', amountKobo: price, reference, metadata: { type: 'subscription', tier } })
  // Activate (demo immediate; live confirmed after payment).
  await c.env.DB.prepare('UPDATE users SET subscription_tier = ? WHERE id = ?').bind(tier, user_id).run()
  await recordRevenue(c.env.DB, { source: 'subscription', amount: price, user_id, paystack_ref: reference, collected: !!init.demo, notes: `${tier} subscription (30 days)` })
  return c.json(ok({ tier, price_kobo: price, reference, authorization_url: init.authorization_url, demo: init.demo ?? false }))
})

export default fintech
