import { Hono } from 'hono'
import type { Bindings, Crop } from '../types'
import { t } from '../lib/i18n'
import { computeSpoilage } from '../lib/spoilage'
import { publicRef, formatNaira } from '../lib/util'

// Africa's Talking USSD gateway handler.
// AT POSTs form-encoded: sessionId, serviceCode, phoneNumber, text.
// Response body must start with "CON " (continue) or "END " (terminate).
const ussd = new Hono<{ Bindings: Bindings }>()

async function getLang(db: D1Database, phone: string): Promise<string> {
  const u = await db.prepare('SELECT language FROM users WHERE phone = ?').bind(phone).first<any>()
  return u?.language ?? 'en'
}

ussd.post('/', async (c) => {
  const form = await c.req.parseBody()
  const phone = String(form.phoneNumber ?? '')
  const text = String(form.text ?? '')
  const parts = text === '' ? [] : text.split('*')
  const lang = await getLang(c.env.DB, phone)

  // Root menu
  if (parts.length === 0) {
    const body = [
      `CON ${t(lang, 'welcome')}`,
      `1. ${t(lang, 'menu_log')}`,
      `2. ${t(lang, 'menu_check')}`,
      `3. ${t(lang, 'menu_market')}`,
      `4. ${t(lang, 'menu_sell')}`,
      `5. ${t(lang, 'menu_lang')}`,
    ].join('\n')
    return c.text(body)
  }

  // Fetch crop list once (top 8 for USSD brevity)
  const { results: crops } = await c.env.DB.prepare('SELECT id, name, unit FROM crops ORDER BY perishability DESC LIMIT 8').all<Crop>()

  // 1 = Log harvest
  if (parts[0] === '1') {
    if (parts.length === 1) {
      const list = crops.map((cr, i) => `${i + 1}. ${cr.name}`).join('\n')
      return c.text(`CON ${t(lang, 'choose_crop')}:\n${list}`)
    }
    if (parts.length === 2) {
      return c.text(`CON ${t(lang, 'enter_qty')} (${crops[Number(parts[1]) - 1]?.unit ?? 'kg'}):`)
    }
    if (parts.length === 3) {
      const crop = crops[Number(parts[1]) - 1]
      const qty = Number(parts[2])
      if (!crop || !qty) return c.text('END Invalid input')
      let user = await c.env.DB.prepare('SELECT id FROM users WHERE phone = ?').bind(phone).first<any>()
      if (!user) {
        const r = await c.env.DB.prepare('INSERT INTO users (phone, full_name, role, consent_ndpr) VALUES (?,?, "farmer", 1)').bind(phone, phone).run()
        user = { id: r.meta.last_row_id }
      }
      const full = await c.env.DB.prepare('SELECT * FROM crops WHERE id=?').bind(crop.id).first<Crop>()
      const sp = computeSpoilage({ crop: full!, harvestDate: new Date().toISOString(), storageType: 'ambient' })
      const ref = publicRef()
      await c.env.DB.prepare(
        `INSERT INTO harvests (public_ref, farmer_id, crop_id, quantity, unit, harvest_date, storage_type, spoilage_risk, est_spoil_date, status)
         VALUES (?,?,?,?,?, date('now'), 'ambient', ?, ?, 'stored')`,
      ).bind(ref, user.id, crop.id, qty, crop.unit, sp.risk, sp.estSpoilDate).run()
      return c.text(`END ${t(lang, 'logged')} ${ref}\nRisk: ${sp.risk}% (${sp.band}). Sell by ${sp.estSpoilDate}`)
    }
  }

  // 2 = Check spoilage risk (quick estimate)
  if (parts[0] === '2') {
    if (parts.length === 1) {
      const list = crops.map((cr, i) => `${i + 1}. ${cr.name}`).join('\n')
      return c.text(`CON ${t(lang, 'choose_crop')}:\n${list}`)
    }
    if (parts.length === 2) return c.text('CON Days since harvest:')
    if (parts.length === 3) {
      const crop = crops[Number(parts[1]) - 1]
      const days = Number(parts[2])
      const full = await c.env.DB.prepare('SELECT * FROM crops WHERE id=?').bind(crop?.id).first<Crop>()
      if (!full) return c.text('END Invalid crop')
      const hd = new Date(Date.now() - days * 86400000).toISOString()
      const sp = computeSpoilage({ crop: full, harvestDate: hd, storageType: 'ambient' })
      return c.text(`END ${crop.name}: ${sp.risk}% risk (${sp.band}).\n${sp.recommendations[0]}`)
    }
  }

  // 3 = Market prices
  if (parts[0] === '3') {
    if (parts.length === 1) {
      const list = crops.map((cr, i) => `${i + 1}. ${cr.name}`).join('\n')
      return c.text(`CON ${t(lang, 'menu_market')}:\n${list}`)
    }
    if (parts.length === 2) {
      const crop = crops[Number(parts[1]) - 1]
      const p = await c.env.DB.prepare('SELECT price_per_unit, unit FROM market_prices WHERE crop_id=? ORDER BY recorded_at DESC LIMIT 1').bind(crop?.id).first<any>()
      if (!p) return c.text(`END No price data for ${crop?.name}`)
      return c.text(`END ${crop.name}: ${formatNaira(p.price_per_unit)}/${p.unit}`)
    }
  }

  // 4 = Sell (list latest stored harvest)
  if (parts[0] === '4') {
    const user = await c.env.DB.prepare('SELECT id FROM users WHERE phone=?').bind(phone).first<any>()
    if (!user) return c.text('END Please log a harvest first')
    const h = await c.env.DB.prepare("SELECT * FROM harvests WHERE farmer_id=? AND status='stored' ORDER BY created_at DESC LIMIT 1").bind(user.id).first<any>()
    if (!h) return c.text('END No stored harvest to sell')
    if (parts.length === 1) return c.text(`CON Price per ${h.unit} (Naira) for ${h.public_ref}:`)
    if (parts.length === 2) {
      const price = Math.round(Number(parts[1]) * 100)
      await c.env.DB.prepare("INSERT INTO listings (harvest_id, seller_id, price_per_unit, quantity_available, status) VALUES (?,?,?,?, 'active')")
        .bind(h.id, user.id, price, h.quantity).run()
      await c.env.DB.prepare("UPDATE harvests SET status='listed' WHERE id=?").bind(h.id).run()
      return c.text(`END Listed ${h.public_ref} at ${formatNaira(price)}/${h.unit}. ${t(lang, 'thanks')}`)
    }
  }

  // 5 = Change language
  if (parts[0] === '5') {
    if (parts.length === 1) return c.text('CON Language:\n1. English\n2. Hausa\n3. Yoruba\n4. Igbo\n5. Pidgin')
    const map: Record<string, string> = { '1': 'en', '2': 'ha', '3': 'yo', '4': 'ig', '5': 'pcm' }
    const newLang = map[parts[1]] ?? 'en'
    await c.env.DB.prepare('UPDATE users SET language=? WHERE phone=?').bind(newLang, phone).run()
    return c.text(`END ${t(newLang, 'welcome')} ✓`)
  }

  return c.text('END Invalid selection')
})

export default ussd
