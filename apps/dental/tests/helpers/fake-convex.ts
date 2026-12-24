/**
 * In-memory stand-in for lib/convex/server.ts, for tests that check what ends up stored.
 *
 *   vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)
 *
 * It behaves like the deployed functions: rows keep their JSON keys encoded, an upsert
 * merges, and a row batch is stored completely or not at all.
 */
import { decodeConvexValue, encodeConvexValue, getLegacyIdForTable, prepareConvexRow } from '@/lib/convex/legacy'

type Row = Record<string, unknown>
type WireOperation = { op: 'put' | 'delete'; table: string; legacyId: string; row?: Row }

const CONVEX_FIELDS = ['_id', 'legacyId', 'legacyTable', 'convex_updated_at']

const tables = new Map<string, Map<string, Row>>()
const files = new Map<string, Uint8Array>()
let batchesUntilFailure = Number.POSITIVE_INFINITY

const table = (name: string) => {
  if (!tables.has(name)) tables.set(name, new Map())
  return tables.get(name)!
}
const asDocument = (name: string, id: string, row: Row) => ({
  ...prepareConvexRow(structuredClone(row), name, id),
  _id: `${name}:${id}`,
  legacyId: id,
  convex_updated_at: 'now',
})

export const fakeConvex = {
  reset() {
    tables.clear()
    files.clear()
    batchesUntilFailure = Number.POSITIVE_INFINITY
  },
  seed(name: string, rows: Row[]) {
    for (const row of rows) table(name).set(String(row.id), asDocument(name, String(row.id), row))
  },
  /** Rows as the app would see them, sorted by id. */
  rows(name: string): Row[] {
    return Array.from(table(name).values())
      .map((document) => Object.fromEntries(Object.entries(document).filter(([key]) => !CONVEX_FIELDS.includes(key))))
      .map((row) => decodeConvexValue(row) as Row)
      .sort((left, right) => String(left.id).localeCompare(String(right.id)))
  },
  /** Everything stored, to compare a whole state with another. Empty tables are left out. */
  dump(): Record<string, Row[]> {
    return Object.fromEntries(
      Array.from(tables.keys()).sort().map((name) => [name, this.rows(name)] as const).filter(([, rows]) => rows.length > 0)
    )
  },
  files,
  /** The nth row batch from now fails, as if the connection had dropped. */
  failOnBatch(position: number) {
    batchesUntilFailure = position
  },
}

export const fakeConvexServer = {
  decodeConvexValue,
  getLegacyIdForTable,
  prepareConvexRow,
  getConvexHttpClient: () => ({
    async mutation(_reference: unknown, { operations }: { operations: WireOperation[] }) {
      if (operations.length === 0) return { stored: 0, deleted: 0 }
      batchesUntilFailure -= 1
      if (batchesUntilFailure === 0) throw new Error('connection lost')
      for (const { op, table: name, legacyId, row } of operations) {
        if (op === 'delete') table(name).delete(legacyId)
        else table(name).set(legacyId, { ...row, _id: `${name}:${legacyId}`, legacyId })
      }
      return {}
    },
  }),
  getConvexDocumentByLegacyId: async (name: string, id: string) => table(name).get(id) ?? null,
  listConvexTable: async (name: string) => Array.from(table(name).values()),
  listConvexDocumentsByClinic: async (name: string, clinicId: string) =>
    Array.from(table(name).values()).filter((row) => row.clinic_id === clinicId),
  listConvexDocumentsByWorkspace: async (name: string, workspaceId: string) =>
    Array.from(table(name).values()).filter((row) => row.workspace_id === workspaceId),
  upsertConvexDocumentByLegacyId: async (name: string, id: string, row: Row) => {
    table(name).set(id, { ...table(name).get(id), ...asDocument(name, id, row) })
  },
  patchConvexDocumentByLegacyId: async (name: string, id: string, patch: Row) => {
    const current = table(name).get(id)
    if (current) table(name).set(id, { ...current, ...(encodeConvexValue(patch) as Row) })
  },
  deleteConvexDocumentByLegacyId: async (name: string, id: string) => {
    table(name).delete(id)
  },
  uploadConvexStorageObject: async ({ bucket, path, data }: { bucket: string; path: string; data: Uint8Array | string }) => {
    files.set(`${bucket}/${path}`, typeof data === 'string' ? new TextEncoder().encode(data) : data)
  },
  downloadConvexStorageObject: async (bucket: string, path: string) => files.get(`${bucket}/${path}`) ?? null,
  deleteConvexStorageObject: async (bucket: string, path: string) => {
    files.delete(`${bucket}/${path}`)
  },
}
