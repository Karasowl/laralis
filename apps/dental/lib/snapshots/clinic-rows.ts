/**
 * Which rows belong to a clinic, and how to read them.
 *
 * Backups, restore, reset, import and deletion all start from this one list, so a table can
 * no longer be in one of them and missing in another. Convex has no foreign keys or
 * cascades: a table that is not here is left behind when its clinic is deleted.
 */
import { MIRRORED_TABLE_NAMES } from '@/convex/mirroredTables'
import { decodeConvexValue, listConvexDocumentsByClinic, listConvexTable } from '@/lib/convex/server'
import type { Row } from './row-batch'

export type StoredRow = Row & { id: string }
export type ClinicRows = Record<string, StoredRow[]>

// Rows of the workspace, of a person or of the whole system. None of them carries a clinic_id.
const NOT_FROM_A_CLINIC = new Set<string>([
  'workspaces',
  'clinics',
  'workspace_users',
  'workspace_members',
  'custom_role_templates',
  'user_settings',
  'verification_codes',
  'role_permissions',
  'organizations',
  'supabase_auth_users',
  'storage_objects',
])

/** Tables whose rows belong to a clinic through another row. Parents go before their children. */
export const CHILD_TABLES: ReadonlyArray<{ table: string; parents: ReadonlyArray<{ table: string; column: string }> }> = [
  {
    table: 'service_supplies',
    parents: [
      { table: 'services', column: 'service_id' },
      { table: 'supplies', column: 'supply_id' },
    ],
  },
  { table: 'marketing_campaign_status_history', parents: [{ table: 'marketing_campaigns', column: 'campaign_id' }] },
  { table: 'inbox_messages', parents: [{ table: 'inbox_conversations', column: 'conversation_id' }] },
  { table: 'chat_messages', parents: [{ table: 'chat_sessions', column: 'session_id' }] },
  { table: 'ai_chat_messages', parents: [{ table: 'ai_chat_sessions', column: 'session_id' }] },
  { table: 'ai_feedback', parents: [{ table: 'chat_messages', column: 'message_id' }] },
  { table: 'prescription_items', parents: [{ table: 'prescriptions', column: 'prescription_id' }] },
  { table: 'quote_items', parents: [{ table: 'quotes', column: 'quote_id' }] },
]

const CHILD_TABLE_NAMES = new Set(CHILD_TABLES.map((child) => child.table))

/** Every table with rows of a clinic, parents first. */
export const CLINIC_TABLES: readonly string[] = [
  ...MIRRORED_TABLE_NAMES.filter((table) => !NOT_FROM_A_CLINIC.has(table) && !CHILD_TABLE_NAMES.has(table)),
  ...CHILD_TABLES.map((child) => child.table),
]

const READ_LIMIT = 10_000
// A read without pages stops at one of these without saying so.
const SILENT_LIMITS = [READ_LIMIT, 8_192]

const CONVEX_FIELDS = new Set([
  '_id',
  '_creationTime',
  'legacyId',
  'legacyTable',
  'convex_created_at',
  'convex_updated_at',
  'convex_snapshot_source',
])

/** The row as the app sees it: without Convex bookkeeping and with its JSON keys decoded. */
export function toStoredRow(document: Row): StoredRow {
  const row = Object.fromEntries(Object.entries(document).filter(([key]) => !CONVEX_FIELDS.has(key)))
  return { ...(decodeConvexValue(row) as Row), id: String(document.id ?? document.legacyId) }
}

function assertComplete(table: string, documents: Row[]) {
  if (SILENT_LIMITS.includes(documents.length)) {
    throw new Error(`Too many rows in ${table} to read all of them safely`)
  }
}

/** Reads the rows of one clinic. Fails if any table cannot be read completely. */
export async function readClinicRows(
  clinicId: string,
  tables: readonly string[] = CLINIC_TABLES
): Promise<ClinicRows> {
  const wanted = new Set(tables)
  const needed = new Set(tables)
  // Walk from the last child so the parents of a parent are included too.
  for (const child of [...CHILD_TABLES].reverse()) {
    if (needed.has(child.table)) child.parents.forEach((parent) => needed.add(parent.table))
  }

  const rows: ClinicRows = {}
  await Promise.all(
    Array.from(needed).map(async (table) => {
      const documents = (await listConvexDocumentsByClinic(table, clinicId, READ_LIMIT)) as Row[]
      assertComplete(table, documents)
      rows[table] = documents.map(toStoredRow)
    })
  )

  const childDocuments = new Map(
    await Promise.all(
      CHILD_TABLES.filter((child) => needed.has(child.table)).map(async (child) => {
        const documents = (await listConvexTable(child.table, READ_LIMIT)) as Row[]
        assertComplete(child.table, documents)
        return [child.table, documents] as const
      })
    )
  )

  for (const { table, parents } of CHILD_TABLES) {
    const documents = childDocuments.get(table)
    if (!documents) continue
    const known = new Set(rows[table].map((row) => row.id))
    const parentIds = parents.map(({ table: parent, column }) => ({
      column,
      ids: new Set(rows[parent].map((row) => row.id)),
    }))
    for (const document of documents) {
      const row = toStoredRow(document)
      if (known.has(row.id)) continue
      if (parentIds.some(({ column, ids }) => ids.has(String(row[column])))) rows[table].push(row)
    }
  }

  return Object.fromEntries(
    [...CLINIC_TABLES].filter((table) => wanted.has(table)).map((table) => [table, rows[table]])
  )
}

/** Looks up a row as it was when the clinic was read. Used to undo changes. */
export function rowFinder(rows: ClinicRows) {
  const byTable = new Map(
    Object.entries(rows).map(([table, list]) => [table, new Map(list.map((row) => [row.id, row]))])
  )
  return (table: string, id: string) => byTable.get(table)?.get(id)
}
