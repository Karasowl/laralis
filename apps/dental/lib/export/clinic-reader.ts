/**
 * Reads the rows of one clinic from the active data backend, for full clinic exports.
 *
 * A failed read throws: an export that silently misses data is worse than no export.
 */

import {
  decodeConvexValue,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexDocumentsByWorkspace,
  listConvexTable,
} from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { supabaseAdmin } from '@/lib/supabaseAdmin'

export type ExportRow = Record<string, unknown> & {
  id?: string
  name?: string | null
  first_name?: string | null
  last_name?: string | null
  workspace_id?: string | null
  clinic_id?: string | null
  campaign_id?: string | null
  source_id?: string | null
  patient_id?: string | null
  service_id?: string | null
  category_id?: string | null
}

const CONVEX_META_FIELDS = new Set([
  '_id',
  '_creationTime',
  'legacyId',
  'legacyTable',
  'convex_created_at',
  'convex_updated_at',
  'convex_snapshot_source',
])

// Upper bound of the Convex list queries and page size of the Supabase ones
const CONVEX_ROW_CAP = 10_000
const SUPABASE_PAGE = 1000

// Credentials never leave in a file meant to be handed to an external AI
const SECRET_FIELD = /token|secret|password|^p256dh$|^auth$|^auth_key$|^keys$|^subscription$|^endpoint$/i

export function withoutSecrets<T extends Record<string, unknown>>(row: T): T {
  return Object.fromEntries(Object.entries(row).filter(([field]) => !SECRET_FIELD.test(field))) as T
}

function fromConvex(row: Record<string, unknown>): ExportRow {
  const clean: Record<string, unknown> = {}
  for (const [field, value] of Object.entries(row)) {
    if (!CONVEX_META_FIELDS.has(field)) clean[field] = value
  }
  const decoded = decodeConvexValue(clean) as ExportRow
  if (!decoded.id && row.legacyId) decoded.id = String(row.legacyId)
  return decoded
}

type SelectFilter = { column: string; values: string[] } | { or: string }

type DynamicQuery = PromiseLike<{ data: ExportRow[] | null; error: { code?: string; message?: string } | null }> & {
  in(column: string, values: string[]): DynamicQuery
  or(filter: string): DynamicQuery
  range(from: number, to: number): DynamicQuery
}

export class ClinicReader {
  readonly warnings: string[] = []
  private convex = shouldReturnConvexData('export')

  constructor(private clinicId: string) {}

  async clinic(): Promise<ExportRow | null> {
    if (this.convex) {
      const row = await getConvexDocumentByLegacyId('clinics', this.clinicId)
      return row ? fromConvex(row as Record<string, unknown>) : null
    }
    return (await this.select('clinics', { column: 'id', values: [this.clinicId] }))[0] ?? null
  }

  async byClinic(table: string): Promise<ExportRow[]> {
    if (!this.convex) return this.select(table, { column: 'clinic_id', values: [this.clinicId] })
    const rows = this.checked(table, await listConvexDocumentsByClinic(table, this.clinicId, CONVEX_ROW_CAP))
    return rows.filter((row) => row.clinic_id === this.clinicId)
  }

  /** Rows of the clinic plus the shared ones, which have no clinic */
  async byClinicOrShared(table: string): Promise<ExportRow[]> {
    if (!this.convex) return this.select(table, { or: `clinic_id.eq.${this.clinicId},clinic_id.is.null` })
    const rows = this.checked(table, await listConvexTable(table, CONVEX_ROW_CAP))
    return rows.filter((row) => !row.clinic_id || row.clinic_id === this.clinicId)
  }

  async byWorkspace(table: string, workspaceId?: string | null): Promise<ExportRow[]> {
    if (!workspaceId) return []
    if (!this.convex) return this.select(table, { column: 'workspace_id', values: [workspaceId] })
    const rows = this.checked(table, await listConvexDocumentsByWorkspace(table, workspaceId, CONVEX_ROW_CAP))
    return rows.filter((row) => row.workspace_id === workspaceId)
  }

  /** Child rows, for tables that only point to their parent */
  async byParent(table: string, column: string, parents: ExportRow[]): Promise<ExportRow[]> {
    const ids = new Set(parents.map((row) => row.id).filter((id): id is string => Boolean(id)))
    if (ids.size === 0) return []
    if (!this.convex) return this.select(table, { column, values: Array.from(ids) })
    const rows = this.checked(table, await listConvexTable(table, CONVEX_ROW_CAP))
    return rows.filter((row) => ids.has(String(row[column])))
  }

  private checked(table: string, rows: unknown): ExportRow[] {
    const list = rows as Record<string, unknown>[]
    if (list.length >= CONVEX_ROW_CAP) {
      this.warnings.push(`${table}: reached the ${CONVEX_ROW_CAP} row limit, some records may be missing`)
    }
    return list.map(fromConvex)
  }

  private async select(table: string, filter: SelectFilter): Promise<ExportRow[]> {
    const rows: ExportRow[] = []
    const chunks =
      'or' in filter
        ? [null]
        : Array.from({ length: Math.ceil(filter.values.length / 200) }, (_, i) =>
            filter.values.slice(i * 200, (i + 1) * 200)
          )

    for (const chunk of chunks) {
      for (let from = 0; ; from += SUPABASE_PAGE) {
        const base = supabaseAdmin.from(table).select('*') as unknown as DynamicQuery
        const scoped = 'or' in filter ? base.or(filter.or) : base.in(filter.column, chunk ?? [])
        const { data, error } = await scoped.range(from, from + SUPABASE_PAGE - 1)
        if (error) {
          if (isMissingTableOrColumn(error)) return []
          throw new Error(`Failed to read ${table}: ${error.message}`)
        }
        rows.push(...(data ?? []))
        if (!data || data.length < SUPABASE_PAGE) break
      }
    }
    return rows
  }
}

function isMissingTableOrColumn(error: { code?: string; message?: string }) {
  const message = error.message || ''
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /Could not find the (table|.* column)/i.test(message) ||
    /relation .* does not exist/i.test(message)
  )
}
