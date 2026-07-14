// AgriChain NG — small helpers (no Node APIs; Workers-safe)

// Generate a human/QR-friendly public reference, e.g. ACN-8F3K2Q
export function publicRef(prefix = 'ACN'): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no ambiguous chars
  let s = ''
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  for (const b of bytes) s += alphabet[b % alphabet.length]
  return `${prefix}-${s}`
}

// Haversine distance in km (for logistics matching)
export function haversineKm(
  lat1: number, lng1: number, lat2: number, lng2: number,
): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)))
}

// Format kobo -> "₦1,234.56"
export function formatNaira(kobo: number): string {
  return '₦' + (kobo / 100).toLocaleString('en-NG', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

// SHA-256 hex (for hashing BVN etc. — never store raw PII, NDPR)
export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// Minimal JSON web-token-ish signed token using HMAC (Workers WebCrypto).
export async function signToken(payload: Record<string, unknown>, secret: string, ttlSec = 604800): Promise<string> {
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec }
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '')
  const head = b64({ alg: 'HS256', typ: 'JWT' })
  const data = `${head}.${b64(body)}`
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data))
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${data}.${sigB64}`
}

export async function verifyToken(token: string, secret: string): Promise<Record<string, unknown> | null> {
  try {
    const [head, body, sig] = token.split('.')
    const data = `${head}.${body}`
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
    const sigBytes = Uint8Array.from(atob(sig.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    const ok = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(data))
    if (!ok) return null
    const payload = JSON.parse(atob(body))
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}

export function ok<T>(data: T, extra: Record<string, unknown> = {}) {
  return { success: true, data, ...extra }
}
export function err(message: string, code = 400) {
  return { success: false, error: message, code }
}
