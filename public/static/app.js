/* AgriChain NG — PWA client (vanilla JS, no build step, low-bandwidth friendly) */
const API = ''
const $ = (s, r = document) => r.querySelector(s)
const view = $('#view')
const state = {
  user: JSON.parse(localStorage.getItem('acn_user') || 'null'),
  token: localStorage.getItem('acn_token') || '',
  crops: [], states: [], lang: localStorage.getItem('acn_lang') || 'en',
}

const naira = (kobo) => '₦' + (kobo / 100).toLocaleString('en-NG')
const riskColor = (r) => r >= 80 ? 'bg-red-600' : r >= 55 ? 'bg-orange-500' : r >= 30 ? 'bg-yellow-500' : 'bg-green-600'
const riskText = (r) => r >= 80 ? 'Critical' : r >= 55 ? 'High' : r >= 30 ? 'Moderate' : 'Low'

async function api(path, opts = {}) {
  try {
    const headers = { 'Content-Type': 'application/json' }
    if (state.token) headers['Authorization'] = 'Bearer ' + state.token
    const res = await axios({ url: API + path, method: opts.method || 'GET', data: opts.body, headers })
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
  const chip = $('#user-chip'), lo = $('#logout-btn')
  if (state.user) {
    chip.classList.remove('hidden'); chip.textContent = `${state.user.full_name} · ${state.user.role}`
    lo.classList.remove('hidden')
  } else { chip.classList.add('hidden'); lo.classList.add('hidden') }
  // Show/hide admin nav button
  const adminNav = document.querySelector('.nav-btn[data-nav="admin"]')
  if (adminNav) adminNav.style.display = (state.user && state.user.role === 'admin') ? '' : ''
}

function login(userData) {
  state.user = userData
  state.token = userData.token || ''
  localStorage.setItem('acn_user', JSON.stringify(userData))
  localStorage.setItem('acn_token', state.token)
  setUserChip()
}

async function doLogout() {
  try { await api('/api/auth/logout', { method: 'POST' }) } catch {}
  state.user = null; state.token = ''
  localStorage.removeItem('acn_user'); localStorage.removeItem('acn_token')
  setUserChip()
  toast('Logged out')
  go('home')   // redirect back to home page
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
      <p class="text-center text-xs text-gray-400">Platform admin? <button onclick="showAdminLogin()" class="text-brand underline">Admin login</button></p>
    </div>
    <div class="border-t mt-4 pt-3 text-center">
      ${state.user
        ? `<button onclick="doLogout()" class="text-xs bg-red-500 hover:bg-red-600 text-white rounded-full px-4 py-1.5"><i class="fas fa-right-from-bracket mr-1"></i>Log out</button>`
        : `<span class="text-[11px] text-gray-400">You are not logged in.</span>`}
    </div>
  </div>`
}
async function doRegister() {
  if (!$('#a-consent').checked) return toast('NDPR consent is required')
  const body = { full_name: $('#a-name').value, phone: $('#a-phone').value, role: $('#a-role').value, state_id: +$('#a-state').value, consent_ndpr: true }
  if (!body.full_name || body.phone.length < 8) return toast('Enter name and valid phone')
  const r = await api('/api/auth/register', { method: 'POST', body })
  if (r.success) { login(r.data); toast('Welcome! 🌾'); go('harvest') }
  else toast(r.error || 'Registration failed')
}
async function doLoginPrompt() {
  const phone = prompt('Enter your registered phone (+234...)'); if (!phone) return
  const r = await api('/api/auth/login', { method: 'POST', body: { phone } })
  if (r.success) { login(r.data); toast('Welcome back!'); go('harvest') }
  else toast(r.error || 'Not found')
}
function showAdminLogin() {
  view.innerHTML = `
  <div class="max-w-md mx-auto bg-white rounded-2xl p-6 shadow mt-4">
    <h2 class="text-xl font-bold text-brand mb-1"><i class="fas fa-user-shield mr-1"></i>Admin login</h2>
    <p class="text-xs text-gray-500 mb-4">Platform administrators only.</p>
    <div class="space-y-3">
      <input id="ad-user" placeholder="Admin email or phone" class="w-full border rounded-lg px-3 py-2" />
      <input id="ad-pass" type="password" placeholder="Password" class="w-full border rounded-lg px-3 py-2" />
      <button onclick="doAdminLogin()" class="w-full bg-brand text-white font-bold py-2.5 rounded-lg">Sign in to dashboard</button>
      <button onclick="go('home')" class="w-full text-gray-500 text-sm">Cancel</button>
    </div>
  </div>`
}
async function doAdminLogin() {
  const username = $('#ad-user').value.trim(), password = $('#ad-pass').value
  if (!username || !password) return toast('Enter credentials')
  const r = await api('/api/auth/admin-login', { method: 'POST', body: { username, password } })
  if (r.success) { login(r.data); toast('Welcome, admin'); go('admin') }
  else toast(r.error || 'Invalid credentials')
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
  <div class="max-w-lg mx-auto bg-white rounded-2xl p-6 shadow">
    <h2 class="text-xl font-bold text-brand mb-1"><i class="fas fa-wheat-awn mr-1"></i> Advanced harvest log</h2>
    <p class="text-xs text-gray-500 mb-4">Everything you enter here appears on your marketplace listing — log it well to sell faster and for more.</p>
    <div class="space-y-3">
      <div>
        <label class="text-xs font-semibold text-gray-600">Crop *</label>
        <select id="h-crop" class="w-full border rounded-lg px-3 py-2">${state.crops.map(c => `<option value="${c.id}" data-unit="${c.unit}" data-p="${c.perishability}">${c.name} (${c.category}, perish ${c.perishability}/5)</option>`).join('')}</select>
      </div>
      <div class="flex gap-2">
        <div class="flex-1"><label class="text-xs font-semibold text-gray-600">Quantity *</label>
          <input id="h-qty" type="number" placeholder="e.g. 100" class="w-full border rounded-lg px-3 py-2" /></div>
        <div><label class="text-xs font-semibold text-gray-600">Grade</label>
          <select id="h-grade" class="border rounded-lg px-3 py-2 w-28"><option value="A">Grade A</option><option value="B" selected>Grade B</option><option value="C">Grade C</option></select></div>
      </div>
      <div class="flex gap-2">
        <div class="flex-1"><label class="text-xs font-semibold text-gray-600">Variety</label>
          <input id="h-variety" placeholder="e.g. Plum, Ofada" class="w-full border rounded-lg px-3 py-2" /></div>
        <div class="flex-1"><label class="text-xs font-semibold text-gray-600">Packaging</label>
          <input id="h-pack" placeholder="e.g. 50kg bag, crate" class="w-full border rounded-lg px-3 py-2" /></div>
      </div>
      <div>
        <label class="text-xs font-semibold text-gray-600">Description (shown to buyers)</label>
        <textarea id="h-desc" rows="2" placeholder="Describe quality, freshness, how it was grown/stored…" class="w-full border rounded-lg px-3 py-2"></textarea>
      </div>
      <div>
        <label class="text-xs font-semibold text-gray-600">Image URLs (comma-separated, optional)</label>
        <input id="h-images" placeholder="https://… , https://…" class="w-full border rounded-lg px-3 py-2" />
        <p class="text-[10px] text-gray-400 mt-1">Tip: paste photo links. Full image upload to R2 storage is on the roadmap.</p>
      </div>
      <div class="flex gap-2 items-end">
        <div class="flex-1"><label class="text-xs font-semibold text-gray-600">Harvest date *</label>
          <input id="h-date" type="date" class="w-full border rounded-lg px-3 py-2" value="${new Date().toISOString().slice(0,10)}" /></div>
        <label class="flex items-center gap-1 text-xs text-gray-600 pb-2"><input id="h-organic" type="checkbox" /> Organic</label>
      </div>
      <div>
        <label class="text-xs font-semibold text-gray-600">Storage</label>
        <select id="h-storage" class="w-full border rounded-lg px-3 py-2">
          <option value="ambient">Ambient (open air)</option><option value="shaded">Shaded</option>
          <option value="ventilated">Ventilated store</option><option value="cold">Cold storage</option></select>
      </div>
      <div class="flex gap-2">
        <input id="h-temp" type="number" placeholder="Temp °C (opt)" class="flex-1 border rounded-lg px-3 py-2" />
        <input id="h-hum" type="number" placeholder="Humidity % (opt)" class="flex-1 border rounded-lg px-3 py-2" />
        <input id="h-moist" type="number" placeholder="Moisture % (opt)" class="flex-1 border rounded-lg px-3 py-2" />
      </div>
      <button onclick="submitHarvest()" class="w-full bg-brand text-white font-bold py-2.5 rounded-lg">Save & get spoilage risk</button>
      <button onclick="go('harvest')" class="w-full text-gray-500 text-sm">Cancel</button>
    </div>
  </div>`
}
async function submitHarvest() {
  const sel = $('#h-crop')
  const imgs = $('#h-images').value.split(',').map(s => s.trim()).filter(Boolean)
  const body = {
    farmer_id: state.user.id, crop_id: +sel.value, quantity: +$('#h-qty').value,
    quality_grade: $('#h-grade').value, harvest_date: $('#h-date').value,
    state_id: state.user.state_id, lga: state.user.lga || '', storage_type: $('#h-storage').value,
    temp_c: $('#h-temp').value ? +$('#h-temp').value : null, humidity: $('#h-hum').value ? +$('#h-hum').value : null,
    description: $('#h-desc').value || null, variety: $('#h-variety').value || null,
    packaging: $('#h-pack').value || null, organic: $('#h-organic').checked,
    moisture_pct: $('#h-moist').value ? +$('#h-moist').value : null,
    images: imgs.length ? imgs : null,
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
async function showListForm(harvestId, unit) {
  // Pre-fill from the harvest so listing inherits the rich data already logged.
  const hr = await api(`/api/harvests/${harvestId}`).catch(() => ({}))
  const h = hr && hr.data ? hr.data : {}
  const imgList = Array.isArray(h.images) ? h.images : (h.images ? JSON.parse(h.images || '[]') : [])
  view.innerHTML = `
  <div class="max-w-lg mx-auto bg-white rounded-2xl p-6 shadow">
    <h2 class="text-xl font-bold text-brand mb-1"><i class="fas fa-store mr-1"></i>Create marketplace listing</h2>
    <p class="text-xs text-gray-500 mb-4">A 2026-standard listing sells faster: clear title, photos, honest description.</p>
    <div class="space-y-3">
      <div>
        <label class="text-xs font-semibold text-gray-600">Listing title *</label>
        <input id="l-title" placeholder="e.g. Fresh Grade-A Ofada rice, 50kg bags" class="w-full border rounded-lg px-3 py-2"
          value="${h.crop_name ? (h.crop_name + (h.variety ? ' — ' + h.variety : '') + (h.quality_grade ? ' (Grade ' + h.quality_grade + ')' : '')) : ''}" />
      </div>
      <div class="flex gap-2">
        <div class="flex-1"><label class="text-xs font-semibold text-gray-600">Price per ${unit} (₦) *</label>
          <input id="l-price" type="number" placeholder="e.g. 1200" class="w-full border rounded-lg px-3 py-2" /></div>
        <div class="flex-1"><label class="text-xs font-semibold text-gray-600">Qty available (${unit}) *</label>
          <input id="l-qty" type="number" placeholder="e.g. ${h.quantity || 100}" class="w-full border rounded-lg px-3 py-2" value="${h.quantity || ''}" /></div>
        <div><label class="text-xs font-semibold text-gray-600">Min order</label>
          <input id="l-min" type="number" value="1" class="w-24 border rounded-lg px-3 py-2" /></div>
      </div>
      <div>
        <label class="text-xs font-semibold text-gray-600">Description</label>
        <textarea id="l-desc" rows="3" placeholder="Freshness, storage, delivery notes…" class="w-full border rounded-lg px-3 py-2">${h.description ? String(h.description).replace(/</g,'&lt;') : ''}</textarea>
      </div>
      <div>
        <label class="text-xs font-semibold text-gray-600">Image URLs (comma-separated)</label>
        <input id="l-images" placeholder="https://… , https://…" class="w-full border rounded-lg px-3 py-2" value="${imgList.join(', ')}" />
        <p class="text-[10px] text-gray-400 mt-1">Leave blank to reuse the photos from your harvest log.</p>
      </div>
      <div class="flex gap-4">
        <label class="flex items-center gap-1 text-xs text-gray-600"><input id="l-delivery" type="checkbox" checked /> Delivery available</label>
        <label class="flex items-center gap-1 text-xs text-gray-600"><input id="l-negotiable" type="checkbox" checked /> Price negotiable</label>
      </div>
      <button onclick="submitList(${harvestId})" class="w-full bg-brand text-white font-bold py-2.5 rounded-lg">Publish listing</button>
      <button onclick="go('harvest')" class="w-full text-gray-500 text-sm mt-1">Cancel</button>
    </div>
  </div>`
}
async function submitList(harvestId) {
  const imgs = $('#l-images').value.split(',').map(s => s.trim()).filter(Boolean)
  const body = {
    harvest_id: harvestId, seller_id: state.user.id,
    price_per_unit: Math.round(+$('#l-price').value * 100),
    quantity_available: +$('#l-qty').value,
    min_order: +$('#l-min').value || 1,
    title: $('#l-title').value || null,
    description: $('#l-desc').value || null,
    images: imgs.length ? imgs : null,
    delivery_available: $('#l-delivery').checked ? 1 : 0,
    negotiable: $('#l-negotiable').checked ? 1 : 0,
  }
  if (!body.price_per_unit || !body.quantity_available) return toast('Enter price and quantity')
  const r = await api('/api/market/listings', { method: 'POST', body })
  if (r.success) { toast('Listed! Buyers can now see it.'); go('market') } else toast(r.error || 'Failed')
}

/* ---------- Marketplace (2026-standard) ---------- */
const marketFilters = { q: '', sort: 'urgency' }
function parseImages(l) {
  let imgs = []
  try { imgs = Array.isArray(l.images) ? l.images : JSON.parse(l.images || '[]') } catch { imgs = [] }
  return imgs.filter(Boolean)
}
function cropEmoji(name = '') {
  const n = name.toLowerCase()
  const map = { tomato:'🍅', pepper:'🌶️', rice:'🌾', maize:'🌽', corn:'🌽', yam:'🍠', cassava:'🥔', potato:'🥔', onion:'🧅', plantain:'🍌', banana:'🍌', mango:'🥭', orange:'🍊', pineapple:'🍍', bean:'🫘', groundnut:'🥜', okra:'🫑', cocoa:'🍫', ginger:'🫚', garlic:'🧄', watermelon:'🍉', cucumber:'🥒', cabbage:'🥬', carrot:'🥕', egg:'🥚', fish:'🐟', poultry:'🍗', wheat:'🌾', millet:'🌾', sorghum:'🌾', soy:'🫘' }
  for (const k in map) if (n.includes(k)) return map[k]
  return '🥗'
}
function listingThumb(l, big = false) {
  const imgs = parseImages(l)
  const h = big ? 'h-56' : 'h-36'
  if (imgs.length) return `<div class="${h} bg-gray-100 rounded-t-xl bg-cover bg-center" style="background-image:url('${imgs[0].replace(/'/g,'')}')"></div>`
  return `<div class="${h} bg-gradient-to-br from-brand-cream to-green-50 rounded-t-xl flex items-center justify-center text-5xl">${cropEmoji(l.crop_name)}</div>`
}
async function marketView() {
  view.innerHTML = `
  <div class="flex items-center justify-between mb-2">
    <h2 class="text-xl font-bold text-brand">Marketplace</h2>
    <span class="text-[11px] text-gray-400">Urgency-first · farm-fresh</span>
  </div>
  <div class="flex gap-2 mb-4">
    <input id="mkt-q" placeholder="Search produce, variety, seller…" class="flex-1 border rounded-lg px-3 py-2 text-sm" value="${marketFilters.q}" />
    <select id="mkt-sort" class="border rounded-lg px-2 py-2 text-sm">
      <option value="urgency">Most urgent</option>
      <option value="newest">Newest</option>
      <option value="price_low">Price ↑</option>
      <option value="price_high">Price ↓</option>
    </select>
  </div>
  <div id="market-grid" class="grid grid-cols-2 md:grid-cols-3 gap-3"><p class="text-gray-400 text-sm col-span-full">Loading…</p></div>`
  $('#mkt-sort').value = marketFilters.sort
  $('#mkt-q').oninput = (e) => { marketFilters.q = e.target.value; clearTimeout(window._mktT); window._mktT = setTimeout(loadMarket, 350) }
  $('#mkt-sort').onchange = (e) => { marketFilters.sort = e.target.value; loadMarket() }
  loadMarket()
}
async function loadMarket() {
  const grid = $('#market-grid'); if (!grid) return
  const params = new URLSearchParams({ sort: marketFilters.sort }); if (marketFilters.q) params.set('q', marketFilters.q)
  const r = await api('/api/market/listings?' + params.toString()); const list = r.data || []
  grid.innerHTML = list.length ? list.map(l => `
    <div class="bg-white rounded-xl shadow-sm overflow-hidden cursor-pointer hover:shadow-md transition" onclick="showProduct(${l.id})">
      <div class="relative">
        ${listingThumb(l)}
        ${l.boosted ? `<span class="absolute top-2 left-2 bg-brand-accent text-brand text-[10px] font-bold px-2 py-0.5 rounded-full"><i class="fas fa-bolt"></i> Featured</span>` : ''}
        <span class="absolute top-2 right-2 text-white text-[10px] px-2 py-0.5 rounded-full ${riskColor(l.spoilage_risk)}">${riskText(l.spoilage_risk)}</span>
      </div>
      <div class="p-3">
        <div class="font-semibold text-sm leading-tight line-clamp-2">${l.title || l.crop_name}</div>
        <div class="text-[11px] text-gray-500 mt-0.5">${l.state_name || ''} · Grade ${l.quality_grade}</div>
        <div class="flex items-center justify-between mt-2">
          <div class="font-bold text-brand text-sm">${naira(l.price_per_unit)}<span class="text-[10px] text-gray-400">/${l.unit}</span></div>
          ${l.seller_rating ? `<span class="text-[10px] text-amber-500"><i class="fas fa-star"></i> ${l.seller_rating}</span>` : ''}
        </div>
        <div class="text-[10px] text-gray-400 mt-1 truncate">${l.seller_business || l.seller_name}</div>
      </div>
    </div>`).join('') : `<div class="bg-white rounded-xl p-6 text-center text-gray-400 text-sm col-span-full">No listings match your search.</div>`
}

/* ---------- Product detail page ---------- */
async function showProduct(id) {
  view.innerHTML = `<p class="text-gray-400 text-sm">Loading product…</p>`
  const r = await api(`/api/market/listings/${id}`)
  if (!r.success) return toast(r.error || 'Product not found')
  const { listing: l, reviews = [], review_summary = {}, more_from_seller = [], similar = [] } = r.data
  const imgs = parseImages(l)
  const gallery = imgs.length
    ? `<div class="rounded-2xl overflow-hidden bg-gray-100 mb-2"><div class="h-64 bg-cover bg-center" style="background-image:url('${imgs[0].replace(/'/g,'')}')"></div></div>
       ${imgs.length > 1 ? `<div class="flex gap-2 mb-4 overflow-x-auto">${imgs.map(im => `<div class="w-16 h-16 rounded-lg bg-cover bg-center flex-shrink-0 border" style="background-image:url('${im.replace(/'/g,'')}')"></div>`).join('')}</div>` : ''}`
    : `<div class="h-64 bg-gradient-to-br from-brand-cream to-green-50 rounded-2xl flex items-center justify-center text-7xl mb-4">${cropEmoji(l.crop_name)}</div>`
  const canBuy = state.user && state.user.role !== 'farmer' && state.user.id !== l.seller_id
  const isSeller = state.user && state.user.id === l.seller_id
  view.innerHTML = `
  <button onclick="go('market')" class="text-brand text-sm mb-3"><i class="fas fa-arrow-left mr-1"></i>Back to market</button>
  ${gallery}
  <div class="bg-white rounded-2xl p-5 shadow mb-4">
    <div class="flex items-start justify-between">
      <div>
        <h1 class="text-xl font-bold text-brand leading-tight">${l.title || l.crop_name}</h1>
        <div class="text-xs text-gray-500 mt-1">${l.crop_name}${l.variety ? ' · ' + l.variety : ''} · Grade ${l.quality_grade}${l.organic ? ' · 🌱 Organic' : ''}</div>
      </div>
      <span class="text-white text-xs px-3 py-1 rounded-full ${riskColor(l.spoilage_risk)} whitespace-nowrap">${riskText(l.spoilage_risk)} urgency</span>
    </div>
    <div class="flex items-baseline gap-2 mt-3">
      <div class="text-2xl font-bold text-brand">${naira(l.price_per_unit)}</div>
      <div class="text-sm text-gray-400">per ${l.unit}${l.negotiable ? ' · negotiable' : ''}</div>
    </div>
    <div class="grid grid-cols-3 gap-2 mt-3 text-center text-xs">
      <div class="bg-gray-50 rounded-lg py-2"><div class="font-bold text-brand">${l.quantity_available}${l.unit}</div><div class="text-gray-400">available</div></div>
      <div class="bg-gray-50 rounded-lg py-2"><div class="font-bold text-brand">${l.min_order || 1}${l.unit}</div><div class="text-gray-400">min order</div></div>
      <div class="bg-gray-50 rounded-lg py-2"><div class="font-bold text-brand">${l.delivery_available ? 'Yes' : 'Pickup'}</div><div class="text-gray-400">delivery</div></div>
    </div>
    ${l.description ? `<div class="mt-4"><h4 class="font-semibold text-sm mb-1">Description</h4><p class="text-sm text-gray-600 whitespace-pre-line">${String(l.description).replace(/</g,'&lt;')}</p></div>` : ''}
    ${l.packaging ? `<div class="text-xs text-gray-500 mt-2"><i class="fas fa-box mr-1"></i>Packaging: ${l.packaging}</div>` : ''}
    <div class="text-[11px] text-gray-400 mt-2"><i class="fas fa-eye mr-1"></i>${l.views || 0} views · Ref ${l.public_ref || ''}</div>
    ${canBuy ? `<button onclick="buyPrompt(${l.id},${l.min_order || 1},'${l.unit}',${l.price_per_unit})" class="mt-4 w-full bg-brand text-white font-bold py-3 rounded-lg"><i class="fas fa-cart-shopping mr-1"></i>Order now</button>` : ''}
    ${isSeller ? `<button onclick="boostListing(${l.id})" class="mt-4 w-full bg-brand-accent text-brand font-bold py-3 rounded-lg"><i class="fas fa-bolt mr-1"></i>${l.boosted ? 'Boosted ✓' : 'Boost this listing'}</button>` : ''}
    ${!state.user ? `<button onclick="showAuth()" class="mt-4 w-full bg-brand text-white font-bold py-3 rounded-lg">Sign in to order</button>` : ''}
  </div>

  <!-- Seller card -->
  <div class="bg-white rounded-2xl p-4 shadow mb-4 flex items-center gap-3">
    <div class="w-12 h-12 rounded-full bg-brand text-white flex items-center justify-center font-bold text-lg">${(l.seller_business || l.seller_name || '?').charAt(0)}</div>
    <div class="flex-1">
      <div class="font-semibold text-sm">${l.seller_business || l.seller_name}</div>
      <div class="text-[11px] text-gray-500">${l.state_name || ''} ${l.seller_rating ? '· <span class="text-amber-500"><i class="fas fa-star"></i> ' + l.seller_rating + '</span>' : ''}</div>
    </div>
    ${canBuy ? `<button onclick="showReviewForm(${l.id})" class="text-brand text-xs underline">Leave review</button>` : ''}
  </div>

  ${productRow('Order other items from this seller', more_from_seller)}
  ${productRow('Similar items from other sellers', similar)}

  <!-- Reviews -->
  <div class="bg-white rounded-2xl p-4 shadow mb-4">
    <h3 class="font-bold text-brand mb-2"><i class="fas fa-comments mr-1"></i>Reviews ${review_summary && review_summary.n ? `(${review_summary.avg} ★ · ${review_summary.n})` : ''}</h3>
    ${reviews.length ? reviews.map(rv => `
      <div class="border-b last:border-0 py-2">
        <div class="text-xs font-semibold">${rv.buyer} <span class="text-amber-500">${'★'.repeat(rv.rating)}</span></div>
        ${rv.comment ? `<div class="text-xs text-gray-600 mt-0.5">${String(rv.comment).replace(/</g,'&lt;')}</div>` : ''}
        <div class="text-[10px] text-gray-400">${rv.created_at}</div>
      </div>`).join('') : `<p class="text-xs text-gray-400">No reviews yet — be the first.</p>`}
  </div>`
  window.scrollTo(0, 0)
}
function productRow(title, items) {
  if (!items || !items.length) return ''
  return `<div class="mb-4">
    <h3 class="font-bold text-brand mb-2 text-sm">${title}</h3>
    <div class="flex gap-3 overflow-x-auto pb-2">
      ${items.map(l => `
        <div class="bg-white rounded-xl shadow-sm overflow-hidden cursor-pointer w-36 flex-shrink-0" onclick="showProduct(${l.id})">
          <div class="h-24 ${parseImages(l).length ? 'bg-cover bg-center' : 'bg-gradient-to-br from-brand-cream to-green-50 flex items-center justify-center text-3xl'}" ${parseImages(l).length ? `style="background-image:url('${parseImages(l)[0].replace(/'/g,'')}')"` : ''}>${parseImages(l).length ? '' : cropEmoji(l.crop_name)}</div>
          <div class="p-2">
            <div class="text-xs font-semibold truncate">${l.title || l.crop_name}</div>
            <div class="text-xs font-bold text-brand">${naira(l.price_per_unit)}<span class="text-[9px] text-gray-400">/${l.unit}</span></div>
          </div>
        </div>`).join('')}
    </div>
  </div>`
}
async function boostListing(id) {
  const email = prompt('Email for the boost payment receipt:', state.user?.email || 'seller@agrichain.ng'); if (!email) return
  const r = await api(`/api/market/listings/${id}/boost`, { method: 'POST', body: { seller_email: email } })
  if (!r.success) return toast(r.error || 'Boost failed')
  toast(`Boosted for 7 days · fee ${naira(r.data.fee_kobo)}`)
  if (r.data.authorization_url && !r.data.demo) window.open(r.data.authorization_url, '_blank')
  showProduct(id)
}
function showReviewForm(listingId) {
  const rating = +prompt('Rate this seller 1–5:', '5'); if (!rating) return
  const comment = prompt('Your review (optional):', '') || null
  api('/api/market/reviews', { method: 'POST', body: { listing_id: listingId, buyer_id: state.user.id, rating, comment } })
    .then(r => { if (r.success) { toast('Thanks for your review!'); showProduct(listingId) } else toast(r.error || 'Failed') })
}
async function buyPrompt(listingId, minOrder, unit, pricePerUnit) {
  if (!state.user) return showAuth()
  const qty = +prompt(`Quantity to order (${unit}), min ${minOrder}:`, minOrder); if (!qty) return
  if (qty < minOrder) return toast(`Minimum order is ${minOrder}${unit}`)
  const r = await api('/api/market/orders', { method: 'POST', body: { listing_id: listingId, buyer_id: state.user.id, quantity: qty } })
  if (!r.success) return toast(r.error || 'Order failed')
  toast(`Order ${r.data.public_ref} · ${naira(r.data.total_amount)}`)
  const email = prompt('Email for payment receipt:', state.user.email || 'buyer@example.com'); if (!email) return
  const p = await api('/api/fintech/pay/init', { method: 'POST', body: { order_id: r.data.id, email } })
  if (p.success) {
    if (p.data.demo) toast('DEMO payment — Paystack live key not set')
    if (p.data.authorization_url) window.open(p.data.authorization_url, '_blank')
  } else toast(p.error || 'Payment init failed')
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
const adminState = { tab: 'overview' }
async function adminView() {
  const isAdmin = state.user && state.user.role === 'admin'
  if (!isAdmin) {
    // public insights only + prompt to sign in as admin
    view.innerHTML = `
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-xl font-bold text-brand"><i class="fas fa-chart-line mr-1"></i>Platform insights</h2>
        <button onclick="showAdminLogin()" class="text-xs bg-brand text-white rounded-full px-3 py-1"><i class="fas fa-user-shield mr-1"></i>Admin login</button>
      </div>
      <div id="ins-cards" class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5"></div>
      <div class="bg-white rounded-2xl p-4 shadow mb-4"><h3 class="font-semibold text-sm mb-2">Harvests by crop</h3><canvas id="cropChart" height="160"></canvas></div>
      <div class="bg-white rounded-2xl p-4 shadow"><h3 class="font-semibold text-sm mb-2">Avg spoilage risk by crop</h3><canvas id="riskChart" height="160"></canvas></div>`
    return renderInsightCharts()
  }
  view.innerHTML = `
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-xl font-bold text-brand"><i class="fas fa-gauge-high mr-1"></i>Admin dashboard</h2>
      <span class="text-[11px] text-white bg-brand rounded-full px-2 py-0.5">${state.user.full_name}</span>
    </div>
    <div class="flex gap-1 overflow-x-auto mb-4 pb-1" id="admin-tabs">
      ${['overview','revenue','users','harvests','listings','crops','settings'].map(t =>
        `<button data-tab="${t}" class="admin-tab whitespace-nowrap text-xs font-semibold px-3 py-1.5 rounded-full ${adminState.tab===t?'bg-brand text-white':'bg-white text-gray-600'}">${t[0].toUpperCase()+t.slice(1)}</button>`).join('')}
    </div>
    <div id="admin-body"><p class="text-gray-400 text-sm">Loading…</p></div>`
  document.querySelectorAll('.admin-tab').forEach(b => b.onclick = () => { adminState.tab = b.dataset.tab; adminView() })
  const body = $('#admin-body')
  if (adminState.tab === 'overview') return adminOverview(body)
  if (adminState.tab === 'revenue') return adminRevenue(body)
  if (adminState.tab === 'users') return adminUsers(body)
  if (adminState.tab === 'harvests') return adminHarvests(body)
  if (adminState.tab === 'listings') return adminListings(body)
  if (adminState.tab === 'crops') return adminCrops(body)
  if (adminState.tab === 'settings') return adminSettings(body)
}

async function renderInsightCharts() {
  const r = await api('/api/admin/analytics'); const d = r.data; if (!d) return
  const t = d.totals
  if ($('#ins-cards')) $('#ins-cards').innerHTML = [
    stat('Farmers', t.farmers), stat('Harvests', t.harvests),
    stat('GMV', naira(t.gmv_kobo)), stat('At-risk', t.at_risk_harvests, 'text-orange-600'),
  ].join('')
  const labels = d.by_crop.map(c => c.name)
  if ($('#cropChart')) new Chart($('#cropChart'), { type:'bar', data:{ labels, datasets:[{ label:'Harvests', data:d.by_crop.map(c=>c.count), backgroundColor:'#12664a' }] }, options:{ plugins:{legend:{display:false}} } })
  if ($('#riskChart')) new Chart($('#riskChart'), { type:'bar', data:{ labels, datasets:[{ label:'Avg risk %', data:d.by_crop.map(c=>c.avg_risk), backgroundColor:'#f5a623' }] }, options:{ plugins:{legend:{display:false}}, scales:{y:{max:100}} } })
}

async function adminOverview(body) {
  const r = await api('/api/admin/analytics'); const d = r.data; if (!d) return
  const t = d.totals
  body.innerHTML = `
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
      ${stat('Users', t.users)}${stat('Farmers', t.farmers)}${stat('Harvests', t.harvests)}${stat('Active listings', t.active_listings)}
      ${stat('Orders', t.orders)}${stat('GMV', naira(t.gmv_kobo))}${stat('At-risk', t.at_risk_harvests, 'text-orange-600')}${stat('Lost', t.lost, 'text-red-600')}
    </div>
    <div class="bg-white rounded-2xl p-4 shadow mb-4"><h3 class="font-semibold text-sm mb-2">Harvests by crop</h3><canvas id="cropChart" height="160"></canvas></div>
    <div class="bg-white rounded-2xl p-4 shadow"><h3 class="font-semibold text-sm mb-2">Avg spoilage risk by crop</h3><canvas id="riskChart" height="160"></canvas></div>`
  const labels = d.by_crop.map(c => c.name)
  new Chart($('#cropChart'), { type:'bar', data:{ labels, datasets:[{ label:'Harvests', data:d.by_crop.map(c=>c.count), backgroundColor:'#12664a' }] }, options:{ plugins:{legend:{display:false}} } })
  new Chart($('#riskChart'), { type:'bar', data:{ labels, datasets:[{ label:'Avg risk %', data:d.by_crop.map(c=>c.avg_risk), backgroundColor:'#f5a623' }] }, options:{ plugins:{legend:{display:false}}, scales:{y:{max:100}} } })
}

async function adminRevenue(body) {
  const r = await api('/api/admin/revenue'); const d = r.data; if (!d) return
  const label = { commission:'Sales commission', boost:'Listing boosts', subscription:'Subscriptions', insurance_margin:'Insurance margin', logistics_fee:'Logistics fees', listing_fee:'Listing fees' }
  body.innerHTML = `
    <div class="grid grid-cols-2 gap-3 mb-4">
      <div class="bg-brand text-white rounded-2xl p-4"><div class="text-2xl font-bold">${naira(d.collected_kobo)}</div><div class="text-xs text-green-100">Collected income</div></div>
      <div class="bg-white rounded-2xl p-4 shadow"><div class="text-2xl font-bold text-brand">${naira(d.total_kobo)}</div><div class="text-xs text-gray-500">Total accrued</div></div>
    </div>
    <div class="bg-white rounded-2xl p-4 shadow mb-4">
      <h3 class="font-semibold text-sm mb-2">Income by source</h3>
      ${(d.by_source||[]).length ? d.by_source.map(s => `
        <div class="flex justify-between items-center py-2 border-b last:border-0 text-sm">
          <div><div class="font-semibold">${label[s.source]||s.source}</div><div class="text-[11px] text-gray-400">${s.n} events</div></div>
          <div class="text-right"><div class="font-bold text-brand">${naira(s.total)}</div><div class="text-[11px] text-green-600">${naira(s.collected)} collected</div></div>
        </div>`).join('') : '<p class="text-xs text-gray-400">No revenue recorded yet.</p>'}
    </div>
    <div class="bg-white rounded-2xl p-4 shadow">
      <h3 class="font-semibold text-sm mb-2">Recent transactions</h3>
      ${(d.recent||[]).length ? d.recent.map(t => `
        <div class="flex justify-between text-xs py-1.5 border-b last:border-0">
          <div><span class="font-semibold">${label[t.source]||t.source}</span> <span class="text-gray-400">${t.notes||''}</span></div>
          <div class="text-right whitespace-nowrap"><span class="font-bold text-brand">${naira(t.amount)}</span> <span class="${t.status==='collected'?'text-green-600':'text-gray-400'}">${t.status}</span></div>
        </div>`).join('') : '<p class="text-xs text-gray-400">No transactions.</p>'}
    </div>
    <p class="text-[10px] text-gray-400 mt-3">Income routes to the platform Paystack account. Commission is deducted per completed order; boosts & subscriptions are direct charges.</p>`
}

async function adminUsers(body) {
  const r = await api('/api/admin/users'); const list = r.data || []
  body.innerHTML = `
    <div class="text-xs text-gray-500 mb-2">${list.length} users</div>
    <div class="space-y-2">${list.map(u => `
      <div class="bg-white rounded-xl p-3 shadow-sm">
        <div class="flex justify-between items-start">
          <div><div class="font-semibold text-sm">${u.full_name} <span class="text-[10px] text-gray-400">${u.phone}</span></div>
            <div class="text-[11px] text-gray-500">${u.role} · ${u.state||'—'} · ${u.subscription_tier||'free'} ${u.verified?'· ✓ verified':''}</div></div>
          <div class="flex gap-1">
            <button onclick="adminEditUser(${u.id},'${(u.full_name||'').replace(/'/g,'')}','${u.role}','${u.subscription_tier||'free'}')" class="text-brand text-xs bg-brand-cream rounded px-2 py-1">Edit</button>
            ${u.role!=='admin'?`<button onclick="adminDelUser(${u.id})" class="text-red-500 text-xs bg-red-50 rounded px-2 py-1">Del</button>`:''}
          </div>
        </div>
      </div>`).join('')}</div>`
}
async function adminEditUser(id, name, role, tier) {
  const newName = prompt('Full name:', name); if (newName === null) return
  const newRole = prompt('Role (farmer/buyer/transporter/aggregator/admin):', role) || role
  const newTier = prompt('Subscription (free/pro/enterprise):', tier) || tier
  const verified = confirm('Mark as verified? OK = yes, Cancel = leave unchanged') ? 1 : null
  const r = await api(`/api/admin/users/${id}`, { method: 'PATCH', body: { full_name: newName, role: newRole, subscription_tier: newTier, verified } })
  if (r.success) { toast('User updated'); adminView() } else toast(r.error || 'Failed')
}
async function adminDelUser(id) {
  if (!confirm('Delete this user?')) return
  const r = await api(`/api/admin/users/${id}`, { method: 'DELETE' })
  if (r.success) { toast('Deleted'); adminView() } else toast(r.error || 'Failed')
}

async function adminHarvests(body) {
  const r = await api('/api/admin/harvests'); const list = r.data || []
  body.innerHTML = `
    <div class="text-xs text-gray-500 mb-2">${list.length} harvests</div>
    <div class="space-y-2">${list.map(h => `
      <div class="bg-white rounded-xl p-3 shadow-sm">
        <div class="flex justify-between items-start">
          <div><div class="font-semibold text-sm">${h.crop_name} · ${h.quantity}${h.unit} <span class="text-[10px] text-gray-400">${h.public_ref}</span></div>
            <div class="text-[11px] text-gray-500">${h.farmer} · Grade ${h.quality_grade} · ${h.status} · <span class="${h.spoilage_risk>=55?'text-orange-600':''}">${h.spoilage_risk}% risk</span></div></div>
          <div class="flex gap-1">
            <button onclick="adminEditHarvest(${h.id},${h.quantity},'${h.quality_grade}',${h.spoilage_risk},'${h.status}')" class="text-brand text-xs bg-brand-cream rounded px-2 py-1">Edit</button>
            <button onclick="adminDelHarvest(${h.id})" class="text-red-500 text-xs bg-red-50 rounded px-2 py-1">Del</button>
          </div>
        </div>
      </div>`).join('')}</div>`
}
async function adminEditHarvest(id, qty, grade, risk, status) {
  const q = prompt('Quantity:', qty); if (q === null) return
  const g = prompt('Quality grade (A/B/C):', grade) || grade
  const rk = prompt('Spoilage risk % (0-100):', risk); 
  const st = prompt('Status (stored/listed/sold/in_transit/delivered/lost):', status) || status
  const r = await api(`/api/admin/harvests/${id}`, { method: 'PATCH', body: { quantity: +q, quality_grade: g, spoilage_risk: rk===null?null:+rk, status: st } })
  if (r.success) { toast('Harvest updated'); adminView() } else toast(r.error || 'Failed')
}
async function adminDelHarvest(id) {
  if (!confirm('Delete this harvest?')) return
  const r = await api(`/api/admin/harvests/${id}`, { method: 'DELETE' })
  if (r.success) { toast('Deleted'); adminView() } else toast(r.error || 'Failed')
}

async function adminListings(body) {
  const r = await api('/api/admin/listings'); const list = r.data || []
  body.innerHTML = `
    <div class="text-xs text-gray-500 mb-2">${list.length} listings</div>
    <div class="space-y-2">${list.map(l => `
      <div class="bg-white rounded-xl p-3 shadow-sm">
        <div class="flex justify-between items-start">
          <div><div class="font-semibold text-sm">${l.title||l.crop_name} ${l.boosted?'<i class="fas fa-bolt text-brand-accent"></i>':''}</div>
            <div class="text-[11px] text-gray-500">${l.seller} · ${naira(l.price_per_unit)}/unit · ${l.quantity_available} avail · ${l.status}</div></div>
          <div class="flex gap-1">
            <button onclick="adminEditListing(${l.id},${l.price_per_unit},${l.quantity_available},'${l.status}',${l.boosted?1:0})" class="text-brand text-xs bg-brand-cream rounded px-2 py-1">Edit</button>
            <button onclick="adminDelListing(${l.id})" class="text-red-500 text-xs bg-red-50 rounded px-2 py-1">Del</button>
          </div>
        </div>
      </div>`).join('')}</div>`
}
async function adminEditListing(id, price, qty, status, boosted) {
  const p = prompt('Price per unit (₦):', price/100); if (p === null) return
  const q = prompt('Quantity available:', qty) || qty
  const st = prompt('Status (active/paused/sold/expired):', status) || status
  const bo = confirm('Boost this listing? OK = boosted, Cancel = not') ? 1 : 0
  const r = await api(`/api/admin/listings/${id}`, { method: 'PATCH', body: { price_per_unit: Math.round(+p*100), quantity_available: +q, status: st, boosted: bo } })
  if (r.success) { toast('Listing updated'); adminView() } else toast(r.error || 'Failed')
}
async function adminDelListing(id) {
  if (!confirm('Delete this listing?')) return
  const r = await api(`/api/admin/listings/${id}`, { method: 'DELETE' })
  if (r.success) { toast('Deleted'); adminView() } else toast(r.error || 'Failed')
}

async function adminCrops(body) {
  body.innerHTML = `
    <button onclick="adminAddCrop()" class="mb-3 bg-brand text-white text-sm font-bold px-4 py-2 rounded-full"><i class="fas fa-plus mr-1"></i>Add crop</button>
    <div class="space-y-2">${state.crops.map(c => `
      <div class="bg-white rounded-xl p-3 shadow-sm flex justify-between items-center">
        <div><div class="font-semibold text-sm">${c.name} <span class="text-[10px] text-gray-400">${c.category}</span></div>
          <div class="text-[11px] text-gray-500">perish ${c.perishability}/5 · ${c.unit} · shelf ~${c.ambient_shelf_days||'?'}d</div></div>
        <button onclick="adminSetPrice(${c.id},'${c.name}')" class="text-brand text-xs bg-brand-cream rounded px-2 py-1">Set price</button>
      </div>`).join('')}</div>`
}
async function adminAddCrop() {
  const name = prompt('Crop name:'); if (!name) return
  const category = prompt('Category (vegetable/grain/tuber/fruit/legume/other):', 'vegetable') || 'vegetable'
  const perishability = +prompt('Perishability 1–5:', '3') || 3
  const unit = prompt('Unit (kg/bag/crate/tuber):', 'kg') || 'kg'
  const r = await api('/api/admin/crops', { method: 'POST', body: { name, category, perishability, unit } })
  if (r.success) { toast('Crop added'); await loadRef(); adminView() } else toast(r.error || 'Failed')
}
async function adminSetPrice(cropId, name) {
  const price = +prompt(`Market price for ${name} (₦ per unit):`); if (!price) return
  const r = await api('/api/admin/prices', { method: 'POST', body: { crop_id: cropId, price_per_unit: Math.round(price*100) } })
  if (r.success) toast('Price saved'); else toast(r.error || 'Failed')
}

async function adminSettings(body) {
  const r = await api('/api/admin/settings'); const s = r.data || {}
  const rows = [
    ['commission_pct', 'Sales commission %', 'Deducted per completed order'],
    ['boost_fee_kobo', 'Boost fee (kobo)', '7-day featured listing, 100 kobo = ₦1'],
    ['insurance_margin_pct', 'Insurance margin %', 'Platform cut on premiums'],
    ['logistics_fee_pct', 'Logistics fee %', 'Cut on delivery bookings'],
    ['sub_pro_kobo', 'Pro subscription (kobo)', 'Monthly Pro plan price'],
    ['sub_enterprise_kobo', 'Enterprise subscription (kobo)', 'Monthly Enterprise price'],
  ]
  body.innerHTML = `
    <div class="bg-white rounded-2xl p-4 shadow space-y-3">
      <h3 class="font-semibold text-sm">Revenue settings</h3>
      ${rows.map(([k, lbl, hint]) => `
        <div>
          <label class="text-xs font-semibold text-gray-600">${lbl}</label>
          <input id="set-${k}" value="${s[k] ?? ''}" class="w-full border rounded-lg px-3 py-2 text-sm" />
          <p class="text-[10px] text-gray-400">${hint}</p>
        </div>`).join('')}
      <button onclick="adminSaveSettings()" class="w-full bg-brand text-white font-bold py-2.5 rounded-lg">Save settings</button>
    </div>`
  window._settingKeys = rows.map(r => r[0])
}
async function adminSaveSettings() {
  const body = {}
  for (const k of (window._settingKeys || [])) { const el = $('#set-' + k); if (el) body[k] = el.value }
  const r = await api('/api/admin/settings', { method: 'PATCH', body })
  if (r.success) toast('Settings saved'); else toast(r.error || 'Failed')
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
Object.assign(window, {
  go, showAuth, doRegister, doLoginPrompt, showAdminLogin, doAdminLogin, doLogout, login,
  showLogForm, submitHarvest, showHarvest, showListForm, submitList,
  marketView, loadMarket, showProduct, buyPrompt, boostListing, showReviewForm,
  doTrace, showUssd, ussdSend, ussdStart,
  adminView, adminEditUser, adminDelUser, adminEditHarvest, adminDelHarvest,
  adminEditListing, adminDelListing, adminAddCrop, adminSetPrice, adminSaveSettings,
})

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
