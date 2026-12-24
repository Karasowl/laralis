import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { assertServerSecret } from './lib/serverSecret'

/**
 * Convex port of the Postgres RPC `check_booking_slot_availability`
 * (supabase/migrations/79_fix_booking_availability_treatment_minutes.sql — the
 * CURRENT body; reads treatments.`minutes`, NOT duration_minutes).
 *
 * PUBLIC query (no secret): the SQL function is GRANTed to anon because public
 * booking is unauthenticated. It returns only a boolean, never row data.
 *
 * Returns true when the candidate slot is available, false when it collides with
 * a blocked slot, a scheduled/in-progress treatment, or a pending public booking.
 * Replicates the SQL half-open overlap test EXACTLY, including its pre-existing
 * limitation (does not detect a candidate that fully envelops a shorter slot).
 */

type Doc = Record<string, any>

// 'HH:MM' / 'HH:MM:SS' -> minute-of-day. Defensive: Supabase `time` may serialize
// either way in the mirror; integer math avoids interval-parsing edge cases.
function toMinutes(value: string | null | undefined): number | null {
  if (value == null) return null
  const parts = String(value).slice(0, 5).split(':')
  if (parts.length < 2) return null
  const h = Number(parts[0])
  const m = Number(parts[1])
  if (Number.isNaN(h) || Number.isNaN(m)) return null
  return h * 60 + m
}

// SQL: (cand >= exStart AND cand < exEnd) OR (candEnd > exStart AND candEnd <= exEnd)
function overlaps(candStart: number, candEnd: number, exStart: number, exEnd: number): boolean {
  return (candStart >= exStart && candStart < exEnd) || (candEnd > exStart && candEnd <= exEnd)
}

export const checkSlotAvailable = query({
  args: {
    clinicId: v.string(),
    date: v.string(),
    time: v.string(),
    durationMinutes: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const dur = args.durationMinutes ?? 30
    const startMin = toMinutes(args.time)
    if (startMin == null) return false
    const slotEndMin = startMin + dur

    // 1. Blocked slots (whole-day if start_time IS NULL).
    const blocked = (await ctx.db.query('booking_blocked_slots' as any).collect()) as Doc[]
    for (const b of blocked) {
      if (String(b.clinic_id) !== args.clinicId || b.blocked_date !== args.date) continue
      if (b.start_time == null) return false
      const exStart = toMinutes(b.start_time)
      const exEnd = toMinutes(b.end_time)
      if (exStart == null || exEnd == null) continue
      if (overlaps(startMin, slotEndMin, exStart, exEnd)) return false
    }

    // 2. Treatment conflicts. Existing duration = COALESCE(minutes, 30).
    const treatments = (await ctx.db.query('treatments' as any).collect()) as Doc[]
    for (const t of treatments) {
      if (String(t.clinic_id) !== args.clinicId || t.treatment_date !== args.date) continue
      if (t.status !== 'scheduled' && t.status !== 'in_progress') continue
      if (t.treatment_time == null) continue
      const exStart = toMinutes(t.treatment_time)
      if (exStart == null) continue
      const exEnd = exStart + Number(t.minutes ?? 30)
      if (overlaps(startMin, slotEndMin, exStart, exEnd)) return false
    }

    // 3. Pending public bookings. Existing booking end uses the CANDIDATE duration
    //    (SQL quirk: public_bookings has no stored duration column).
    const bookings = (await ctx.db.query('public_bookings' as any).collect()) as Doc[]
    for (const pb of bookings) {
      if (String(pb.clinic_id) !== args.clinicId || pb.requested_date !== args.date) continue
      if (pb.status !== 'pending') continue
      const exStart = toMinutes(pb.requested_time)
      if (exStart == null) continue
      const exEnd = exStart + dur
      if (overlaps(startMin, slotEndMin, exStart, exEnd)) return false
    }

    return true
  },
})

/** Rows written before the mirror had legacyId only carry the uuid in `id` */
async function findRow(ctx: any, table: string, legacyId: string): Promise<(Doc & { _id: any }) | null> {
  const lookup = (index: string, field: string) =>
    ctx.db.query(table).withIndex(index, (q: any) => q.eq(field, legacyId)).first()
  return (await lookup('by_legacyId', 'legacyId')) ?? (await lookup('by_row_id', 'id'))
}

/**
 * Confirms or rejects a request from the public page, only once: of two people who answer it at the
 * same moment one is told that it already had its answer. The appointment and the patient of a
 * confirmed one are saved in this same transaction, so nothing stays halfway either. A new row never
 * goes over one that is there: somebody may have corrected that patient or charged that appointment.
 * It comes back without an answer and still 'pending' when that patient, or an appointment that it had
 * from before, is not there any more.
 */
export const answerRequest = mutation({
  args: {
    secret: v.string(),
    clinicId: v.string(),
    requestId: v.string(),
    /** The new status and what goes with it */
    changes: v.any(),
    /** The whole row when it is a new one, and only what changes when it is not */
    rows: v.array(
      v.object({
        table: v.union(v.literal('patients'), v.literal('treatments')),
        legacyId: v.string(),
        row: v.any(),
      })
    ),
  },
  handler: async (ctx, args) => {
    assertServerSecret(args.secret)

    const request = await findRow(ctx, 'public_bookings', args.requestId)
    if (!request || request.clinic_id !== args.clinicId) return { answered: false, status: null }
    if (request.status !== 'pending') return { answered: false, status: String(request.status) }

    const isWhole = (row: Doc) => Boolean(row.clinic_id)
    const isNew = (table: string, id: string) =>
      args.rows.some((added) => added.table === table && added.legacyId === id && isWhole(added.row))
    const isMissing = async (table: string, id?: string | null) => id && !isNew(table, id) && !(await findRow(ctx, table, id))
    // Somebody may have deleted the record that the appointment goes to, or the appointment that it already had
    const patientId = args.rows.find(({ table }) => table === 'treatments')?.row.patient_id
    if ((await isMissing('patients', patientId)) || (await isMissing('treatments', args.changes.treatment_id))) {
      return { answered: false, status: 'pending' }
    }

    const now = new Date().toISOString()
    for (const { table, legacyId, row } of args.rows) {
      const saved = await findRow(ctx, table, legacyId)
      if (!saved) {
        await ctx.db.insert(table as any, {
          ...row, id: legacyId, legacyId, legacyTable: table, convex_created_at: now, convex_updated_at: now,
        })
      } else if (!isWhole(row)) {
        await ctx.db.patch(saved._id, { ...row, convex_updated_at: now })
      }
    }
    await ctx.db.patch(request._id, { ...args.changes, convex_updated_at: now })
    return { answered: true, status: String(args.changes.status) }
  },
})
