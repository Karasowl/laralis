import { getConvexDocumentByLegacyId } from '@/lib/convex/server'
import { seedClinicDefaultsInConvex } from '@/lib/convex/clinic-seed'
import { CLINIC_TABLES, readClinicRows, rowFinder, toStoredRow } from './clinic-rows'
import { applyAllOrNothing, type RowOperation } from './row-batch'

/** What stays when a clinic is emptied: its team, its backups and the devices that get its notices. */
const KEPT_TABLES = new Set(['clinic_users', 'invitations', 'clinic_snapshots', 'push_subscriptions'])

/** What identifies the clinic. Everything else in its row is a setting. */
const CLINIC_FIELDS = [
  'id',
  'workspace_id',
  'name',
  'slug',
  'address',
  'phone',
  'email',
  'currency',
  'locale',
  'is_active',
  'created_at',
]

/**
 * Leaves a clinic as new: without data or settings, with the default categories. Changes
 * only this clinic, and changes nothing if it fails. Returns how many rows it deleted.
 */
export async function resetClinic(clinicId: string): Promise<number> {
  const [rows, document] = await Promise.all([
    readClinicRows(clinicId, CLINIC_TABLES.filter((table) => !KEPT_TABLES.has(table))),
    getConvexDocumentByLegacyId('clinics', clinicId),
  ])
  if (!document) throw new Error('Clinic not found')

  const clinic = toStoredRow(document as Record<string, unknown>)
  const identity = Object.fromEntries(CLINIC_FIELDS.filter((field) => field in clinic).map((field) => [field, clinic[field]]))
  const deletions: RowOperation[] = Object.entries(rows).flatMap(([table, list]) =>
    list.map(({ id }) => ({ op: 'delete' as const, table, id }))
  )

  await applyAllOrNothing(
    [
      ...deletions,
      { op: 'put', table: 'clinics', row: { ...identity, id: clinicId, updated_at: new Date().toISOString() } },
    ],
    rowFinder({ ...rows, clinics: [clinic] })
  )
  await seedClinicDefaultsInConvex(clinicId)
  return deletions.length
}
