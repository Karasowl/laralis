import {
  decodeConvexValue,
  getLegacyIdForTable,
  listConvexTable,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'

const TABLE = 'user_settings'

async function findRow(userId: string, key: string) {
  const rows = (await listConvexTable(TABLE, 10_000)) as Array<Record<string, unknown>>
  return rows.find((row) => String(row.user_id) === userId && row.key === key)
}

/** Something the person configured for themselves, or undefined. */
export async function readUserSetting(userId: string, key: string): Promise<Record<string, unknown> | undefined> {
  const value = decodeConvexValue((await findRow(userId, key))?.value)
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined
}

export async function writeUserSetting(userId: string, key: string, value: Record<string, unknown>): Promise<void> {
  const row = { user_id: userId, key, value, updated_at: new Date().toISOString() }
  const stored = await findRow(userId, key)
  await upsertConvexDocumentByLegacyId(TABLE, String(stored?.legacyId ?? getLegacyIdForTable(TABLE, row)), row)
}
