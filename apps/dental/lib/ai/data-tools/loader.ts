/**
 * Loads clinic rows for Lara's data tools.
 *
 * SECURITY: the clinic comes from the authenticated request, never from the model, and
 * is enforced twice: in the backend query and again on every returned row.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  decodeConvexValue,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexTable,
} from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import type { Permission } from '@/lib/permissions'
import { resolveAcquisitionType } from '@/lib/patients/acquisition'
import { loadCostInputs, loadRecipes } from '../snapshot/sources'
import { DATA_CATALOG, isHiddenField, type DataRow, type DataTableName } from './catalog'
import {
  FINANCE_FIELDS,
  withConversion,
  withDepreciation,
  withoutFinances,
  withServiceCosts,
  withShareNames,
  withStockStatus,
  withTreatmentMoney,
  withVisits,
} from './computed'
import { clinicToday, isEmpty } from './values'

// Upper bound of the Convex listByClinic query
export const SOURCE_ROW_CAP = 10_000
const SUPABASE_PAGE = 1000

const CONVEX_META_FIELDS = new Set([
  '_id',
  '_creationTime',
  'legacyId',
  'legacyTable',
  'convex_created_at',
  'convex_updated_at',
  'convex_snapshot_source',
])

export interface LoadedTable {
  rows: DataRow[]
  /** Every column a query may use on this table */
  available: Set<string>
  /** The source hit its row cap: totals may be incomplete */
  truncated: boolean
}

export interface ClinicDataLoaderOptions {
  clinicId: string
  supabase?: SupabaseClient
  can: (permission: Permission) => Promise<boolean>
}

export class ClinicDataLoader {
  private raw = new Map<DataTableName, Promise<{ rows: DataRow[]; truncated: boolean }>>()
  private loaded = new Map<DataTableName, Promise<LoadedTable>>()
  private permissions = new Map<Permission, Promise<boolean>>()
  private labels?: Promise<DataRow[]>

  constructor(private options: ClinicDataLoaderOptions) {}

  get clinicId(): string {
    return this.options.clinicId
  }

  can(permission: Permission): Promise<boolean> {
    let check = this.permissions.get(permission)
    if (!check) {
      check = this.options.can(permission)
      this.permissions.set(permission, check)
    }
    return check
  }

  canRead(table: DataTableName): Promise<boolean> {
    return this.can(DATA_CATALOG[table].permission)
  }

  /**
   * Rows for the calculations of the server, without the person's permission: a price needs the
   * fixed costs even when only the result is shown. Never hand them to the model as they are.
   */
  async rows(table: DataTableName): Promise<DataRow[]> {
    return (await this.loadRaw(table)).rows
  }

  async clinic(): Promise<{ id: string; name: string; currency: string; locale: string }> {
    const { clinicId, supabase } = this.options
    let row: DataRow | null
    if (shouldReturnConvexData('clinics')) {
      row = (await getConvexDocumentByLegacyId('clinics', clinicId)) as DataRow | null
    } else {
      if (!supabase) throw new Error('No data backend available for Lara data tools')
      row = (await supabase.from('clinics').select('name, currency, locale').eq('id', clinicId).maybeSingle()).data
    }
    return {
      id: clinicId,
      name: String(row?.name ?? ''),
      currency: String(row?.currency || 'MXN'),
      locale: String(row?.locale || 'es-MX'),
    }
  }

  load(table: DataTableName): Promise<LoadedTable> {
    let pending = this.loaded.get(table)
    if (!pending) {
      pending = this.enrich(table)
      this.loaded.set(table, pending)
    }
    return pending
  }

  private loadRaw(table: DataTableName) {
    let pending = this.raw.get(table)
    if (!pending) {
      pending = this.fetchRaw(table)
      this.raw.set(table, pending)
    }
    return pending
  }

  private async fetchRaw(table: DataTableName) {
    const { clinicId, supabase } = this.options
    let source: DataRow[]

    if (shouldReturnConvexData(table)) {
      source = (await listConvexDocumentsByClinic(table, clinicId, SOURCE_ROW_CAP)) as DataRow[]
    } else {
      if (!supabase) throw new Error('No data backend available for Lara data tools')
      source = []
      while (source.length < SOURCE_ROW_CAP) {
        const { data, error } = await supabase
          .from(table)
          .select('*')
          .eq('clinic_id', clinicId)
          .order('id', { ascending: true })
          .range(source.length, source.length + SUPABASE_PAGE - 1)
        if (error) throw new Error(`Failed to read ${table}: ${error.message}`)
        source.push(...((data ?? []) as DataRow[]))
        if (!data || data.length < SUPABASE_PAGE) break
      }
    }

    const rows = source.filter((row) => row.clinic_id === clinicId).map((row) => cleanRow(row, table))
    return { rows, truncated: source.length >= SOURCE_ROW_CAP }
  }

  /** Categories of the clinic plus the shared ones, reduced to a label */
  private loadLabels(): Promise<DataRow[]> {
    this.labels ??= this.fetchLabels()
    return this.labels
  }

  private async fetchLabels(): Promise<DataRow[]> {
    const { clinicId, supabase } = this.options
    let source: DataRow[]
    if (shouldReturnConvexData('categories')) {
      source = (await listConvexTable('categories', SOURCE_ROW_CAP)) as DataRow[]
    } else {
      if (!supabase) return []
      const { data, error } = await supabase
        .from('categories')
        .select('id, clinic_id, name, display_name')
        .or(`clinic_id.is.null,clinic_id.eq.${clinicId}`)
      if (error) throw new Error(`Failed to read categories: ${error.message}`)
      source = (data ?? []) as DataRow[]
    }
    return source
      .filter((row) => isEmpty(row.clinic_id) || row.clinic_id === clinicId)
      .map((row) => ({ id: row.id ?? row.legacyId, label: row.display_name || row.name }))
  }

  /** Adds what the screens calculate, and takes away what this person may not see */
  private async withComputed(table: DataTableName, rows: DataRow[]): Promise<DataRow[]> {
    if (table === 'treatments') {
      const priced = rows.map(withTreatmentMoney)
      return (await this.can('financial_reports.view')) ? priced : priced.map(withoutFinances)
    }
    if (table === 'assets') return rows.map(withDepreciation)
    if (table === 'supplies') return rows.map(withStockStatus)
    if (table === 'expenses' && (await this.canRead('marketing_campaigns'))) return withShareNames(rows, await this.rows('marketing_campaigns'))
    if (table === 'patients' && (await this.canRead('treatments'))) return withVisits(rows, await this.rows('treatments'), clinicToday())
    if (table === 'leads' && (await this.canRead('patients')) && (await this.canRead('treatments'))) {
      return withConversion(rows, await this.rows('patients'), await this.rows('treatments'), clinicToday())
    }
    if (table === 'services') {
      const [costs, supplies, recipes] = await Promise.all([loadCostInputs(this), this.rows('supplies'), loadRecipes(rows)])
      return withServiceCosts(rows, { ...costs, supplies, recipes })
    }
    return rows
  }

  private async enrich(table: DataTableName): Promise<LoadedTable> {
    const { rows: rawRows, truncated } = await this.loadRaw(table)
    const spec = DATA_CATALOG[table]
    const rows = (await this.withComputed(table, rawRows)).map((row) => ({ ...row }))
    const available = new Set(spec.fields)
    if (table === 'treatments' && !(await this.can('financial_reports.view'))) {
      FINANCE_FIELDS.forEach((field) => available.delete(field))
    }
    rows.forEach((row) => Object.keys(row).forEach((field) => available.add(field)))

    for (const join of spec.joins ?? []) {
      // Joined labels obey the permission of the table they come from
      if (join.table !== 'categories' && !(await this.canRead(join.table))) {
        Object.keys(join.copy).forEach((field) => {
          available.delete(field)
          rows.forEach((row) => delete row[field])
        })
        continue
      }

      const joined =
        join.table === 'categories' || join.table === table ? null : await this.load(join.table)
      const target =
        join.table === 'categories' ? await this.loadLabels() : joined ? joined.rows : rawRows
      // A label the user may not see is removed, so it never looks like missing data
      const copy = Object.entries(join.copy).filter(([field, sourceField]) => {
        if (!joined || joined.available.has(sourceField)) return true
        available.delete(field)
        return false
      })
      const byId = new Map(target.map((row) => [String(row.id), row]))
      for (const row of rows) {
        const match = isEmpty(row[join.key]) ? undefined : byId.get(String(row[join.key]))
        for (const [field, sourceField] of copy) {
          const value = match?.[sourceField]
          // Some tables also store a plain text label: keep it when there is no match
          if (!isEmpty(value)) row[field] = value
        }
      }
    }

    return { rows, available, truncated }
  }
}

function cleanRow(row: DataRow, table: DataTableName): DataRow {
  const clean: DataRow = {}
  for (const [field, value] of Object.entries(row)) {
    if (CONVEX_META_FIELDS.has(field) || isHiddenField(field)) continue
    clean[field] = value
  }
  const decoded = decodeConvexValue(clean) as DataRow
  if (isEmpty(decoded.id) && !isEmpty(row.legacyId)) decoded.id = row.legacyId
  if (table === 'patients') {
    decoded.full_name = [decoded.first_name, decoded.last_name].filter(Boolean).join(' ')
    decoded.acquisition_type = resolveAcquisitionType(decoded)
  }
  return decoded
}
