import { makeFunctionReference } from 'convex/server'
import { api } from '@/convex/_generated/api'
import { getConvexBridgeSecret, getConvexHttpClient } from './client'
import { withPreviousFunction } from './deployed'

type Row = Record<string, unknown>
type Scope = { clinicId?: string; workspaceId?: string }

const pageRef = makeFunctionReference<'query'>('lib/reads:page')

/**
 * Callers pass 500, 1000, 2000 or 10000 to say "all of them": a cap would drop the newest rows and
 * every total built on them would be wrong without a sign. From here up a limit means everything.
 */
const WHOLE_SET = 500
/** The most rows that a function without pages can return. */
const MAX_ROWS_WITHOUT_PAGES = 8192

/** Rows of a table, oldest first. Under WHOLE_SET the limit is a real one, above it there is none. */
export async function readConvexRows(table: string, scope: Scope, limit: number): Promise<any[]> {
  const wanted = limit < WHOLE_SET ? Math.max(1, Math.floor(limit)) : Number.POSITIVE_INFINITY
  return withPreviousFunction(
    'lib/reads:page',
    () => readAllPages(table, scope, wanted),
    () => readWithoutPages(table, scope, wanted)
  )
}

async function readAllPages(table: string, scope: Scope, wanted: number) {
  const rows: Row[] = []
  let cursor: string | null = null
  do {
    const page = (await getConvexHttpClient().query(pageRef, {
      secret: getConvexBridgeSecret(),
      table,
      ...scope,
      cursor,
      ...(Number.isFinite(wanted) ? { numItems: wanted - rows.length } : {}),
    })) as { rows: Row[]; cursor: string | null }
    // Not push(...rows): a spread of thousands of arguments can overflow the stack.
    for (const row of page.rows) rows.push(row)
    cursor = page.cursor
  } while (cursor !== null && rows.length < wanted)
  return rows
}

async function readWithoutPages(table: string, { clinicId, workspaceId }: Scope, wanted: number) {
  const args = { secret: getConvexBridgeSecret(), table, limit: Math.min(wanted, MAX_ROWS_WITHOUT_PAGES) }
  const rows: Row[] =
    clinicId !== undefined
      ? await getConvexHttpClient().query(api.migration.listByClinic, { ...args, clinicId })
      : workspaceId !== undefined
        ? await getConvexHttpClient().query(api.migration.listByWorkspace, { ...args, workspaceId })
        : await getConvexHttpClient().query(api.migration.listTable, args)
  if (rows.length === MAX_ROWS_WITHOUT_PAGES) {
    console.error(`[convex] ${table} has more rows than one read returns. Deploy convex/lib/reads.ts`)
  }
  return rows
}
