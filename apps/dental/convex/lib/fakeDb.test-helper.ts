/**
 * In-memory stand-in for ctx.db, enough to run the handlers of the Convex queries in Vitest.
 * Convex skips files whose name has more than one dot, so this never reaches a deployment.
 */
type Row = Record<string, any>

export const INDEX_FIELDS: Record<string, string[]> = {
  by_legacyId: ['legacyId'],
  by_row_id: ['id'],
  by_clinic: ['clinic_id'],
  by_workspace: ['workspace_id'],
  by_user: ['user_id'],
  by_owner: ['owner_id'],
  by_role: ['role'],
  by_clinic_date: ['clinic_id', 'treatment_date'],
}

export function createFakeCtx(tables: Record<string, Row[]>, identitySubject: string | null = null) {
  let clock = 0
  const stored: Record<string, Row[]> = {}
  const reads = { rows: 0 }
  const add = (table: string, row: Row) => {
    clock += 1
    const saved = { _id: `${table}:${clock}`, _creationTime: clock, ...row }
    ;(stored[table] ??= []).push(saved)
    return saved
  }
  for (const [table, rows] of Object.entries(tables)) for (const row of rows) add(table, row)

  function build(rows: Row[], sortFields: string[]) {
    const compare = (left: Row, right: Row) => {
      for (const field of [...sortFields, '_creationTime']) {
        if (left[field] === right[field]) continue
        if (left[field] === undefined) return -1
        if (right[field] === undefined) return 1
        return left[field] < right[field] ? -1 : 1
      }
      return 0
    }
    let sorted = [...rows].sort(compare)
    const read = (result: Row[]) => {
      reads.rows += result.length
      return result
    }
    const self = {
      order: (direction: 'asc' | 'desc') => {
        if (direction === 'desc') sorted = [...sorted].reverse()
        return self
      },
      collect: async () => read(sorted),
      first: async () => read(sorted.slice(0, 1))[0] ?? null,
      take: async (count: number) => read(sorted.slice(0, count)),
      paginate: async ({ cursor, numItems }: { cursor: string | null; numItems: number }) => {
        const start = Number(cursor ?? 0)
        const page = read(sorted.slice(start, start + numItems))
        return { page, isDone: start + page.length >= sorted.length, continueCursor: String(start + page.length) }
      },
    }
    return self
  }

  const query = (table: string) => ({
    ...build(stored[table] ?? [], []),
    withIndex: (index: string, range?: (q: any) => any) => {
      const fields = INDEX_FIELDS[index]
      if (!fields) throw new Error(`Unknown index ${table}.${index}`)
      const tests: Array<(row: Row) => boolean> = []
      const q: any = {
        eq: (field: string, value: unknown) => tests.push((row) => row[field] === value) && q,
        gte: (field: string, value: any) => tests.push((row) => row[field] >= value) && q,
        lte: (field: string, value: any) => tests.push((row) => row[field] <= value) && q,
      }
      range?.(q)
      return build((stored[table] ?? []).filter((row) => tests.every((matches) => matches(row))), fields)
    },
  })

  return {
    reads,
    stored,
    auth: { getUserIdentity: async () => (identitySubject ? { subject: identitySubject } : null) },
    db: {
      query,
      get: async (id: string) => Object.values(stored).flat().find((row) => row._id === id) ?? null,
      insert: async (table: string, row: Row) => add(table, row)._id,
      patch: async (id: string, patch: Row) => {
        const row = Object.values(stored).flat().find((candidate) => candidate._id === id)
        if (!row) throw new Error(`Missing document ${id}`)
        Object.assign(row, patch)
      },
      delete: async (id: string) => {
        for (const table of Object.keys(stored)) stored[table] = stored[table].filter((row) => row._id !== id)
      },
    },
  }
}

/** Runs the handler of a registered Convex function. */
export const runHandler = (fn: unknown, ctx: unknown, args: Row): Promise<any> => (fn as any)._handler(ctx, args)
