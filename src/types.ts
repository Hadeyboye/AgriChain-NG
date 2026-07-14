// AgriChain NG — shared types & Cloudflare bindings

export type Bindings = {
  DB: D1Database
  // Secrets (set via `wrangler pages secret put`) — optional at build time.
  PAYSTACK_SECRET_KEY?: string
  AT_API_KEY?: string        // Africa's Talking
  AT_USERNAME?: string
  WEATHER_API_KEY?: string
  JWT_SECRET?: string
}

export type Role = 'farmer' | 'buyer' | 'transporter' | 'aggregator' | 'admin'
export type Lang = 'en' | 'ha' | 'yo' | 'ig' | 'pcm'

export interface Crop {
  id: number
  name: string
  category: string
  perishability: number
  ambient_shelf_days: number
  cold_shelf_days: number
  ideal_temp_min: number | null
  ideal_temp_max: number | null
  ideal_humidity_min: number | null
  ideal_humidity_max: number | null
  unit: string
}

export interface Harvest {
  id: number
  public_ref: string
  farmer_id: number
  crop_id: number
  quantity: number
  unit: string
  quality_grade: string
  harvest_date: string
  state_id: number | null
  lga: string | null
  storage_type: string
  spoilage_risk: number
  est_spoil_date: string | null
  status: string
  created_at: string
}
