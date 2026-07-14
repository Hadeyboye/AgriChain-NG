/* AgriChain NG — PWA client (vanilla JS, no build step, low-bandwidth friendly) */
const API = ''
const $ = (s, r = document) => r.querySelector(s)
const view = $('#view')
const state = { user: JSON.parse(localStorage.getItem('acn_user') || 'null'), crops: [], states: [], lang: localStorage.getItem('acn_lang') || 'en' }

const naira = (kobo) => '₦' + (kobo / 100).toLocaleString('en-NG')
const riskColor = (r) => r >= 80 ? 'bg-red-600' : r >= 55 ? 'bg-orange-500' : r >= 30 ? 'bg-yellow-500' : 'bg-green-600'
const riskText = (r) => r >= 80 ? 'Critical' : r >= 55 ? 'High' : r >= 30 ? 'Moderate' : 'Low'

async function api(path, opts = {}) {
  try {
    const res = await axios({ url: API + path, method: opts.method || 'GET', data: opts.body, headers: { 'Content-Type': 'application/json' } })
    return res.data
  } catch (e) {
    if (!navigator.onLine && opts.method && opts.method !== 'GET') { queueOffline(path, opts); return { success: true, queued: true } }
    return e.response?.data || { success: false, error: 'Network error' }
  }
}

/* ---------- Offline write queue (IndexedDB-lite via localStorage) ---------- */
function queueOffline(path, opts) {
  const q = JSON.parse(localStorage.getItem('acn_queue') || '[]')
  q.push({ path, opts, ts: Date.now() }); localStorage.setItem('acn_queue', JSON.stringify(q))
}
async function flushQueue() {
  const q = JSON.parse(localStorage.getItem('acn_queue') || '[]')
  if (!q.length) return
  const remain = []
  for (const item of q) {
    try { await axios({ url: API + item.path, method: item.opts.method, data: item.opts.body, headers: { 'Content-Type': 'application/json' } }) }
    catch { remain.push(item) }
  }
  localStorage.setItem('acn_queue', JSON.stringify(remain))
  if (q.length && !remain.length) toast('Offline changes synced ✓')
}

/* ---------- toast ---------- */
function toast(msg) {
  const t = document.createElement('div')
  t.className = 'fixed bottom-24 left-1/2 -translate-x-1/2 bg-brand text-white px-4 py-2 rounded-full shadow-lg text-sm z-50'
  t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3000)
}

/* ---------- bootstrap reference data ---------- */
async function loadRef() {
  const [c, s] = await Promise.all([api('/api/ref/crops'), api('/api/ref/states')])
  state.crops = c.data || []; state.states = s.data || []
}

/* ================= VIEWS ================= */
function setUserChip() {
  const chip = $('#user-chip')
  if (state.user) { chip.classList.remove('hidden'); chip.textContent = `${state.user.full_name} · ${state.user.role}` }
  else chip.classList.add('hidden')
}

function homeView() {
  const loggedIn = !!state.user
  view.innerHTML = `
    <section class="rounded-2xl bg-brand text-white p-6 mb-5 shadow-lg relative overflow-hidden">
      <div class="relative z-10">
        <h2 class="text-2xl font-bold mb-1">Stop losing your harvest.</h2>
        <p class="text-green-100 text-sm mb-4">Nigeria loses ₦3.5tn+ / $2.3–3.7B a year to post-harvest spoilage. Log your harvest, get an AI spoilage risk score, and reach buyers before it rots.</p>
        ${loggedIn ? `<button data-nav="harvest" class="nav-btn bg-brand-accent text-brand font-bold px-5 py-2 rounded-full">Log a harvest</button>`
          : `<button onclick="showAuth()" class="bg-brand-accent text-brand font-bold px-5 py-2 rounded-full">Get started — it's free</button>`}
      </div>
      <span class="absolute -right-4 -bottom-6 text-[120px] opacity-20">🌾</span>
    </section>

    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
      ${feature('fa-wheat-awn', 'Harvest log', 'Record what you harvest in seconds — even offline or via USSD.')}
      ${feature('fa-temperature-half', 'Spoilage AI', 'Know how many days you have before produce spoils.')}
      ${feature('fa-store', 'Marketplace', 'Get matched to buyers, urgency-first so nothing rots.')}
      ${feature('fa-truck-fast', 'Cold-chain logistics', 'Find refrigerated transport by route & capacity.')}
    </div>

    <div class="bg-white rounded-2xl p-5 shadow mb-4">
      <h3 class="font-bold mb-3 text-brand"><i class="fas fa-mobile-screen mr-1"></i> No smartphone? Use USSD</h3>
      <p class="text-sm text-gray-600 mb-2">Dial your AgriChain code on any phone. Works in English, Hausa, Yoruba, Igbo & Pidgin.</p>
      <button onclick="showUssd()" class="text-brand font-semibold text-sm underline">Try the USSD simulator →</button>
    </div>

    <div id="live-stats" class="grid grid-cols-2 md:grid-cols-4 gap-3"></div>`
  bindNav(); loadHomeStats()
}
function feature(icon, title, desc) {
  return `<div class="bg-white rounded-xl p-4 shadow-sm">
    <i class="fas ${icon} text-brand-light text-xl mb-2"></i>
    <h4 class="font-semibold text-sm">${title}</h4>
    <p class="text-[11px] text-gray-500 mt-1">${desc}</p></div>`
}
async function loadHomeStats() {
  const a = await api('/api/admin/analytics'); const t = a.data?.totals; if (!t) return
  $('#live-stats').innerHTML = [
    stat('Farmers', t.farmers), stat('Harvests logged', t.harvests),
    stat('Active listings', t.active_listings), stat('At-risk flagged', t.at_risk_harvests, 'text-orange-600'),
  ].join('')
}
const stat = (label, val, cls = 'text-brand') => `<div class="bg-white rounded-xl p-4 text-center shadow-sm"><div class="text-2xl font-bold ${cls}">${val ?? 0}</div><div class="text-[11px] text-gray-500">${label}</div></div>`

/* ---------- Auth ---------- */
function showAuth() {
  view.innerHTML = `
  <div class="max-w-md mx-auto bg-white rounded-2xl p-6 shadow mt-4">
    <h2 class="text-xl font-bold text-brand mb-4">Join AgriChain NG</h2>
    <div class="space-y-3">
      <input id="a-name" placeholder="Full name" class="w-full border rounded-lg px-3 py-2" />
      <input id="a-phone" placeholder="Phone (+234...)" class="w-full border rounded-lg px-3 py-2" value="+234" />
      <select id="a-role" class="w-full border rounded-lg px-3 py-2">
        <option value="farmer">Farmer</option><option value="buyer">Buyer</option>
        <option value="transporter">Transporter</option><option value="aggregator">Aggregator</option>
      </select>
      <select id="a-state" class="w-full border rounded-lg px-3 py-2">${state.states.map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</select>
      <label class="flex items-start gap-2 text-xs text-gray-600">
        <input id="a-consent" type="checkbox" class="mt-1" />
        <span>I consent to AgriChain NG processing my data under the Nigeria Data Protection Regulation (NDPR). My BVN, if provided, is stored only as an irreversible hash.</span>
      </label>
      <button onclick="doRegister()" class="w-full bg-brand text-white font-bold py-2.5 rounded-lg">Create account</button>
      <p class="text-center text-xs text-gray-500">Already registered? <button onclick="doLoginPrompt()" class="text-brand underline">Login by phone</button></p>
    </div>
  </div>`
}
async function doRegister() {
  if (!$('#a-consent').checked) return toast('NDPR consent is required')
  const body = { full_name: $('#a-name').value, phone: $('#a-phone').value, role: $('#a-role').value, state_id: +$('#a-state').value, consent_ndpr: true }
  if (!body.full_name || body.phone.length < 8) return toast('Enter name and valid phone')
  const r = await api('/api/auth/register', { method: 'POST', body })
  if (r.success) { state.user = r.data; localStorage.setItem('acn_user', JSON.stringify(r.data)); setUserChip(); toast('Welcome! 🌾'); go('harvest') }
  else toast(r.error || 'Registration failed')
}
async function doLoginPrompt() {
  const phone = prompt('Enter your registered phone (+234...)'); if (!phone) return
  const r = await api('/api/auth/login', { method: 'POST', body: { phone } })
  if (r.success) { state.user = r.data; localStorage.setItem('acn_user', JSON.stringify(r.data)); setUserChip(); toast('Welcome back!'); go('harvest') }
  else toast(r.error || 'Not found')
}

/* ---------- Harvest ---------- */
async function harvestView() {
  if (!state.user) return showAuth()
  view.innerHTML = `
  <div class="flex items-center justify-between mb-4">
    <h2 class="text-xl font-bold text-brand">Harvests</h2>
    <button onclick="showLogForm()" class="bg-brand text-white text-sm font-bold px-4 py-2 rounded-full"><i class="fas fa-plus mr-1"></i>Log harvest</button>
  </div>
  <div id="harvest-list" class="space-y-3"><p class="text-gray-400 text-sm">Loading…</p></div>`
  const r = await api(`/api/harvests?farmer_id=${state.user.id}`)
  const list = r.data || []
  $('#harvest-list').innerHTML = list.length ? list.map(h => `
    <div class="bg-white rounded-xl p-4 shadow-sm cursor-pointer" onclick="showHarvest('${h.public_ref}')">
      <div class="flex justify-between items-start">
        <div>
          <div class="font-semibold">${h.crop_name} · ${h.quantity}${h.crop_unit||h.unit}</div>
          <div class="text-[11px] text-gray-500">${h.public_ref} · ${h.state_name||''} · ${h.status}</div>
        </div>
        <div class="text-right">
          <span class="text-white text-xs px-2 py-0.5 rounded-full ${riskColor(h.spoilage_risk)}">${h.spoilage_risk}% ${riskText(h.spoilage_risk)}</span>
          <div class="text-[10px] text-gray-400 mt-1">spoils ~${h.est_spoil_date||'?'}</div>
        </div>
      </div>
    </div>`).join('') : `<div class="bg-white rounded-xl p-6 text-center text-gray-400 text-sm">No harvests yet. Tap "Log harvest" to start.</div>`
}
function showLogForm() {
  view.innerHTML = `
  <div class="max-w-md mx-auto bg-white rounded-2xl p-6 shadow">
    <h2 class="text-xl font-bold text-brand mb-4"><i class="fas fa-wheat-awn mr-1"></i> Log a harvest</h2>
    <div class="space-y-3">
      <select id="h-crop" class="w-full border rounded-lg px-3 py-2">${state.crops.map(c => `<option value="${c.id}" data-unit="${c.unit}" data-p="${c.perishability}">${c.name} (${c.category}, perish ${c.perishability}/5)</option>`).join('')}</select>
      <div class="flex gap-2">
        <input id="h-qty" type="number" placeholder="Quantity" class="flex-1 border rounded-lg px-3 py-2" />
        <select id="h-grade" class="border rounded-lg px-3 py-2"><option value="A">Grade A</option><option value="B" selected>Grade B</option><option value="C">Grade C</option></select>
      </div>
      <label class="text-xs text-gray-500">Harvest date</label>
      <input id="h-date" type="date" class="w-full border rounded-lg px-3 py-2" value="${new Date().toISOString().slice(0,10)}" />
      <select id="h-storage" class="w-full border rounded-lg px-3 py-2">
        <option value="ambient">Ambient (open air)</option><option value="shaded">Shaded</option>
        <option value="ventilated">Ventilated store</option><option value="cold">Cold storage</option></select>
      <div class="flex gap-2">
        <input id="h-temp" type="number" placeholder="Temp °C (optional)" class="flex-1 border rounded-lg px-3 py-2" />
        <input id="h-hum" type="number" placeholder="Humidity % (opt)" class="flex-1 border rounded-lg px-3 py-2" />
      </div>
      <button onclick="submitHarvest()" class="w-full bg-brand text-white font-bold py-2.5 rounded-lg">Save & get spoilage risk</button>
      <button onclick="go('harvest')" class="w-full text-gray-500 text-sm">Cancel</button>
    </div>
  </div>`
}
async function submitHarvest() {
  const sel = $('#h-crop')
  const body = {
    farmer_id: state.user.id, crop_id: +sel.value, quantity: +$('#h-qty').value,
    quality_grade: $('#h-grade').value, harvest_date: $('#h-date').value,
    state_id: state.user.state_id, lga: state.user.lga || '', storage_type: $('#h-storage').value,
    temp_c: $('#h-temp').value ? +$('#h-temp').value : null, humidity: $('#h-hum').value ? +$('#h-hum').value : null,
  }
  if (!body.quantity) return toast('Enter quantity')
  const r = await api('/api/harvests', { method: 'POST', body })
  if (r.queued) { toast('Saved offline — will sync'); return go('harvest') }
  if (r.success) { toast(`Logged ${r.data.public_ref}`); showHarvest(r.data.public_ref) }
  else toast(r.error || 'Failed')
}
async function showHarvest(ref) {
  const r = await api(`/api/harvests/${ref}`); const h = r.data; if (!h) return toast('Not found')
  const sp = h.spoilage || {}
  view.innerHTML = `
  <button onclick="go('harvest')" class="text-brand text-sm mb-3"><i class="fas fa-arrow-left mr-1"></i>Back</button>
  <div class="bg-white rounded-2xl p-6 shadow mb-4">
    <div class="flex justify-between items-start mb-3">
      <div><h2 class="text-xl font-bold">${h.crop_name}</h2><p class="text-xs text-gray-500">${h.public_ref}</p></div>
      <span class="text-white text-sm px-3 py-1 rounded-full ${riskColor(h.spoilage_risk)}">${h.spoilage_risk}% ${riskText(h.spoilage_risk)}</span>
    </div>
    <div class="grid grid-cols-2 gap-3 text-sm mb-4">
      <div><span class="text-gray-400 text-xs">Quantity</span><br>${h.quantity} ${h.unit}</div>
      <div><span class="text-gray-400 text-xs">Grade</span><br>${h.quality_grade}</div>
      <div><span class="text-gray-400 text-xs">Storage</span><br>${h.storage_type}</div>
      <div><span class="text-gray-400 text-xs">Est. spoil date</span><br>${sp.estSpoilDate||h.est_spoil_date}</div>
    </div>
    <div class="bg-brand-cream rounded-lg p-3 mb-3">
      <h4 class="font-semibold text-sm text-brand mb-1"><i class="fas fa-lightbulb mr-1"></i>Why this score</h4>
      <ul class="text-xs text-gray-600 list-disc pl-4 space-y-0.5">${(sp.reasons||[]).map(x=>`<li>${x}</li>`).join('')}</ul>
    </div>
    <div class="bg-green-50 rounded-lg p-3 mb-4">
      <h4 class="font-semibold text-sm text-brand mb-1"><i class="fas fa-hand-point-right mr-1"></i>Recommended action</h4>
      <ul class="text-xs text-gray-700 list-disc pl-4 space-y-0.5">${(sp.recommendations||[]).map(x=>`<li>${x}</li>`).join('')}</ul>
    </div>
    ${h.status==='stored' ? `<button onclick="showListForm(${h.id},'${h.unit}')" class="w-full bg-brand-accent text-brand font-bold py-2.5 rounded-lg">List on marketplace</button>` : `<div class="text-center text-xs text-gray-500">Status: ${h.status}</div>`}
  </div>
  <div class="bg-white rounded-2xl p-5 shadow">
    <h3 class="font-bold text-brand mb-3"><i class="fas fa-timeline mr-1"></i>Traceability journey</h3>
    <ol class="relative border-l-2 border-brand-light/30 ml-2 space-y-3">
      ${(h.trace||[]).map(e=>`<li class="ml-4"><span class="absolute -left-[9px] w-4 h-4 bg-brand rounded-full"></span>
        <div class="text-sm font-semibold capitalize">${e.event_type.replace('_',' ')}</div>
        <div class="text-[11px] text-gray-500">${e.created_at} ${e.notes?'· '+e.notes:''}</div></li>`).join('')}
    </ol>
  </div>`
}
function showListForm(harvestId, unit) {
  view.innerHTML = `
  <div class="max-w-md mx-auto bg-white rounded-2xl p-6 shadow">
    <h2 class="text-xl font-bold text-brand mb-4">List for sale</h2>
    <input id="l-price" type="number" placeholder="Price per ${unit} (Naira)" class="w-full border rounded-lg px-3 py-2 mb-3" />
    <input id="l-qty" type="number" placeholder="Quantity available" class="w-full border rounded-lg px-3 py-2 mb-3" />
    <button onclick="submitList(${harvestId})" class="w-full bg-brand text-white font-bold py-2.5 rounded-lg">Publish listing</button>
    <button onclick="go('harvest')" class="w-full text-gray-500 text-sm mt-2">Cancel</button>
  </div>`
}
async function submitList(harvestId) {
  const body = { harvest_id: harvestId, seller_id: state.user.id, price_per_unit: Math.round(+$('#l-price').value*100), quantity_available: +$('#l-qty').value }
  if (!body.price_per_unit || !body.quantity_available) return toast('Enter price and quantity')
  const r = await api('/api/market/listings', { method: 'POST', body })
  if (r.success) { toast('Listed! Buyers can now see it.'); go('market') } else toast(r.error||'Failed')
}

/* ---------- Marketplace ---------- */
async function marketView() {
  view.innerHTML = `
  <h2 class="text-xl font-bold text-brand mb-1">Marketplace</h2>
  <p class="text-xs text-gray-500 mb-4">Listings are ranked by urgency — highest spoilage risk first, so nothing rots.</p>
  <div id="market-list" class="space-y-3"><p class="text-gray-400 text-sm">Loading…</p></div>`
  const r = await api('/api/market/listings'); const list = r.data || []
  $('#market-list').innerHTML = list.length ? list.map(l => `
    <div class="bg-white rounded-xl p-4 shadow-sm">
      <div class="flex justify-between">
        <div>
          <div class="font-semibold">${l.crop_name} <span class="text-xs text-gray-400">Grade ${l.quality_grade}</span></div>
          <div class="text-[11px] text-gray-500">${l.seller_name} · ${l.state_name||''} · ${l.quantity_available}${l.unit} available</div>
        </div>
        <div class="text-right">
          <div class="font-bold text-brand">${naira(l.price_per_unit)}<span class="text-xs text-gray-400">/${l.unit}</span></div>
          <span class="text-white text-[10px] px-2 py-0.5 rounded-full ${riskColor(l.spoilage_risk)}">${riskText(l.spoilage_risk)} urgency</span>
        </div>
      </div>
      ${state.user && state.user.role!=='farmer' ? `<button onclick="buyPrompt(${l.id},${l.min_order||1},'${l.unit}')" class="mt-3 w-full bg-brand-accent text-brand font-bold py-2 rounded-lg text-sm">Order now</button>`:''}
    </div>`).join('') : `<div class="bg-white rounded-xl p-6 text-center text-gray-400 text-sm">No active listings yet.</div>`
}
async function buyPrompt(listingId, minOrder, unit) {
  if (!state.user) return showAuth()
  const qty = +prompt(`Quantity to order (${unit}), min ${minOrder}:`, minOrder); if (!qty) return
  const r = await api('/api/market/orders', { method: 'POST', body: { listing_id: listingId, buyer_id: state.user.id, quantity: qty } })
  if (!r.success) return toast(r.error||'Order failed')
  toast(`Order ${r.data.public_ref} · ${naira(r.data.total_amount)}`)
  const email = prompt('Email for payment receipt:', 'buyer@example.com')
  const p = await api('/api/fintech/pay/init', { method: 'POST', body: { order_id: r.data.id, email } })
  if (p.success) {
    if (p.data.demo) toast('DEMO payment — set Paystack key for live')
    if (p.data.authorization_url) window.open(p.data.authorization_url, '_blank')
  }
}

/* ---------- Trace ---------- */
function traceView() {
  view.innerHTML = `
  <h2 class="text-xl font-bold text-brand mb-4"><i class="fas fa-qrcode mr-1"></i>Trace produce</h2>
  <div class="bg-white rounded-2xl p-6 shadow max-w-md mx-auto">
    <p class="text-sm text-gray-600 mb-3">Enter a product reference (e.g. from a QR code) to see its full farm-to-fork journey.</p>
    <div class="flex gap-2">
      <input id="tr-ref" placeholder="ACN-XXXXXX" class="flex-1 border rounded-lg px-3 py-2 uppercase" />
      <button onclick="doTrace()" class="bg-brand text-white px-4 rounded-lg">Go</button>
    </div>
    <div class="mt-2 text-xs text-gray-400">Try: ACN-100001</div>
    <div id="trace-result" class="mt-4"></div>
  </div>`
}
async function doTrace() {
  const ref = $('#tr-ref').value.trim().toUpperCase(); if (!ref) return
  const r = await api(`/api/trace/${ref}`)
  if (!r.success) return $('#trace-result').innerHTML = `<div class="text-red-500 text-sm">Reference not found.</div>`
  const p = r.data.product
  $('#trace-result').innerHTML = `
    <div class="bg-brand-cream rounded-lg p-4 mb-3">
      <div class="font-bold text-brand">${p.crop_name} · ${p.quantity}${p.unit}</div>
      <div class="text-xs text-gray-600">Farmer: ${p.farmer} · ${p.state} · Grade ${p.quality_grade}</div>
    </div>
    <ol class="relative border-l-2 border-brand-light/30 ml-2 space-y-3">
      ${r.data.journey.map(e=>`<li class="ml-4"><span class="absolute -left-[9px] w-4 h-4 bg-brand rounded-full"></span>
        <div class="text-sm font-semibold capitalize">${e.event_type.replace('_',' ')}</div>
        <div class="text-[11px] text-gray-500">${e.created_at} ${e.notes?'· '+e.notes:''}</div></li>`).join('')}
    </ol>`
}

/* ---------- Admin / Insights ---------- */
async function adminView() {
  view.innerHTML = `<h2 class="text-xl font-bold text-brand mb-4"><i class="fas fa-chart-line mr-1"></i>Platform insights</h2>
    <div id="ins-cards" class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5"></div>
    <div class="bg-white rounded-2xl p-4 shadow mb-4"><h3 class="font-semibold text-sm mb-2">Harvests by crop</h3><canvas id="cropChart" height="160"></canvas></div>
    <div class="bg-white rounded-2xl p-4 shadow"><h3 class="font-semibold text-sm mb-2">Avg spoilage risk by crop</h3><canvas id="riskChart" height="160"></canvas></div>`
  const r = await api('/api/admin/analytics'); const d = r.data; if (!d) return
  const t = d.totals
  $('#ins-cards').innerHTML = [
    stat('Farmers', t.farmers), stat('Harvests', t.harvests),
    stat('GMV', naira(t.gmv_kobo)), stat('At-risk', t.at_risk_harvests, 'text-orange-600'),
  ].join('')
  const labels = d.by_crop.map(c=>c.name)
  new Chart($('#cropChart'), { type:'bar', data:{ labels, datasets:[{ label:'Harvests', data:d.by_crop.map(c=>c.count), backgroundColor:'#12664a' }] }, options:{ plugins:{legend:{display:false}} } })
  new Chart($('#riskChart'), { type:'bar', data:{ labels, datasets:[{ label:'Avg risk %', data:d.by_crop.map(c=>c.avg_risk), backgroundColor:'#f5a623' }] }, options:{ plugins:{legend:{display:false}}, scales:{y:{max:100}} } })
}

/* ---------- USSD simulator ---------- */
let ussdText = '', ussdSession = 'sim-' + Date.now()
function showUssd() {
  ussdText = ''
  view.innerHTML = `
  <div class="max-w-xs mx-auto">
    <h2 class="text-lg font-bold text-brand mb-3 text-center">USSD Simulator</h2>
    <div class="bg-black rounded-2xl p-4 text-green-300 font-mono text-sm min-h-[220px]" id="ussd-screen">Dialing *384*AGRIC#...</div>
    <div class="flex gap-2 mt-3">
      <input id="ussd-input" class="flex-1 border rounded-lg px-3 py-2 font-mono" placeholder="Reply..." />
      <button onclick="ussdSend()" class="bg-brand text-white px-4 rounded-lg">Send</button>
    </div>
    <button onclick="ussdStart()" class="w-full mt-2 text-brand text-sm underline">Restart session</button>
  </div>`
  ussdStart()
}
async function ussdSend() {
  const inp = $('#ussd-input').value.trim()
  ussdText = ussdText ? ussdText + '*' + inp : inp
  $('#ussd-input').value = ''
  await ussdCall()
}
async function ussdStart() { ussdText = ''; ussdSession = 'sim-' + Date.now(); await ussdCall() }
async function ussdCall() {
  const form = new URLSearchParams({ sessionId: ussdSession, serviceCode: '*384#', phoneNumber: state.user?.phone || '+2348030000001', text: ussdText })
  const res = await fetch('/ussd', { method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body: form })
  const txt = await res.text()
  const isEnd = txt.startsWith('END')
  $('#ussd-screen').innerHTML = txt.replace(/^(CON|END)\s/, '').replace(/\n/g,'<br>') + (isEnd ? '<br><br><span class="text-gray-500">— session ended —</span>' : '')
  if (isEnd) ussdText = ''
}

/* ================= ROUTER ================= */
const views = { home: homeView, harvest: harvestView, market: marketView, trace: traceView, admin: adminView }
function go(name) {
  document.querySelectorAll('.nav-btn[data-nav]').forEach(b => b.classList.toggle('text-brand', b.dataset.nav===name) )
  document.querySelectorAll('nav .nav-btn').forEach(b => { if(b.dataset.nav) b.className = 'nav-btn py-2 ' + (b.dataset.nav===name?'text-brand':'text-gray-500') })
  ;(views[name] || homeView)()
  window.scrollTo(0,0)
}
function bindNav() { document.querySelectorAll('.nav-btn[data-nav]').forEach(b => b.onclick = () => go(b.dataset.nav)) }

/* expose for inline handlers */
Object.assign(window, { go, showAuth, doRegister, doLoginPrompt, showLogForm, submitHarvest, showHarvest, showListForm, submitList, buyPrompt, doTrace, showUssd, ussdSend, ussdStart })

/* ---------- online/offline ---------- */
function updateOnline() { $('#offline-banner').classList.toggle('hidden', navigator.onLine); if (navigator.onLine) flushQueue() }
window.addEventListener('online', updateOnline); window.addEventListener('offline', updateOnline)

/* ---------- lang ---------- */
$('#lang-select').value = state.lang
$('#lang-select').onchange = (e) => { state.lang = e.target.value; localStorage.setItem('acn_lang', state.lang); toast('Language set — USSD & menus updated') }

/* ---------- init ---------- */
;(async () => {
  document.querySelectorAll('nav .nav-btn').forEach(b => b.onclick = () => go(b.dataset.nav))
  await loadRef(); setUserChip(); updateOnline(); go('home')
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{})
})()
