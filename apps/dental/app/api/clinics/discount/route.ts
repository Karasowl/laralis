import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getConvexDocumentByLegacyId, patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import { clinicActor } from '@/lib/security/clinic-actor'
import { readJson } from '@/lib/validation'

export const dynamic = 'force-dynamic'

const NO_DISCOUNT = { enabled: false, type: 'percentage', value: 0 }

const globalDiscountSchema = z.object({
  enabled: z.boolean(),
  type: z.enum(['percentage', 'fixed']),
  value: z.number().min(0)
}).refine((data) => {
  if (data.type === 'percentage' && data.value > 100) {
    return false
  }
  return true
}, {
  message: 'Percentage discount cannot exceed 100%',
  path: ['value']
})

/** The discount that the clinic applies to all its services. */
export async function GET(request: NextRequest) {
  try {
    const actor = await clinicActor('services.view', request.nextUrl.searchParams.get('clinicId'))
    if ('error' in actor) return actor.error
    const clinic = (await getConvexDocumentByLegacyId('clinics', actor.clinicId)) as Record<string, unknown> | null
    return NextResponse.json({ data: clinic?.global_discount_config || NO_DISCOUNT })
  } catch (error) {
    console.error('Unexpected error in GET /api/clinics/discount:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = globalDiscountSchema.safeParse(body.data)
    if (!parsed.success) {
      const message = parsed.error.errors.map((issue) => issue.message).join(', ')
      return NextResponse.json({ error: 'Validation failed', message }, { status: 400 })
    }

    const actor = await clinicActor('settings.edit')
    if ('error' in actor) return actor.error
    await patchConvexDocumentByLegacyId('clinics', actor.clinicId, {
      global_discount_config: parsed.data,
      updated_at: new Date().toISOString(),
    })
    return NextResponse.json({ message: 'Global discount configuration updated successfully', data: parsed.data })
  } catch (error) {
    console.error('Unexpected error in PUT /api/clinics/discount:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
