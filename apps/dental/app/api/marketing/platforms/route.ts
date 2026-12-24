import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { upsertConvexDocumentByLegacyId } from '@/lib/convex/server'
import { clinicActor } from '@/lib/security/clinic-actor'
import { validateSchema } from '@/lib/validation'
import { deletePlatform, readChange, readPlatforms, repeatedPlatform, serverError, updatePlatform } from '../store'

export const dynamic = 'force-dynamic'

const createPlatformSchema = z.object({
  display_name: z.string().trim().min(1).max(80),
  name: z.string().trim().max(80).nullable().optional(),
})
const idSchema = z.object({ id: z.string().uuid() })

/** GET /api/marketing/platforms?active=true - Those of the system and those of the clinic. */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl
    const actor = await clinicActor('campaigns.view', searchParams.get('clinicId'))
    if ('error' in actor) return actor.error
    const platforms = await readPlatforms(actor.clinicId)
    const activeOnly = searchParams.get('active') === 'true'
    return NextResponse.json({ data: platforms.filter((platform) => !activeOnly || platform.is_active === true) })
  } catch (error) {
    return serverError('list platforms', error)
  }
}

export async function POST(request: NextRequest) {
  try {
    const change = await readChange(request, 'campaigns.create')
    if ('error' in change) return change.error
    const parsed = validateSchema(createPlatformSchema, change.data)
    if ('error' in parsed) return parsed.error
    const { display_name, name } = parsed.data
    const repeated = await repeatedPlatform(change.clinicId, display_name)
    if (repeated) return repeated.error

    const now = new Date().toISOString()
    const platform = {
      id: crypto.randomUUID(),
      clinic_id: change.clinicId,
      entity_type: 'marketing_platform',
      name: name || display_name.toLowerCase().replace(/\s+/g, '_'),
      display_name,
      is_system: false,
      is_active: true,
      created_at: now,
      updated_at: now,
    }
    await upsertConvexDocumentByLegacyId('categories', platform.id, platform)
    return NextResponse.json({ data: platform })
  } catch (error) {
    return serverError('create platform', error)
  }
}

/** PUT and DELETE with the id in the body. The same as /api/marketing/platforms/[id]. */
export async function PUT(request: NextRequest) {
  try {
    const change = await readChange(request, 'campaigns.edit')
    if ('error' in change) return change.error
    const parsed = validateSchema(idSchema, change.data)
    return 'error' in parsed ? parsed.error : await updatePlatform(parsed.data.id, change.clinicId, change.data)
  } catch (error) {
    return serverError('update platform', error)
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const change = await readChange(request, 'campaigns.delete')
    if ('error' in change) return change.error
    const parsed = validateSchema(idSchema, change.data)
    return 'error' in parsed ? parsed.error : await deletePlatform(parsed.data.id, change.clinicId)
  } catch (error) {
    return serverError('delete platform', error)
  }
}
