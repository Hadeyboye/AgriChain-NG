// AgriChain NG — Service Worker (offline-first for low-bandwidth Nigeria)
const CACHE = 'agrichain-v1'
const SHELL = ['/', '/static/app.js', '/static/style.css', '/manifest.json']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  )
})

// Strategy:
// - App shell & static: cache-first (fast, works offline)
// - GET /api/ref/*: stale-while-revalidate (crops/states rarely change)
// - Other /api GET: network-first, fall back to cache
// - Writes (POST/PATCH) while offline: queued in IndexedDB by app.js
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET') return

  if (SHELL.includes(url.pathname) || url.pathname.startsWith('/static/')) {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)))
    return
  }
  if (url.pathname.startsWith('/api/ref/')) {
    e.respondWith(
      caches.open(CACHE).then(async (c) => {
        const cached = await c.match(e.request)
        const network = fetch(e.request).then((res) => { c.put(e.request, res.clone()); return res }).catch(() => cached)
        return cached || network
      }),
    )
    return
  }
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(
      fetch(e.request).then((res) => {
        const copy = res.clone()
        caches.open(CACHE).then((c) => c.put(e.request, copy))
        return res
      }).catch(() => caches.match(e.request)),
    )
  }
})
