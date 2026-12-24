import { getConvexDocumentByLegacyId } from '@/lib/convex/server'

/**
 * Whether the row belongs to another clinic. The ones that come with the app belong to none,
 * and one that was deleted does not stop the rest from being saved.
 */
export async function isOfAnotherClinic(table: string, id: string | null | undefined, clinicId: string): Promise<boolean> {
  if (!id) return false
  // The database refuses to look for it, and it is not a row of this clinic either
  if (typeof id !== 'string') return true
  const row = (await getConvexDocumentByLegacyId(table, id)) as { clinic_id?: string | null } | null
  return Boolean(row?.clinic_id) && row?.clinic_id !== clinicId
}
