/**
 * Platforms and campaigns of a clinic. Platforms are categories: some belong to the system
 * and everybody sees them, the others only to the clinic that created them.
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { isLinkedTo, withoutCampaign, type CampaignLink } from '@/lib/calc/campaign-shares'
import {
  deleteConvexDocumentByLegacyId,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexTable,
  patchConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import type { Permission } from '@/lib/permissions'
import { clinicActor, type ClinicActor } from '@/lib/security/clinic-actor'
import { applyAllOrNothing, toStoredRow, type RowOperation, type StoredRow } from '@/lib/snapshots'
import { readJson, validateSchema } from '@/lib/validation'

type Row = Record<string, unknown>
type Failure = { error: NextResponse }

export const failure = (status: number, code: string, error: string, details: Row = {}) => ({
  error: NextResponse.json({ error, code, ...details }, { status }),
})

export function serverError(scope: string, error: unknown) {
  console.error(`[marketing] ${scope}:`, error)
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
}

/** Reads a change sent by the browser. The permission is checked before looking at the data. */
export async function readChange(
  request: NextRequest,
  permission: Permission
): Promise<(ClinicActor & { data: unknown }) | Failure> {
  const body = await readJson(request)
  if ('error' in body) return body
  const data = body.data as Row | null
  const requested = data?.clinic_id ?? request.nextUrl.searchParams.get('clinicId')
  const actor = await clinicActor(permission, typeof requested === 'string' ? requested : null)
  return 'error' in actor ? actor : { ...actor, data }
}

async function readClinicTable(table: string, clinicId: string): Promise<StoredRow[]> {
  return ((await listConvexDocumentsByClinic(table, clinicId)) as Row[]).map(toStoredRow)
}

const isVisiblePlatform = (row: Row, clinicId: string) =>
  row.entity_type === 'marketing_platform' && (row.clinic_id == null || row.clinic_id === clinicId)

/** Platforms the clinic can use: the ones of the system first. */
export async function readPlatforms(clinicId: string): Promise<StoredRow[]> {
  const order = (row: Row) => (row.display_order == null ? Number.MAX_SAFE_INTEGER : Number(row.display_order))
  return ((await listConvexTable('categories')) as Row[])
    .filter((row) => isVisiblePlatform(row, clinicId))
    .map(toStoredRow)
    .sort(
      (left, right) =>
        Number(right.is_system === true) - Number(left.is_system === true) ||
        order(left) - order(right) ||
        String(left.display_name ?? '').localeCompare(String(right.display_name ?? ''))
    )
}

export async function findVisiblePlatform(id: string, clinicId: string): Promise<StoredRow | null> {
  const document = (await getConvexDocumentByLegacyId('categories', id)) as Row | null
  return document && isVisiblePlatform(document, clinicId) ? toStoredRow(document) : null
}

/** The platform if the clinic may change it. */
async function findOwnPlatform(id: string, clinicId: string): Promise<{ platform: StoredRow } | Failure> {
  const document = (await getConvexDocumentByLegacyId('categories', id)) as Row | null
  if (document?.entity_type !== 'marketing_platform') return failure(404, 'PLATFORM_NOT_FOUND', 'Platform not found')
  if (!document.clinic_id) return failure(403, 'SYSTEM_PLATFORM', 'System platforms are read-only')
  if (document.clinic_id !== clinicId) return failure(403, 'ACCESS_DENIED', 'Forbidden')
  return { platform: toStoredRow(document) }
}

/** The campaign if it belongs to the clinic. */
export async function findCampaign(id: string, clinicId: string): Promise<{ campaign: StoredRow } | Failure> {
  const document = (await getConvexDocumentByLegacyId('marketing_campaigns', id)) as Row | null
  if (!document) return failure(404, 'CAMPAIGN_NOT_FOUND', 'Campaign not found')
  if (document.clinic_id !== clinicId) return failure(403, 'ACCESS_DENIED', 'Forbidden')
  return { campaign: toStoredRow(document) }
}

const nameKey = (name: unknown) =>
  String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()

const nameTaken = () => failure(409, 'NAME_TAKEN', 'The name is already in use')

/** Two campaigns with the same name in a platform cannot be told apart. The ones put away do not count. */
export async function repeatedCampaign(clinicId: string, { id, name, platform_id }: Row): Promise<Failure | null> {
  const campaigns = await readClinicTable('marketing_campaigns', clinicId)
  const isRepeated = campaigns.some(
    (row) =>
      row.id !== id && row.is_archived !== true && row.platform_id === platform_id && nameKey(row.name) === nameKey(name)
  )
  return isRepeated ? nameTaken() : null
}

/** Neither two platforms, counting the ones of the system. */
export async function repeatedPlatform(clinicId: string, name: string, id?: string): Promise<Failure | null> {
  const platforms = await readPlatforms(clinicId)
  const isRepeated = platforms.some((row) => row.id !== id && nameKey(row.display_name ?? row.name) === nameKey(name))
  return isRepeated ? nameTaken() : null
}

interface CampaignFilters {
  activeOnly?: boolean
  includeArchived?: boolean
  platformId?: string | null
}

export async function readCampaigns(clinicId: string, filters: CampaignFilters) {
  const [campaigns, platforms, patients] = await Promise.all([
    readClinicTable('marketing_campaigns', clinicId),
    readPlatforms(clinicId),
    readClinicTable('patients', clinicId),
  ])
  const patientCounts = new Map<unknown, number>()
  for (const { campaign_id: id } of patients) if (id) patientCounts.set(id, (patientCounts.get(id) ?? 0) + 1)

  const flag = (value: unknown) => Number(value === true)
  return campaigns
    .filter((campaign) => !filters.activeOnly || campaign.is_active === true)
    // Convex has no defaults: a campaign without the field was never archived.
    .filter((campaign) => filters.includeArchived || campaign.is_archived !== true)
    .filter((campaign) => !filters.platformId || campaign.platform_id === filters.platformId)
    .sort(
      (left, right) =>
        flag(right.is_active) - flag(left.is_active) ||
        flag(left.is_archived) - flag(right.is_archived) ||
        String(left.name ?? '').localeCompare(String(right.name ?? ''))
    )
    .map((campaign) => {
      const platform = platforms.find((row) => row.id === campaign.platform_id)
      const name = platform?.display_name ?? platform?.name ?? null
      return {
        ...campaign,
        platform: platform ? { id: platform.id, display_name: platform.display_name ?? null, name: platform.name ?? null } : null,
        platform_name: name,
        patients_count: patientCounts.get(campaign.id) ?? 0,
      }
    })
}

const platformPatchSchema = z.object({
  display_name: z.string().trim().min(1).max(80).optional(),
  is_active: z.boolean().optional(),
})

export async function updatePlatform(id: string, clinicId: string, data: unknown): Promise<NextResponse> {
  const parsed = validateSchema(platformPatchSchema, data)
  if ('error' in parsed) return parsed.error
  const found = await findOwnPlatform(id, clinicId)
  if ('error' in found) return found.error
  const { display_name: name } = parsed.data
  const repeated = name ? await repeatedPlatform(clinicId, name, id) : null
  if (repeated) return repeated.error
  const changes = { ...parsed.data, updated_at: new Date().toISOString() }
  await patchConvexDocumentByLegacyId('categories', id, changes)
  return NextResponse.json({ data: { ...found.platform, ...changes } })
}

/** Deletes a platform of the clinic, unless its campaigns or patients would be left without it. */
export async function deletePlatform(id: string, clinicId: string): Promise<NextResponse> {
  const found = await findOwnPlatform(id, clinicId)
  if ('error' in found) return found.error
  const { platform } = found
  const [campaigns, patients] = await Promise.all([
    readClinicTable('marketing_campaigns', clinicId),
    readClinicTable('patients', clinicId),
  ])
  const uses = {
    campaigns: campaigns.filter((row) => row.platform_id === platform.id).length,
    patients: patients.filter((row) => row.platform_id === platform.id).length,
  }
  if (uses.campaigns + uses.patients > 0) {
    return failure(409, 'PLATFORM_IN_USE', 'The platform is in use', uses).error
  }
  await deleteConvexDocumentByLegacyId('categories', id)
  return NextResponse.json({ success: true })
}

/**
 * Deletes a campaign with its channels and history. Expenses, leads and conversations are
 * kept without it. Patients that came from it would lose where they came from, so it stays.
 */
export async function deleteCampaign(campaign: StoredRow, clinicId: string): Promise<Failure | null> {
  const patients = await readClinicTable('patients', clinicId)
  const count = patients.filter((patient) => patient.campaign_id === campaign.id).length
  if (count > 0) {
    return failure(400, 'CAMPAIGN_HAS_PATIENTS', 'Cannot delete campaign with associated patients', { patients: count })
  }

  const before = new Map<string, StoredRow>([[`marketing_campaigns/${campaign.id}`, campaign]])
  const operations: RowOperation[] = []
  const linked = async (table: string, rows: Promise<StoredRow[]>) =>
    (await rows).filter((row) => isLinkedTo(row as CampaignLink, String(campaign.id))).map((row) => {
      before.set(`${table}/${row.id}`, row)
      return row
    })
  for (const row of await linked('expenses', readClinicTable('expenses', clinicId))) {
    // One that is shared among several keeps the parts of the others
    operations.push({ op: 'put', table: 'expenses', row: { ...row, ...withoutCampaign(row as CampaignLink, String(campaign.id)) } })
  }
  for (const table of ['leads', 'inbox_conversations']) {
    for (const row of await linked(table, readClinicTable(table, clinicId))) {
      operations.push({ op: 'put', table, row: { ...row, campaign_id: null } })
    }
  }
  for (const table of ['marketing_campaign_channels', 'marketing_campaign_status_history']) {
    const all = (listConvexTable(table) as Promise<Row[]>).then((rows) => rows.map(toStoredRow))
    for (const { id } of await linked(table, all)) operations.push({ op: 'delete', table, id })
  }
  operations.push({ op: 'delete', table: 'marketing_campaigns', id: campaign.id })
  await applyAllOrNothing(operations, (table, id) => before.get(`${table}/${id}`))
  return null
}
