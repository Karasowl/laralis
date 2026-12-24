/** Who is asking Lara, and about which clinic. Every route of Lara starts here. */
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { resolveClinicContext } from '@/lib/clinic'
import { userHasPermission, type Permission } from '@/lib/permissions'

export type LaraAccess = { clinicId: string; userId: string; denied?: undefined } | { denied: NextResponse }

/**
 * `resolveClinicContext` falls back to the active clinic when the person cannot use the one they
 * asked about. Here that is a refusal: numbers of another clinic would look right and be wrong.
 */
export async function laraAccess(
  requestedClinicId: string | null | undefined,
  permissions: Permission[],
  need: 'all' | 'any' = 'all'
): Promise<LaraAccess> {
  const context = await resolveClinicContext({ requestedClinicId, cookieStore: cookies() })
  if ('error' in context) {
    return { denied: NextResponse.json({ error: context.error.message }, { status: context.error.status }) }
  }
  const { clinicId, userId } = context
  if (requestedClinicId && requestedClinicId !== clinicId) {
    return { denied: NextResponse.json({ error: 'You do not have access to this clinic' }, { status: 403 }) }
  }
  const checks = await Promise.all(permissions.map((permission) => userHasPermission(userId, clinicId, permission)))
  const missing = permissions.filter((_, index) => !checks[index])
  if (need === 'all' ? missing.length > 0 : missing.length === permissions.length) {
    return {
      denied: NextResponse.json(
        { error: 'Forbidden', message: `Missing permissions: ${missing.join(', ')}` },
        { status: 403 }
      ),
    }
  }
  return { clinicId, userId }
}
