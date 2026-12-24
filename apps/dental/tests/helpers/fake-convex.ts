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
type WireOperation = { op: 'put' | 'patch' | 'delete'; table: string; legacyId: string; row?: Row }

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
        const current = table(name).get(legacyId)
        if (op === 'delete') table(name).delete(legacyId)
        else if (op === 'patch') current && table(name).set(legacyId, { ...current, ...row })
        else table(name).set(legacyId, { ...row, _id: `${name}:${legacyId}`, legacyId })
      }
      return {}
    },
  }),
  getConvexDocumentByLegacyId: async (name: string, id: string) => table(name).get(id) ?? null,
  /** Same rule as convex/authBridge.ts: an empty list of allowed clinics means all of them. */
  convexUserHasClinicAccess: async (userId: string, clinicId: string) => {
    const isMember = (row: Row) => row.user_id === userId && row.is_active === true
    if (Array.from(table('clinic_users').values()).some((row) => isMember(row) && row.clinic_id === clinicId)) return true
    const workspaceId = table('clinics').get(clinicId)?.workspace_id
    return Array.from(table('workspace_users').values()).some((row) => {
      const allowed = (row.allowed_clinics ?? []) as string[]
      return isMember(row) && row.workspace_id === workspaceId && (allowed.length === 0 || allowed.includes(clinicId))
    })
  },
  userHasActiveWorkspaceMembershipFromConvex: async (workspaceId: string, userId: string) =>
    Array.from(table('workspace_users').values()).some(
      (row) => row.workspace_id === workspaceId && row.user_id === userId && row.is_active === true
    ),
  listConvexTable: async (name: string) => Array.from(table(name).values()),
  listConvexAccounts: async () => Array.from(table('users').values()),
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
