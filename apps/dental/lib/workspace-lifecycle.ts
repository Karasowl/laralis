import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { deleteClinicData } from '@/lib/clinic-tables'
import {
  deleteConvexStorageObject,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexDocumentsByWorkspace,
} from '@/lib/convex/server'
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath } from '@/lib/data-backend'
import { readClinicRows, rowFinder, toStoredRow, type ClinicRows, type StoredRow } from '@/lib/snapshots/clinic-rows'
import { applyAllOrNothing, type RowOperation } from '@/lib/snapshots/row-batch'
import { DEFAULT_STORAGE_CONFIG } from '@/lib/snapshots/types'

type ConvexRow = Record<string, unknown>

// Rows of the workspace itself, not of one of its clinics.
const WORKSPACE_TABLES = [
  'invitations',
  'workspace_users',
  'workspace_members',
  'workspace_activity',
  'custom_role_templates',
] as const

/** Deletes exactly these rows, or none if something fails. The last table goes last. */
async function deleteStoredRows(rows: ClinicRows) {
  const operations: RowOperation[] = []
  const seen = new Set<string>()
  for (const [table, list] of Object.entries(rows)) {
    for (const { id } of list) {
      if (seen.has(`${table}/${id}`)) continue
      seen.add(`${table}/${id}`)
      operations.push({ op: 'delete', table, id })
    }
  }
  await applyAllOrNothing(operations, rowFinder(rows))
}

/** The backup files hold patient data too. The rows are gone by now, so a failure is only logged. */
async function deleteBackupFiles(clinicId: string, snapshots: ConvexRow[]) {
  const paths = [`${clinicId}/manifest.json`, ...snapshots.map((snapshot) => String(snapshot.storage_path ?? '')).filter(Boolean)]
  const results = await Promise.allSettled(
    paths.map((path) => deleteConvexStorageObject(DEFAULT_STORAGE_CONFIG.bucketName, path))
  )
  for (const result of results) {
    if (result.status === 'rejected') console.error('[workspace-lifecycle] Backup file not deleted', result.reason)
  }
}

/** Deletes a clinic with everything that belongs to it, backups included. All or nothing. */
export async function deleteClinicTree(clinicId: string) {
  const [rows, clinic] = await Promise.all([
    readClinicRows(clinicId),
    getConvexDocumentByLegacyId('clinics', clinicId) as Promise<ConvexRow | null>,
  ])
  await deleteStoredRows({ ...rows, clinics: clinic ? [toStoredRow(clinic)] : [] })
  await deleteBackupFiles(clinicId, rows.clinic_snapshots)
}

/**
 * What a person needs to open a workspace of theirs. Permissions are read from
 * workspace_users and clinic_users: being the owner_id is not enough.
 */
export function ownerMemberships(params: {
  userId: string
  workspaceId: string
  clinicIds: string[]
  now: string
}): RowOperation[] {
  const { userId, workspaceId, clinicIds, now } = params
  const person = { user_id: userId, is_active: true, created_at: now, updated_at: now }
  const membership = { ...person, workspace_id: workspaceId, role: 'owner', allowed_clinics: clinicIds }
  return [
    {
      op: 'put',
      table: 'workspace_users',
      row: { ...membership, id: crypto.randomUUID(), custom_permissions: {}, custom_role_id: null, joined_at: now },
    },
    {
      op: 'put',
      table: 'workspace_members',
      row: {
        ...membership,
        id: crypto.randomUUID(),
        permissions: {},
        clinic_ids: clinicIds,
        invitation_status: 'accepted',
        accepted_at: now,
      },
    },
    ...clinicIds.map((clinicId) => ({
      op: 'put' as const,
      table: 'clinic_users',
      row: {
        ...person,
        id: crypto.randomUUID(),
        clinic_id: clinicId,
        role: 'admin',
        custom_permissions: {},
        custom_role_id: null,
        joined_at: now,
        can_access_all_patients: true,
        assigned_chair: null,
        schedule: {},
      },
    })),
  ]
}

export const WORKSPACE_STATUSES = [
  'draft',
  'active',
  'archived',
  'expired',
  'pending_deletion',
  'deleted',
] as const

export type WorkspaceStatus = typeof WORKSPACE_STATUSES[number]

export const WORKSPACE_DRAFT_EXPIRY_DAYS = 14
export const WORKSPACE_EXPIRED_PURGE_DAYS = 30

export const RESUMABLE_WORKSPACE_STATUSES = new Set<WorkspaceStatus>(['draft', 'expired'])
export const HIDDEN_WORKSPACE_STATUSES = new Set<WorkspaceStatus>([
  'archived',
  'pending_deletion',
  'deleted',
])

export function normalizeWorkspaceStatus(
  status: unknown,
  onboardingCompleted?: boolean | null
): WorkspaceStatus {
  if (typeof status === 'string' && WORKSPACE_STATUSES.includes(status as WorkspaceStatus)) {
    return status as WorkspaceStatus
  }

  return onboardingCompleted ? 'active' : 'draft'
}

export function isActiveWorkspace(workspace: {
  status?: string | null
  onboarding_completed?: boolean | null
}) {
  return normalizeWorkspaceStatus(workspace.status, workspace.onboarding_completed) === 'active'
}

export function isHiddenWorkspace(workspace: {
  status?: string | null
  onboarding_completed?: boolean | null
}) {
  return HIDDEN_WORKSPACE_STATUSES.has(
    normalizeWorkspaceStatus(workspace.status, workspace.onboarding_completed)
  )
}

export function isResumableWorkspace(workspace: {
  status?: string | null
  onboarding_completed?: boolean | null
}) {
  const status = normalizeWorkspaceStatus(workspace.status, workspace.onboarding_completed)
  return !workspace.onboarding_completed && RESUMABLE_WORKSPACE_STATUSES.has(status)
}

export async function countWorkspaceCriticalRows(workspaceId: string) {
  // Convex-only read path: Supabase is unreachable, so count patients + treatments
  // across the workspace clinics via the Convex mirror instead of supabaseAdmin.
  if (shouldReturnConvexData('workspaces')) {
    const clinicRows = (await listConvexDocumentsByWorkspace('clinics', workspaceId)) as ConvexRow[]
    const clinicIds = clinicRows
      .map((clinic) => clinic?.id)
      .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)

    if (clinicIds.length === 0) {
      return { clinicIds, patients: 0, treatments: 0, hasCriticalData: false }
    }

    let patients = 0
    let treatments = 0
    for (const clinicId of clinicIds) {
      const [patientRows, treatmentRows] = await Promise.all([
        listConvexDocumentsByClinic('patients', clinicId) as Promise<ConvexRow[]>,
        listConvexDocumentsByClinic('treatments', clinicId) as Promise<ConvexRow[]>,
      ])
      patients += patientRows.length
      treatments += treatmentRows.length
    }

    return {
      clinicIds,
      patients,
      treatments,
      hasCriticalData: patients > 0 || treatments > 0,
    }
  }

  const { data: clinics, error: clinicsError } = await supabaseAdmin
    .from('clinics')
    .select('id')
    .eq('workspace_id', workspaceId)

  if (clinicsError) throw clinicsError

  const clinicIds = (clinics ?? [])
    .map((clinic: any) => clinic?.id)
    .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)

  if (clinicIds.length === 0) {
    return {
      clinicIds,
      patients: 0,
      treatments: 0,
      hasCriticalData: false,
    }
  }

  const [{ count: patients, error: patientsError }, { count: treatments, error: treatmentsError }] =
    await Promise.all([
      supabaseAdmin
        .from('patients')
        .select('id', { count: 'exact', head: true })
        .in('clinic_id', clinicIds),
      supabaseAdmin
        .from('treatments')
        .select('id', { count: 'exact', head: true })
        .in('clinic_id', clinicIds),
    ])

  if (patientsError) throw patientsError
  if (treatmentsError) throw treatmentsError

  return {
    clinicIds,
    patients: patients ?? 0,
    treatments: treatments ?? 0,
    hasCriticalData: (patients ?? 0) > 0 || (treatments ?? 0) > 0,
  }
}

async function deleteRows(table: string, column: string, value: string) {
  const { error } = await supabaseAdmin.from(table).delete().eq(column, value)
  if (error && error.code !== 'PGRST116') throw error
}

/** Everything that hangs from a workspace, the workspace row last. Convex has no cascades. */
async function readWorkspaceTree(workspaceId: string) {
  const [clinics, workspace, ...workspaceRows] = await Promise.all([
    listConvexDocumentsByWorkspace('clinics', workspaceId) as Promise<ConvexRow[]>,
    getConvexDocumentByLegacyId('workspaces', workspaceId) as Promise<ConvexRow | null>,
    ...WORKSPACE_TABLES.map((table) => listConvexDocumentsByWorkspace(table, workspaceId) as Promise<ConvexRow[]>),
  ])
  const clinicTrees = await Promise.all(
    clinics.map(async (clinic) => {
      const { id } = toStoredRow(clinic)
      return { id, rows: await readClinicRows(id) }
    })
  )
  return {
    clinicTrees,
    rows: [
      ...clinicTrees.map((tree) => tree.rows),
      Object.fromEntries(WORKSPACE_TABLES.map((table, index) => [table, workspaceRows[index].map(toStoredRow)])),
      { clinics: clinics.map(toStoredRow), workspaces: workspace ? [toStoredRow(workspace)] : [] },
    ] as ClinicRows[],
  }
}

/** Deletes these workspaces with everything in them, or none if something fails. */
export async function deleteWorkspaceTrees(workspaceIds: string[]) {
  const trees = await Promise.all(workspaceIds.map(readWorkspaceTree))
  const rows: ClinicRows = {}
  for (const group of trees.flatMap((tree) => tree.rows)) {
    for (const [table, list] of Object.entries(group)) rows[table] = [...(rows[table] ?? []), ...list]
  }
  await deleteStoredRows(rows)
  for (const { id, rows: clinicRows } of trees.flatMap((tree) => tree.clinicTrees)) {
    await deleteBackupFiles(id, clinicRows.clinic_snapshots)
  }
}

export async function deleteWorkspaceTree(workspaceId: string) {
  if (shouldUseConvexOnlyWritePath('workspaces')) {
    await deleteWorkspaceTrees([workspaceId])
    return
  }

  const { data: clinicRows, error: clinicQueryError } = await supabaseAdmin
    .from('clinics')
    .select('id')
    .eq('workspace_id', workspaceId)

  if (clinicQueryError) throw clinicQueryError

  const clinicIds = (clinicRows ?? [])
    .map((row: any) => row?.id)
    .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)

  for (const clinicId of clinicIds) {
    await deleteClinicData(clinicId)
    await deleteRows('clinic_users', 'clinic_id', clinicId)
  }

  await deleteRows('invitations', 'workspace_id', workspaceId)
  await deleteRows('workspace_users', 'workspace_id', workspaceId)
  await deleteRows('workspace_members', 'workspace_id', workspaceId)
  await deleteRows('workspace_activity', 'workspace_id', workspaceId)
  await deleteRows('custom_role_templates', 'workspace_id', workspaceId)
  await deleteRows('clinics', 'workspace_id', workspaceId)
  await deleteRows('workspaces', 'id', workspaceId)
}

export function addDays(date: Date, days: number) {
  const next = new Date(date)
  next.setUTCDate(next.getUTCDate() + days)
  return next
}

export function daysAgo(days: number) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - days)
  return date
}
