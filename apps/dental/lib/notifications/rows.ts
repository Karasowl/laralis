import { decodeConvexValue } from '@/lib/convex/legacy'
import {
  getConvexDocumentByLegacyId,
  listConvexTable,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'

/** Convex decides which columns come back, so a row is read by name and checked where it matters */
export type StoredNotification = Record<string, any> & { id: string }

const toRow = (document: Record<string, unknown>): StoredNotification => {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = document
  return decodeConvexValue({ ...rest, id: String(rest.id ?? legacyId) }) as StoredNotification
}

/** Convex has no default values, so the id and the dates are written here */
export async function insertNotificationRow(table: string, row: Record<string, unknown>): Promise<StoredNotification> {
  const now = new Date().toISOString()
  const stored = { id: crypto.randomUUID(), created_at: now, updated_at: now, ...row }
  await upsertConvexDocumentByLegacyId(table, stored.id, stored)
  return stored
}

export async function patchNotificationRow(table: string, id: string, changes: Record<string, unknown>): Promise<void> {
  await patchConvexDocumentByLegacyId(table, id, { ...changes, updated_at: new Date().toISOString() })
}

export async function readNotificationRow(table: string, id: string): Promise<StoredNotification | null> {
  const document = (await getConvexDocumentByLegacyId(table, id)) as Record<string, unknown> | null
  return document && toRow(document)
}

export async function listNotificationRows(table: string): Promise<StoredNotification[]> {
  return ((await listConvexTable(table)) as Array<Record<string, unknown>>).map(toRow)
}

/** The rows of a message, found by the id that the provider gave it */
export async function findByProviderMessage(table: string, column: string, messageId: string) {
  return (await listNotificationRows(table)).filter((row) => row[column] === messageId)
}
