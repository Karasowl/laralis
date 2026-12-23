import { calculateVariableCost } from '@/lib/calc/variable'
import { listConvexDocumentsByClinic, listConvexTable } from '@/lib/convex/server'

type ImportedRecord = Record<string, any>

export interface TreatmentCosts {
  fixedPerMinuteCents: number
  variableCostCents: number
  hasRecipe: boolean
}

export function calculateFixedCostPerMinute(
  timeSettings: ImportedRecord | null | undefined,
  fixedCosts: ImportedRecord[],
  assets: ImportedRecord[]
) {
  const fixedSum = fixedCosts.reduce((sum, row) => sum + (Number(row.amount_cents) || 0), 0)
  const depreciation = assets.reduce((sum, asset) => {
    const months = Number(asset.depreciation_months) || 1
    return sum + Math.round((Number(asset.purchase_price_cents) || 0) / months)
  }, 0)
  const workDays = Number(timeSettings?.work_days || 0)
  const hoursPerDay = Number(timeSettings?.hours_per_day || 0)
  const rawRealPct = Number(timeSettings?.real_pct || 0)
  const realPct = rawRealPct > 1 ? rawRealPct / 100 : rawRealPct
  const effectiveMinutes = Math.round(workDays * hoursPerDay * 60 * Math.max(0, Math.min(1, realPct)))
  const totalFixed = fixedSum + depreciation
  return effectiveMinutes > 0 && totalFixed > 0 ? Math.round(totalFixed / effectiveMinutes) : 0
}

/** Materials one treatment uses today, from the recipe. Same math the service catalog shows */
export function calculateRecipeCostCents(recipe: ImportedRecord[], supplies: ImportedRecord[]): number {
  const suppliesById = new Map(
    supplies.flatMap((supply) =>
      [supply.id, supply.legacyId].filter(Boolean).map((id) => [String(id), supply] as const)
    )
  )

  return calculateVariableCost(
    recipe.flatMap((row) => {
      const supply = suppliesById.get(String(row.supply_id))
      const quantity = Number(row.qty) || 0
      const portions = Number(supply?.portions) || 0
      if (!supply || quantity <= 0 || portions <= 0) return []
      return [
        {
          supplyId: String(row.supply_id),
          name: String(supply.name ?? ''),
          quantity,
          unitCostCents: (Number(supply.price_cents) || 0) / portions,
        },
      ]
    })
  )
}

/**
 * What a treatment costs the clinic today. It is read here and not taken from the browser,
 * where a tab left open since yesterday still holds yesterday's costs.
 */
export async function loadTreatmentCosts(clinicId: string, serviceId: string): Promise<TreatmentCosts> {
  const [timeRows, fixedCosts, assets, serviceSupplies, supplies] = (await Promise.all([
    listConvexDocumentsByClinic('settings_time', clinicId),
    listConvexDocumentsByClinic('fixed_costs', clinicId),
    listConvexDocumentsByClinic('assets', clinicId),
    listConvexTable('service_supplies', 5000),
    listConvexDocumentsByClinic('supplies', clinicId),
  ])) as ImportedRecord[][]
  const recipe = serviceSupplies.filter((row) => row.service_id === serviceId)

  return {
    fixedPerMinuteCents: calculateFixedCostPerMinute(timeRows[0], fixedCosts, assets),
    variableCostCents: calculateRecipeCostCents(recipe, supplies),
    hasRecipe: recipe.length > 0,
  }
}

/** Record of the numbers a treatment was saved with. Both spellings are in the stored history */
export function buildCostSnapshot({
  costs,
  minutes,
  marginPct,
  priceCents,
}: {
  costs: Pick<TreatmentCosts, 'fixedPerMinuteCents' | 'variableCostCents'>
  minutes: number
  marginPct: number
  priceCents: number
}) {
  const fixedCostCents = Math.round(costs.fixedPerMinuteCents * minutes)

  return {
    fixedPerMinuteCents: costs.fixedPerMinuteCents,
    minutes,
    variableCostCents: costs.variableCostCents,
    marginPct,
    priceCents,
    tariffVersion: 1,
    fixed_cost_cents: fixedCostCents,
    variable_cost_cents: costs.variableCostCents,
    total_cost_cents: fixedCostCents + costs.variableCostCents,
    price_cents: priceCents,
    tariff_version: 1,
  }
}
