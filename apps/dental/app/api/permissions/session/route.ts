import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { accessibleWorkspaces, canEnterClinic, rowId, type AccessRow } from '@/convex/lib/accessRules'
import { getCurrentUser } from '@/lib/auth/current-user'
import { getUserAccess, isInvalidSessionError } from '@/lib/auth/request-access'
import { resolveClinicContext } from '@/lib/clinic'
import { describePermissions } from '@/lib/permissions/effective'

export const dynamic = 'force-dynamic'

// QA route contract: @qa-self-service-route authenticated current-user session bootstrap.
/**
 * GET /api/permissions/session
 *
 * Everything the app needs before showing a screen, in one request: who is signed in, their
 * workspaces and clinics, the active clinic and what they can do in it. It used to take four
 * requests, each waiting for the one before. A tab in another clinic than the cookie asks for its own
 * with ?clinicId=.
 */
export async function GET(request: Request) {
  const cookieStore = cookies()
  const requestedClinicId = new URL(request.url).searchParams.get('clinicId')

  try {
    const { user, error } = await getCurrentUser(cookieStore)
    if (!user) {
      // Convex not answering is not the same as being signed out.
      const signedOut = isInvalidSessionError(error)
      return NextResponse.json({ error: signedOut ? 'Unauthorized' : 'Service unavailable' }, { status: signedOut ? 401 : 503 })
    }

    const access = await getUserAccess(user.id)
    const context = await resolveClinicContext({ requestedClinicId, cookieStore, canMove: true })
    if ('error' in context && context.error.status !== 403) {
      return NextResponse.json({ error: context.error.message }, { status: context.error.status })
    }

    return NextResponse.json({
      user,
      workspaces: accessibleWorkspaces(access).map(toPublicRow),
      clinics: access.clinics
        .filter((clinic) => clinic.is_active !== false && canEnterClinic(access, rowId(clinic)))
        .map(toPublicRow)
        .sort((left, right) => String(left.name ?? '').localeCompare(String(right.name ?? ''))),
      access: 'error' in context ? null : describePermissions(access, context.clinicId),
    })
  } catch (error) {
    console.error('[permissions] Failed loading the session:', error)
    return NextResponse.json({ error: 'Service unavailable' }, { status: 503 })
  }
}

function toPublicRow({ legacyId, ...row }: AccessRow): AccessRow {
  return { ...row, id: row.id ?? legacyId }
}
