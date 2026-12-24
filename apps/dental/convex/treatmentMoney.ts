import { v } from 'convex/values'
import { mutation } from './_generated/server'
import { assertServerSecret } from './lib/serverSecret'

type Row = Record<string, any>

/** Some old rows only carry their id in `id`, as in migration.ts */
async function findRow(db: any, table: string, id: string): Promise<Row | null> {
  const lookup = (index: string, field: string) => db.query(table).withIndex(index, (q: any) => q.eq(field, id)).first()
  return (await lookup('by_legacyId', 'legacyId')) ?? lookup('by_row_id', 'id')
}

/**
 * Stores a change of the money of a treatment, together with what it adds to the credit of the patient or
 * takes from it. All of it or nothing, in one transaction:
 *
 * - `repeated`: it was already stored, and its answer got lost. Nothing is stored twice.
 * - `changed`: the treatment is not `expected` anymore, because somebody else changed it a moment ago.
 * - `not_enough`: the patient does not have that much in favor.
 *
 * What the patient has in favor is never written down. It is what its movements add up to, so two people
 * who use it at the same time cannot use more than there is.
 */
export const apply = mutation({
  args: {
    secret: v.string(),
    clinicId: v.string(),
    treatment: v.optional(v.object({ id: v.string(), expected: v.any(), changes: v.any() })),
    /** Rows of patient_credits, all of the same patient */
    movements: v.array(v.any()),
  },
  handler: async (ctx, { secret, clinicId, treatment, movements }) => {
    assertServerSecret(secret)
    // The generated types only know the tables that schema.ts declares one by one
    const db = ctx.db as any

    for (const movement of movements) {
      if (await findRow(db, 'patient_credits', movement.id)) return { result: 'repeated' as const }
    }

    const saved = treatment && await findRow(db, 'treatments', treatment.id)
    if (treatment) {
      const isExpected = saved?.clinic_id === clinicId
        && Object.entries(treatment.expected).every(([field, value]) => (saved?.[field] ?? null) === (value ?? null))
      if (!isExpected) return { result: 'changed' as const }
    }

    let creditCents = 0
    if (movements.length > 0) {
      const ofClinic: Row[] = await db
        .query('patient_credits')
        .withIndex('by_clinic', (q: any) => q.eq('clinic_id', clinicId))
        .collect()
      const ofPatient = ofClinic.filter((row) => row.patient_id === movements[0].patient_id)
      creditCents = ofPatient.reduce((total, row) => total + row.amount_cents, 0)
      const afterwards = movements.reduce((total, movement) => total + movement.amount_cents, creditCents)
      if (afterwards < 0) return { result: 'not_enough' as const, creditCents }
      creditCents = afterwards
    }

    const now = new Date().toISOString()
    if (saved && treatment) await db.patch(saved._id, { ...treatment.changes, convex_updated_at: now })
    for (const movement of movements) {
      await db.insert('patient_credits', { ...movement, convex_created_at: now, convex_updated_at: now })
    }
    return { result: 'saved' as const, creditCents }
  },
})
