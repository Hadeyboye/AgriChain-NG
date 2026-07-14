// AgriChain NG — Spoilage Risk Engine (v1, rule-based & explainable)
//
// HONEST NOTE: This is NOT a trained ML model. It is a transparent,
// agronomy-informed heuristic that produces a 0–100 risk score plus an
// explanation and recommended actions. It is designed as the v1 baseline
// that a real ML model (trained on collected harvest→outcome data) will
// later replace behind the same interface. Keeping it explainable is a
// feature: farmers and regulators can see exactly why a score was given.
//
// Inputs it reasons over:
//   - crop perishability & shelf life (from crops table)
//   - days since harvest
//   - storage type (ambient/shaded/ventilated/cold)
//   - ambient temperature & humidity vs the crop's ideal range
//   - quality grade at harvest

import type { Crop } from '../types'

export interface SpoilageInput {
  crop: Crop
  harvestDate: string           // ISO date
  storageType: 'ambient' | 'shaded' | 'ventilated' | 'cold' | string
  qualityGrade?: string         // A | B | C
  tempC?: number | null
  humidity?: number | null
  now?: Date
}

export interface SpoilageResult {
  risk: number                  // 0..100
  band: 'low' | 'moderate' | 'high' | 'critical'
  daysSinceHarvest: number
  effectiveShelfDays: number
  estSpoilDate: string
  reasons: string[]
  recommendations: string[]
}

const STORAGE_MULTIPLIER: Record<string, number> = {
  cold: 1.0,        // best — uses cold_shelf_days baseline
  ventilated: 0.55,
  shaded: 0.4,
  ambient: 0.28,    // worst — bulk of Nigerian smallholder reality
}

const GRADE_MULTIPLIER: Record<string, number> = {
  A: 1.1,
  B: 1.0,
  C: 0.8,
}

function daysBetween(a: Date, b: Date): number {
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86_400_000))
}

export function computeSpoilage(input: SpoilageInput): SpoilageResult {
  const now = input.now ?? new Date()
  const harvest = new Date(input.harvestDate)
  const daysSinceHarvest = daysBetween(harvest, now)
  const reasons: string[] = []
  const recommendations: string[] = []

  const { crop } = input
  const isCold = input.storageType === 'cold'
  // Base shelf life depends on whether cold chain is used.
  const base = isCold ? crop.cold_shelf_days : crop.ambient_shelf_days
  const storageMult = STORAGE_MULTIPLIER[input.storageType] ?? 0.28
  const gradeMult = GRADE_MULTIPLIER[input.qualityGrade ?? 'B'] ?? 1.0

  // Effective shelf life for THIS harvest.
  let effectiveShelfDays = base * (isCold ? 1 : storageMult) * gradeMult

  // Environmental penalty: how far outside ideal temp/humidity are we?
  let envPenalty = 1.0
  if (input.tempC != null && crop.ideal_temp_max != null) {
    const over = input.tempC - crop.ideal_temp_max
    if (over > 0) {
      // Q10 rule of thumb: spoilage roughly doubles per +10°C over ideal.
      envPenalty *= Math.pow(2, over / 10)
      reasons.push(`Temperature ${input.tempC}°C is ${over.toFixed(0)}°C above ideal (${crop.ideal_temp_max}°C) — accelerates decay`)
    }
  }
  if (input.humidity != null && crop.ideal_humidity_min != null && crop.ideal_humidity_max != null) {
    if (input.humidity > crop.ideal_humidity_max + 5) {
      envPenalty *= 1.2
      reasons.push(`Humidity ${input.humidity}% is high — mould/rot risk`)
    } else if (input.humidity < crop.ideal_humidity_min - 10) {
      envPenalty *= 1.1
      reasons.push(`Humidity ${input.humidity}% is low — shrivelling/moisture loss`)
    }
  }
  effectiveShelfDays = Math.max(1, effectiveShelfDays / envPenalty)

  // Risk = how far through the effective shelf life we are (with curve).
  const ratio = daysSinceHarvest / effectiveShelfDays
  // Non-linear: risk rises slowly early, fast near the end.
  let risk = Math.round(Math.min(100, Math.pow(ratio, 1.4) * 100))
  if (ratio >= 1) risk = 100

  // Perishability nudge for very perishable crops early on.
  if (crop.perishability >= 4 && !isCold) {
    risk = Math.min(100, risk + 8)
    reasons.push(`${crop.name} is highly perishable (level ${crop.perishability}/5) without cold storage`)
  }

  const estSpoil = new Date(harvest.getTime() + effectiveShelfDays * 86_400_000)
  const band: SpoilageResult['band'] =
    risk >= 80 ? 'critical' : risk >= 55 ? 'high' : risk >= 30 ? 'moderate' : 'low'

  // Recommendations
  reasons.unshift(`${daysSinceHarvest} day(s) since harvest; effective shelf life ≈ ${effectiveShelfDays.toFixed(0)} days (${input.storageType} storage)`)
  if (band === 'critical' || band === 'high') {
    recommendations.push('List and sell within 24–48 hours to avoid loss')
    recommendations.push('Prioritise nearest buyers to cut transit time')
    if (!isCold && crop.perishability >= 3) recommendations.push('Move to cold/ventilated storage immediately if available')
  } else if (band === 'moderate') {
    recommendations.push('List on marketplace now while quality is good')
    recommendations.push('Consider aggregating with nearby farmers for bulk buyers')
  } else {
    recommendations.push('Stable for now — monitor and list when price is favourable')
  }

  return {
    risk,
    band,
    daysSinceHarvest,
    effectiveShelfDays: Math.round(effectiveShelfDays),
    estSpoilDate: estSpoil.toISOString().slice(0, 10),
    reasons,
    recommendations,
  }
}
