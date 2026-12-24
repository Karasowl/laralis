import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { patchConvexDocumentByLegacyId, upsertConvexDocumentByLegacyId } from '@/lib/convex/server'
import { clinicActor } from '@/lib/security/clinic-actor'
import { validateSchema } from '@/lib/validation'
import {
  failure,
  findCampaign,
  findVisiblePlatform,
  readCampaigns,
  readChange,
  repeatedCampaign,
  serverError,
} from '../store'

export const dynamic = 'force-dynamic'

const createCampaignSchema = z.object({
  platform_id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().max(120).nullable().optional(),
})

const updateCampaignSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120).optional(),
  code: z.string().trim().max(120).nullable().optional(),
  is_active: z.boolean().optional(),
  is_archived: z.boolean().optional(),
})

/** GET /api/marketing/campaigns?active=true&includeArchived=true&platformId=xxx */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl
    const actor = await clinicActor('campaigns.view', searchParams.get('clinicId'))
    if ('error' in actor) return actor.error

    const data = await readCampaigns(actor.clinicId, {
      activeOnly: searchParams.get('active') === 'true',
      includeArchived: searchParams.get('includeArchived') === 'true',
      platformId: searchParams.get('platformId'),
    })
    return NextResponse.json({ data })
  } catch (error) {
    return serverError('list campaigns', error)
  }
}

export async function POST(request: NextRequest) {
  try {
    const change = await readChange(request, 'campaigns.create')
    if ('error' in change) return change.error
    const parsed = validateSchema(createCampaignSchema, change.data)
    if ('error' in parsed) return parsed.error
    const { platform_id, name, code } = parsed.data

    if (!(await findVisiblePlatform(platform_id, change.clinicId))) {
      return failure(400, 'PLATFORM_NOT_FOUND', 'Invalid platform_id').error
    }
    const repeated = await repeatedCampaign(change.clinicId, { name, platform_id })
    if (repeated) return repeated.error
    const now = new Date().toISOString()
    const campaign = {
      id: crypto.randomUUID(),
      clinic_id: change.clinicId,
      platform_id,
      name,
      code: code || null,
      is_active: true,
      is_archived: false,
      created_at: now,
      updated_at: now,
    }
    await upsertConvexDocumentByLegacyId('marketing_campaigns', campaign.id, campaign)
    return NextResponse.json({ data: campaign })
  } catch (error) {
    return serverError('create campaign', error)
  }
}

export async function PUT(request: NextRequest) {
  try {
    const change = await readChange(request, 'campaigns.edit')
    if ('error' in change) return change.error
    const parsed = validateSchema(updateCampaignSchema, change.data)
    if ('error' in parsed) return parsed.error
    const { id, ...patch } = parsed.data

    const found = await findCampaign(id, change.clinicId)
    if ('error' in found) return found.error
    const repeated = patch.name ? await repeatedCampaign(change.clinicId, { ...found.campaign, name: patch.name }) : null
    if (repeated) return repeated.error
    const changes = { ...patch, updated_at: new Date().toISOString() }
    await patchConvexDocumentByLegacyId('marketing_campaigns', id, changes)
    return NextResponse.json({ data: { ...found.campaign, ...changes } })
  } catch (error) {
    return serverError('update campaign', error)
  }
}
