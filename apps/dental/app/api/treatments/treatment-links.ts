import { listConvexDocumentsByClinic, patchConvexDocumentByLegacyId } from '@/lib/convex/server'

/**
 * Lets go of a treatment that was deleted. Its prescription stays without it. The online request it came
 * from ends with it: confirmed and without an appointment, it would hold the hour again with nobody seeing it.
 */
export async function releaseDeletedTreatment(clinicId: string, treatmentId: string): Promise<void> {
  const release = async (table: string, patch: Record<string, unknown>) => {
    const rows = (await listConvexDocumentsByClinic(table, clinicId)) as Record<string, unknown>[]
    const linked = rows.filter((row) => row.treatment_id === treatmentId)
    await Promise.all(linked.map((row) => patchConvexDocumentByLegacyId(table, String(row.id ?? row.legacyId), patch)))
  }

  await Promise.all([
    release('prescriptions', { treatment_id: null }),
    release('public_bookings', { treatment_id: null, status: 'cancelled', updated_at: new Date().toISOString() }),
  ])
}
