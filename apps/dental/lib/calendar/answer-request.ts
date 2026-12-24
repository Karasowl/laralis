import { api } from '@/convex/_generated/api'
import { getConvexBridgeSecret, getConvexHttpClient } from '@/lib/convex/client'
import { encodeConvexValue } from '@/lib/convex/legacy'

type Row = Record<string, unknown>

/** A row that goes with the answer. The whole of it when it is new, and only what changes when it is not */
export interface RowOfAnswer {
  table: 'patients' | 'treatments'
  id: string
  row: Row
}

/** When it was already answered `status` is what it has, or null when the request is not there any more */
export type SavedAnswer = { answered: true; status: string } | { answered: false; status: string | null }

/** Saves the answer to a request and everything that goes with it, or none of it. See convex/bookingAvailability.ts */
export async function answerRequest(
  clinicId: string,
  requestId: string,
  changes: Row & { status: 'confirmed' | 'rejected' },
  rows: RowOfAnswer[] = []
): Promise<SavedAnswer> {
  const answer = await getConvexHttpClient().mutation(api.bookingAvailability.answerRequest, {
    secret: getConvexBridgeSecret(),
    clinicId,
    requestId,
    changes: encodeConvexValue(changes),
    rows: rows.map(({ table, id, row }) => ({ table, legacyId: id, row: encodeConvexValue(row) })),
  })
  return answer as SavedAnswer
}
