import { v } from 'convex/values'
import { query } from '../_generated/server'
import { MIRRORED_TABLE_NAMES } from '../mirroredTables'
import { assertServerSecret } from './serverSecret'

/**
 * Convex refuses a result of more than 8192 rows and a function that reads more than 16 MB.
 * A page stays far below both, so a clinic can have any number of rows.
 */
const MAX_PAGE_ROWS = 4000
const MAX_PAGE_BYTES = 6 * 1024 * 1024

/**
 * One page of a table, oldest row first: of one clinic, of one workspace or of the whole table.
 * The caller asks again with the returned cursor until it gets null, so nothing is left out.
 */
export const page = query({
  args: {
    secret: v.string(),
    table: v.string(),
    clinicId: v.optional(v.string()),
    workspaceId: v.optional(v.string()),
    cursor: v.union(v.string(), v.null()),
    numItems: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertServerSecret(args.secret)
    if (!(MIRRORED_TABLE_NAMES as readonly string[]).includes(args.table)) {
      throw new Error(`Unsupported table: ${args.table}`)
    }

    const table = ctx.db.query(args.table as any) as any
    const rows = args.clinicId !== undefined
      ? table.withIndex('by_clinic', (q: any) => q.eq('clinic_id', args.clinicId))
      : args.workspaceId !== undefined
        ? table.withIndex('by_workspace', (q: any) => q.eq('workspace_id', args.workspaceId))
        : table
    const result = await rows.paginate({
      cursor: args.cursor,
      numItems: Math.max(1, Math.min(args.numItems ?? MAX_PAGE_ROWS, MAX_PAGE_ROWS)),
      maximumBytesRead: MAX_PAGE_BYTES,
    })

    return {
      rows: result.page as Array<Record<string, unknown>>,
      cursor: result.isDone ? null : (result.continueCursor as string),
    }
  },
})
