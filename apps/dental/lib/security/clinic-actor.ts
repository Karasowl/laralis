import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { resolveClinicContext } from '@/lib/clinic'
import { forbiddenIfMissingPermission, type Permission } from '@/lib/permissions'

export interface ClinicActor {
  userId: string
  clinicId: string
}

/** Who is asking and for which clinic, once their permission is checked. */
export async function clinicActor(
  permission: Permission,
  requestedClinicId?: string | null
): Promise<ClinicActor | { error: NextResponse }> {
  const requested = requestedClinicId || null
  const context = await resolveClinicContext({ requestedClinicId: requested, cookieStore: cookies() })
  if ('error' in context) {
    return { error: NextResponse.json({ error: context.error.message }, { status: context.error.status }) }
  }

  const { userId, clinicId } = context
  // resolveClinicContext falls back to another clinic of the person when this one is not
  // theirs, and what they asked would be read or stored in the wrong place.
  if (requested && requested !== clinicId) {
    return { error: NextResponse.json({ error: 'Clinic access denied', code: 'ACCESS_DENIED' }, { status: 403 }) }
  }
  const forbidden = await forbiddenIfMissingPermission(userId, clinicId, permission)
  return forbidden ? { error: forbidden } : { userId, clinicId }
}
