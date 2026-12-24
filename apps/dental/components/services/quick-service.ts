import { z } from 'zod'
import { recipeCostCents } from '@/components/pricing/service-price'
import { calculateTariff } from '@/lib/calc/tarifa'
import { pesosToCents } from '@/lib/money'

export interface CatalogSupply {
  id: string
  name: string
  price_cents: number
  portions: number
}

/** Multiples that the price can be rounded to, in pesos */
export const ROUNDINGS = [1, 10, 50, 100]

/** Numbers stay as they were typed, so a half written one never changes under the cursor. */
export interface ServiceBasics {
  name: string
  minutes: string
  markup: string
}

export interface QuickService {
  basics: ServiceBasics
  /** What was typed for each supply of the recipe, by the id of the supply */
  quantities: Record<string, string>
  /** The price goes to the nearest multiple of these pesos */
  roundTo: number
}

const isBetween = (typed: string, min: number, max: number) =>
  typed.trim() !== '' && Number(typed) >= min && Number(typed) <= max

// Same limits as the API. The messages are translation keys.
export const basicsSchema = z.object({
  name: z.string().trim().min(1, 'services.errors.name').max(200, 'services.errors.name_long'),
  minutes: z
    .string()
    .refine((typed) => isBetween(typed, 1, 24 * 60) && Number.isInteger(Number(typed)), 'services.errors.minutes'),
  markup: z.string().refine((typed) => isBetween(typed, 0, 999.99), 'services.errors.margin'),
})

export const isQuantity = (typed: string) => isBetween(typed, 0.0001, 99_999_999.99)

/** Accents, capital letters and repeated spaces make no difference for the person who searches. */
export const foldText = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

const positiveOrZero = (typed: string): number => {
  const value = Number(typed)
  return Number.isFinite(value) ? Math.max(0, value) : 0
}

/** What the service costs and what will be charged for it, with what is typed so far. */
export function serviceFigures({ basics, quantities, roundTo }: QuickService, supplies: CatalogSupply[], perMinuteCents: number) {
  const recipe = supplies.map((supply) => ({ qty: quantities[supply.id], supply }))
  const tariff = calculateTariff({
    durationMinutes: positiveOrZero(basics.minutes),
    fixedPerMinuteCents: perMinuteCents,
    variableCostCents: recipeCostCents(recipe),
    marginPercentage: positiveOrZero(basics.markup) / 100,
    roundingStepCents: pesosToCents(roundTo),
  })
  return {
    fixedCostCents: tariff.fixedCostCents,
    variableCostCents: tariff.variableCostCents,
    costCents: tariff.baseCostCents,
    priceCents: tariff.roundedPriceCents ?? tariff.finalPriceCents,
  }
}

export type ServiceFigures = ReturnType<typeof serviceFigures>

/** The price and the markup go as the person saw them, because the API does not work them out again. */
export function servicePayload({ basics, quantities }: QuickService, priceCents: number) {
  return {
    name: basics.name.trim(),
    est_minutes: Number(basics.minutes),
    margin_pct: Number(basics.markup),
    original_price_cents: priceCents,
    supplies: Object.entries(quantities).map(([supply_id, quantity]) => ({ supply_id, qty: Number(quantity) })),
  }
}
