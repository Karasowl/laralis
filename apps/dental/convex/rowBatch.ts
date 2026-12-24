import { v } from 'convex/values'
import { mutation } from './_generated/server'
import { MIRRORED_TABLE_NAMES } from './mirroredTables'

const TABLES = new Set<string>(MIRRORED_TABLE_NAMES)

function assertSecret(secret: string) {
  const expected = process.env.CONVEX_AUTH_BRIDGE_SECRET
  if (!expected || secret !== expected) {
    throw new Error('Unauthorized row batch request')
  }
}

/**
 * Stores and deletes many rows in ONE transaction: all the changes are applied or none is.
 *
 * Restoring a backup, importing a file, resetting or deleting a clinic used to send one
 * mutation per row, so any failure halfway left half of the data. "put" stores the row
 * exactly as it comes (fields that the row does not bring are removed), unlike
 * migration.upsertByLegacyId, which merges it with what was there. "patch" changes only the
 * fields that come, for a row that somebody else may be changing.
 *
 * An empty list is a valid call. The app uses it to know if this function is deployed.
 */
export const apply = mutation({
  args: {
    secret: v.string(),
    operations: v.array(
      v.object({
        op: v.union(v.literal('put'), v.literal('patch'), v.literal('delete')),
        table: v.string(),
        legacyId: v.string(),
        row: v.optional(v.any()),
      })
    ),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret)

    const now = new Date().toISOString()
    let stored = 0
    let deleted = 0

    for (const { op, table, legacyId, row } of args.operations) {
      if (!TABLES.has(table)) throw new Error(`Unsupported table in row batch: ${table}`)

      const existing = (await ctx.db
        .query(table as any)
        .withIndex('by_legacyId', (q: any) => q.eq('legacyId', legacyId))
        .first()) as (Record<string, unknown> & { _id: any }) | null

      if (op === 'delete') {
        if (existing) {
          await ctx.db.delete(existing._id)
          deleted += 1
        }
        continue
      }

      if (op === 'patch') {
        if (existing) {
          await ctx.db.patch(existing._id, { ...row, convex_updated_at: now })
          stored += 1
        }
        continue
      }

      const document = {
        ...row,
        id: row?.id ?? legacyId,
        legacyId,
        legacyTable: table,
        convex_created_at: existing?.convex_created_at ?? now,
        convex_updated_at: now,
      }
      if (existing) await ctx.db.replace(existing._id, document as any)
      else await ctx.db.insert(table as any, document as any)
      stored += 1
    }

    return { stored, deleted }
  },
})
