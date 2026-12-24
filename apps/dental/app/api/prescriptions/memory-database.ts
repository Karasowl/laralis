/**
 * Only for the route tests. Stands in for lib/convex/server: the rows live in memory with
 * the marks Convex puts on them, and each call can take its own time, so several requests
 * at once mix the way they do over a real network.
 */
import type { Row } from './prescription-rules'

type Write = 'save' | 'patch' | 'delete'

export const database = {
  tables: {} as Record<string, Row[]>,
  clock: 0,
  /** Turns of waiting on the way to the data and on the way back */
  delay: () => 0,
  /** Says which write breaks. With 'after' it goes in, and what gets lost is its answer */
  fails: (() => false) as (kind: Write, table: string) => boolean | 'after',
}

export function resetDatabase() {
  Object.assign(database, { tables: {}, clock: 0, delay: () => 0, fails: () => false })
}

const rowsOf = (table: string) => (database.tables[table] ??= [])

export const findRow = (table: string, id: string) => rowsOf(table).find((row) => row.legacyId === id)

export function seed(table: string, ...rows: Row[]) {
  for (const row of rows) {
    database.clock += 1
    rowsOf(table).push({
      _id: `${table}${database.clock}`,
      _creationTime: database.clock,
      legacyId: row.id,
      legacyTable: table,
      convex_created_at: 'now',
      convex_updated_at: 'now',
      ...row,
    })
  }
}

async function travel() {
  for (let turn = database.delay(); turn > 0; turn -= 1) await new Promise((resolve) => setImmediate(resolve))
}

async function read<T>(query: () => T): Promise<T> {
  await travel()
  const result = structuredClone(query())
  await travel()
  return result
}

async function write(kind: Write, table: string, change: () => void) {
  await travel()
  const failure = database.fails(kind, table)
  if (failure === true) throw new Error(`The ${kind} in ${table} broke`)
  change()
  await travel()
  if (failure === 'after') throw new Error(`The answer to the ${kind} in ${table} got lost`)
}

export const convexServer = {
  listConvexTable: (table: string) => read(() => rowsOf(table)),
  listConvexDocumentsByClinic: (table: string, clinicId: string) =>
    read(() => rowsOf(table).filter((row) => row.clinic_id === clinicId)),
  getConvexDocumentByLegacyId: (table: string, id: string) => read(() => findRow(table, id) ?? null),
  upsertConvexDocumentByLegacyId: (table: string, id: string, row: Row) =>
    write('save', table, () => {
      const saved = findRow(table, id)
      if (saved) Object.assign(saved, row)
      else seed(table, { ...row, id })
    }),
  patchConvexDocumentByLegacyId: (table: string, id: string, patch: Row) =>
    write('patch', table, () => {
      Object.assign(findRow(table, id) ?? {}, patch)
    }),
  deleteConvexDocumentByLegacyId: (table: string, id: string) =>
    write('delete', table, () => {
      database.tables[table] = rowsOf(table).filter((row) => row.legacyId !== id)
    }),
}
