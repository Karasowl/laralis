import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import { clinicActor } from '@/lib/security/clinic-actor'
import { validateSchema } from '@/lib/validation'
import {
  deleteCampaign,
  failure,
  findCampaign,
  findVisiblePlatform,
  readChange,
  repeatedCampaign,
  serverError,
} from '../../store'

export const dynamic = 'force-dynamic'

type Params = { params: { id: string } }

// Only these fields can change. The clinic of a campaign never does.
const campaignPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  code: z.string().trim().max(120).nullable().optional(),
  platform_id: z.string().uuid().optional(),
  is_active: z.boolean().optional(),
  is_archived: z.boolean().optional(),
  archived_at: z.string().datetime().nullable().optional(),
})

export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const actor = await clinicActor('campaigns.view')
    if ('error' in actor) return actor.error
    const found = await findCampaign(params.id, actor.clinicId)
    return 'error' in found ? found.error : NextResponse.json({ data: found.campaign })
  } catch (error) {
    return serverError('read campaign', error)
  }
}

/** PATCH /api/marketing/campaigns/[id] - Also archives it and brings it back, with archived_at. */
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const change = await readChange(request, 'campaigns.edit')
    if ('error' in change) return change.error
    const parsed = validateSchema(campaignPatchSchema, change.data)
    if ('error' in parsed) return parsed.error
    const patch = parsed.data

    const found = await findCampaign(params.id, change.clinicId)
    if ('error' in found) return found.error
    if (patch.platform_id && !(await findVisiblePlatform(patch.platform_id, change.clinicId))) {
      return failure(400, 'PLATFORM_NOT_FOUND', 'Invalid platform_id').error
    }
    const repeated = patch.name ? await repeatedCampaign(change.clinicId, { ...found.campaign, ...patch }) : null
    if (repeated) return repeated.error

    const now = new Date().toISOString()
    const changes = {
      ...patch,
      ...(patch.archived_at !== undefined ? { is_archived: Boolean(patch.archived_at) } : {}),
      ...(patch.archived_at === null ? { reactivated_at: now } : {}),
      updated_at: now,
    }
    await patchConvexDocumentByLegacyId('marketing_campaigns', params.id, changes)
    return NextResponse.json({ data: { ...found.campaign, ...changes } })
  } catch (error) {
    return serverError('update campaign', error)
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const actor = await clinicActor('campaigns.delete')
    if ('error' in actor) return actor.error
    const found = await findCampaign(params.id, actor.clinicId)
    if ('error' in found) return found.error
    const blocked = await deleteCampaign(found.campaign, actor.clinicId)
    return blocked ? blocked.error : NextResponse.json({ success: true })
  } catch (error) {
    return serverError('delete campaign', error)
  }
}
