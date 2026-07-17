// AgriChain NG — Revenue engine
// Legitimate, transparent platform monetisation for the Nigerian context.
// All rates are admin-controlled via the platform_settings table so the owner
// can tune them without code changes. Every earning is recorded in
// revenue_ledger for accounting, and (where money actually flows through the
// platform) collected via Paystack to the owner's account.

export type RevenueSource =
  | 'commission'         // % of each completed sale
  | 'boost'              // paid listing promotion
  | 'subscription'       // Pro/Enterprise seller plans
  | 'insurance_margin'   // platform margin on micro-insurance premiums
  | 'logistics_fee'      // % on logistics bookings
  | 'listing_fee'        // optional flat fee to publish

export async function getSetting(db: D1Database, key: string, fallback: string): Promise<string> {
  const row = await db.prepare('SELECT value FROM platform_settings WHERE key = ?').bind(key).first<any>()
  return row?.value ?? fallback
}

export async function getSettingNum(db: D1Database, key: string, fallback: number): Promise<number> {
  const v = await getSetting(db, key, String(fallback))
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

export async function allSettings(db: D1Database): Promise<Record<string, string>> {
  const { results } = await db.prepare('SELECT key, value FROM platform_settings').all<any>()
  const out: Record<string, string> = {}
  for (const r of results ?? []) out[r.key] = r.value
  return out
}

// Record a platform earning. `collected` = whether the money already reached
// the platform's Paystack (true for boost/subscription paid up-front).
export async function recordRevenue(
  db: D1Database,
  args: { source: RevenueSource; amount: number; order_id?: number; user_id?: number; paystack_ref?: string; collected?: boolean; notes?: string },
): Promise<number> {
  const res = await db.prepare(
    `INSERT INTO revenue_ledger (source, order_id, user_id, amount, paystack_ref, status, notes)
     VALUES (?,?,?,?,?,?,?)`,
  ).bind(
    args.source, args.order_id ?? null, args.user_id ?? null, args.amount,
    args.paystack_ref ?? null, args.collected ? 'collected' : 'accrued', args.notes ?? null,
  ).run()
  return res.meta.last_row_id as number
}

// Compute the platform commission on a sale (kobo).
export async function commissionOn(db: D1Database, saleAmountKobo: number): Promise<number> {
  const pct = await getSettingNum(db, 'commission_pct', 5)
  return Math.round(saleAmountKobo * (pct / 100))
}

// Compute logistics platform fee (kobo).
export async function logisticsFeeOn(db: D1Database, bookingKobo: number): Promise<number> {
  const pct = await getSettingNum(db, 'logistics_fee_pct', 8)
  return Math.round(bookingKobo * (pct / 100))
}

// Insurance margin the platform keeps out of a premium (kobo).
export async function insuranceMarginOn(db: D1Database, premiumKobo: number): Promise<number> {
  const pct = await getSettingNum(db, 'insurance_margin_pct', 20)
  return Math.round(premiumKobo * (pct / 100))
}
