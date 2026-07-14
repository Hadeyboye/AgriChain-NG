import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import type { Bindings } from './types'
import { ok } from './lib/util'

import auth from './routes/auth'
import harvests from './routes/harvests'
import market from './routes/marketplace'
import logistics from './routes/logistics'
import trace from './routes/trace'
import fintech from './routes/fintech'
import ussd from './routes/ussd'
import admin from './routes/admin'
import reference from './routes/reference'
import { openapi } from './openapi'
// Import PWA shell assets as raw strings (bundled by Vite).
// Static /static/* files are served by Cloudflare Pages directly; everything
// else routes to this Worker, so we serve the shell + manifest + SW here.
import shellHtml from './shell.html?raw'
import manifestJson from './manifest.json?raw'
import swJs from './sw.js?raw'

const app = new Hono<{ Bindings: Bindings }>()

app.use('*', logger())
app.use('/api/*', cors())

// Health
app.get('/api/health', (c) =>
  c.json(ok({ service: 'AgriChain NG', status: 'ok', time: new Date().toISOString() })),
)

// API routes
app.route('/api/auth', auth)
app.route('/api/harvests', harvests)
app.route('/api/market', market)
app.route('/api/logistics', logistics)
app.route('/api/trace', trace)
app.route('/api/fintech', fintech)
app.route('/api/admin', admin)
app.route('/api/ref', reference)

// USSD gateway (Africa's Talking) — form-encoded, text response
app.route('/ussd', ussd)

// OpenAPI JSON
app.get('/api/openapi.json', (c) => c.json(openapi))

// PWA assets served by the Worker (Pages only serves /static/* directly)
app.get('/manifest.json', (c) => c.body(manifestJson, 200, { 'Content-Type': 'application/json' }))
app.get('/sw.js', (c) => c.body(swJs, 200, { 'Content-Type': 'application/javascript' }))

// SPA shell — serve for root and any non-API/non-static path (client-side routing)
app.get('*', (c) => {
  const path = new URL(c.req.url).pathname
  if (path.startsWith('/api/') || path.startsWith('/static/') || path.startsWith('/ussd')) {
    return c.notFound()
  }
  return c.html(shellHtml)
})

export default app
