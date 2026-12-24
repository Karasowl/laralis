import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { resolveClinicContext } from '@/lib/clinic'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { resetClinic } from '@/lib/snapshots'
import { readJson, validateSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const resetSchema = z.object({
  resetType: z.enum(['initial_setup', 'all_data']),
  // The clinic on the screen. The cookie can point to another one when there are two tabs.
  clinicId: z.string().uuid().optional(),
})

const INITIAL_SETUP_RESET_DISABLED_MESSAGE =
  'Initial setup cancellation no longer deletes server data. Sign out and resume setup later.'

/** Empties the clinic the person is looking at. Other clinics and workspaces are not touched. */
export async function POST(request: NextRequest) {
  try {
    const cookieStore = cookies()
    const { user } = await getCurrentUser(cookieStore)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(resetSchema, body.data)
    if ('error' in parsed) return parsed.error
    const { resetType, clinicId } = parsed.data

    if (resetType === 'initial_setup') {
      return NextResponse.json(
        { error: INITIAL_SETUP_RESET_DISABLED_MESSAGE, code: 'INITIAL_SETUP_RESET_DISABLED' },
        { status: 410 }
      )
    }
    if (!clinicId) return NextResponse.json({ error: 'No clinic found for reset' }, { status: 400 })

    const context = await resolveClinicContext({ requestedClinicId: clinicId, cookieStore })
    if ('error' in context) {
      return NextResponse.json({ error: context.error.message }, { status: context.error.status })
    }
    // resolveClinicContext falls back to another clinic of the person when this one is not theirs.
    if (context.clinicId !== clinicId) {
      return NextResponse.json({ error: 'Clinic access denied' }, { status: 403 })
    }
    const forbidden = await forbiddenIfMissingPermission(context.userId, clinicId, 'export_import.import')
    if (forbidden) return forbidden

    return NextResponse.json({ success: true, deleted: await resetClinic(clinicId) })
  } catch (error) {
    console.error('[reset] Failed, nothing was deleted:', error)
    return NextResponse.json({ error: 'Failed to reset data' }, { status: 500 })
  }
}
