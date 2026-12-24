/**
 * A Convex client that runs the real functions on the plain arrays a route test reads, so what the route
 * asks for and what Convex stores are tested together.
 */
import { getFunctionName } from 'convex/server'
import * as rowBatch from '@/convex/rowBatch'
import * as treatmentMoney from '@/convex/treatmentMoney'
import { prepareConvexRow } from '@/lib/convex/legacy'

type Row = Record<string, any>
type Place = { table: string; row: Row }

const FUNCTIONS: Record<string, any> = {
  'rowBatch:apply': rowBatch.apply,
  'treatmentMoney:apply': treatmentMoney.apply,
}

/** What Convex writes for itself, which the arrays do not have */
const withoutBookkeeping = ({ convex_created_at, convex_updated_at, legacyId, legacyTable, ...row }: Row) => row

/** `before` runs when a change is on its way to the database */
export function convexOnTables(tables: Record<string, Row[]>, before: () => Promise<void> = async () => {}) {
  const rowsOf = (table: string) => (tables[table] ??= [])
  const find = (table: string, range: (q: any) => any) => {
    const wanted: [string, unknown][] = []
    const q = { eq: (field: string, value: unknown) => { wanted.push([field === 'legacyId' ? 'id' : field, value]); return q } }
    range(q)
    return rowsOf(table)
      .filter((row) => wanted.every(([field, value]) => row[field] === value))
      .map((row) => ({ ...row, _id: { table, row } }))
  }
  const db = {
    query: (table: string) => ({
      withIndex: (_index: string, range: (q: any) => any) => ({
        first: async () => find(table, range)[0] ?? null,
        collect: async () => find(table, range),
      }),
    }),
    insert: async (table: string, row: Row) => { rowsOf(table).push(withoutBookkeeping(row)) },
    patch: async ({ row }: Place, changes: Row) => { Object.assign(row, withoutBookkeeping(changes)) },
    delete: async ({ table, row }: Place) => { tables[table] = rowsOf(table).filter((other) => other !== row) },
  }

  return {
    mutation: async (reference: any, args: Row) => {
      process.env.CONVEX_AUTH_BRIDGE_SECRET ??= 'test'
      await before()
      const run = lastMutation.then(() => FUNCTIONS[getFunctionName(reference)]
        ._handler({ db }, { ...args, secret: process.env.CONVEX_AUTH_BRIDGE_SECRET }))
      lastMutation = run.catch(() => {})
      return run
    },
  }
}

/** Convex runs the changes of the same rows one after the other */
let lastMutation: Promise<unknown> = Promise.resolve()

/** What is stored, and what happens while a change is on its way there. For the tests that use the two mocks below */
export const stored: Record<string, Row[]> = {}
export const onTheWay = { do: async () => {} }

/** vi.mock('@/lib/convex/client', async () => (await import('@/tests/helpers/convex-on-tables')).convexClient) */
export const convexClient = {
  getConvexBridgeSecret: () => 'test',
  getConvexHttpClient: () => convexOnTables(stored, () => onTheWay.do()),
}

/** vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/convex-on-tables')).convexServer) */
export const convexServer = {
  ...convexClient,
  prepareConvexRow,
  listConvexTable: async (table: string) => stored[table] ?? [],
  listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
    (stored[table] ?? []).filter((row) => row.clinic_id === clinicId),
  getConvexDocumentByLegacyId: async (table: string, id: string) => {
    const row = (stored[table] ?? []).find((candidate) => candidate.id === id)
    return row ? { ...row } : null
  },
  upsertConvexDocumentByLegacyId: async (table: string, id: string, row: Row) => {
    const existing = (stored[table] ??= []).find((candidate) => candidate.id === id)
    if (existing) Object.assign(existing, row)
    else stored[table].push({ ...row, id })
    return { updated: existing !== undefined }
  },
  patchConvexDocumentByLegacyId: async (table: string, id: string, changes: Row) => {
    Object.assign((stored[table] ?? []).find((row) => row.id === id) ?? {}, changes)
  },
  deleteConvexDocumentByLegacyId: async (table: string, id: string) => {
    stored[table] = (stored[table] ?? []).filter((row) => row.id !== id)
  },
}
