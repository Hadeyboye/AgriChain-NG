// AgriChain NG — Paystack integration (real API calls when key present)
//
// Fee model (Nigeria, 2025/2026): 1.5% + ₦100, ₦100 waived under ₦2,500,
// capped at ₦2,000. We compute platform-side estimates for display; the
// authoritative charge is what Paystack returns.

const PAYSTACK_BASE = 'https://api.paystack.co'

export function estimatePaystackFeeKobo(amountKobo: number): number {
  const naira = amountKobo / 100
  let fee = 0.015 * naira
  if (naira >= 2500) fee += 100
  fee = Math.min(fee, 2000) // cap
  return Math.round(fee * 100)
}

export interface InitResult {
  ok: boolean
  demo?: boolean
  authorization_url?: string
  reference?: string
  message?: string
}

// Initialize a transaction. Falls back to a deterministic demo response
// when no secret key is configured (so the platform is testable end-to-end
// without live credentials).
export async function initTransaction(
  secretKey: string | undefined,
  params: { email: string; amountKobo: number; reference: string; metadata?: unknown },
): Promise<InitResult> {
  if (!secretKey) {
    return {
      ok: true,
      demo: true,
      reference: params.reference,
      authorization_url: `https://checkout.demo.agrichain.ng/pay/${params.reference}`,
      message: 'DEMO MODE — set PAYSTACK_SECRET_KEY to enable live payments',
    }
  }
  const res = await fetch(`${PAYSTACK_BASE}/transaction/initialize`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: params.email,
      amount: params.amountKobo,
      reference: params.reference,
      metadata: params.metadata,
    }),
  })
  const json = (await res.json()) as any
  if (!res.ok || !json.status) {
    return { ok: false, message: json.message ?? 'Paystack init failed' }
  }
  return {
    ok: true,
    authorization_url: json.data.authorization_url,
    reference: json.data.reference,
  }
}

export async function verifyTransaction(
  secretKey: string | undefined,
  reference: string,
): Promise<{ ok: boolean; status?: string; demo?: boolean; raw?: unknown }> {
  if (!secretKey) {
    return { ok: true, demo: true, status: 'success' } // demo auto-success
  }
  const res = await fetch(`${PAYSTACK_BASE}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
  })
  const json = (await res.json()) as any
  if (!res.ok || !json.status) return { ok: false }
  return { ok: true, status: json.data.status, raw: json.data }
}
