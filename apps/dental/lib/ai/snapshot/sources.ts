/**
 * Rows that several calculations need together.
 *
 * SECURITY: every read is limited to the clinic of the loader.
 */
import { outsideLines } from '@/lib/calc/outside-lines'
import { listConvexTable } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import type { ClinicDataLoader } from '../data-tools'
import type { Row } from './rows'
import type { CostInputs } from './service-costs'

/** Newest row first: a clinic can keep older versions of its schedule */
const newest = (rows: Row[]): Row | null =>
  [...rows].sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')))[0] ?? null

export async function loadCostInputs(loader: ClinicDataLoader): Promise<CostInputs> {
  const [timeSettings, fixedCosts, assets] = await Promise.all([
    loader.rows('settings_time'),
    loader.rows('fixed_costs'),
    loader.rows('assets'),
  ])
  return { timeSettings: newest(timeSettings), fixedCosts, assets }
}

/** Recipes have no reliable clinic column, so they are matched by the services of the clinic */
export async function loadRecipes(services: Row[]): Promise<Row[]> {
  const ids = services.map((service) => String(service.id))
  if (ids.length === 0) return []
  if (shouldReturnConvexData('services')) {
    const known = new Set(ids)
    return ((await listConvexTable('service_supplies')) as Row[]).filter((row) => known.has(String(row.service_id)))
  }
  const { data, error } = await supabaseAdmin.from('service_supplies').select('service_id, supply_id, qty').in('service_id', ids)
  if (error) throw new Error(`Failed to read service_supplies: ${error.message}`)
  return data ?? []
}

/** Lab and specialists of every treatment, for the profit. It needs all of their dates */
export async function loadOutside(loader: ClinicDataLoader, treatments: Row[], expenses: Row[]) {
  const [services, supplies] = await Promise.all([loader.rows('services'), loader.rows('supplies')])
  return outsideLines({ treatments, expenses, supplies, recipes: await loadRecipes(services) })
}

export async function loadPriceRows(loader: ClinicDataLoader) {
  const [costs, services, supplies] = await Promise.all([
    loadCostInputs(loader),
    loader.rows('services'),
    loader.rows('supplies'),
  ])
  return { ...costs, services, supplies, recipes: await loadRecipes(services) }
}

/** The shared categories plus the clinic's own, never those of another clinic */
export async function loadCategories(clinicId: string): Promise<Row[]> {
  let rows: Row[]
  if (shouldReturnConvexData('categories')) {
    rows = (await listConvexTable('categories')) as Row[]
  } else {
    const { data, error } = await supabaseAdmin.from('categories').select('*').or(`clinic_id.is.null,clinic_id.eq.${clinicId}`)
    if (error) throw new Error(`Failed to read categories: ${error.message}`)
    rows = data ?? []
  }
  return rows.filter((row) => !row.clinic_id || row.clinic_id === clinicId)
}
