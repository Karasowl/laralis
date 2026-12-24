import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { setClinicIdCookie } from '@/lib/clinic'
import { convexUserHasClinicAccess, getConvexDocumentByLegacyId } from '@/lib/convex/server'
import { ensureCurrentClinic, listVisibleClinics, withFirst } from '@/lib/security/visible-clinics'
import type { ApiResponse } from '@/lib/types'
import { readJson, validateSchema } from '@/lib/validation'
import { getAccessibleWorkspaceIds, userCanAccessWorkspace } from '@/lib/workspace-access'

// QA route contract: @qa-context-route authenticated clinic list and active-clinic selection.
export const dynamic = 'force-dynamic'

const selectClinicSchema = z.object({
  clinicId: z.string().uuid(),
})

const workspaceQuerySchema = z.object({
  workspaceId: z.string().uuid().optional(),
})

/** GET /api/clinics - Clinics the person can open, all of them or those of one workspace. */
export async function GET(request: Request) {
  try {
    const cookieStore = cookies()
    const query = validateSchema(workspaceQuerySchema, {
      workspaceId: new URL(request.url).searchParams.get('workspaceId') ?? undefined,
    })
    if ('error' in query) return query.error
    const { workspaceId } = query.data

    const { user } = await getCurrentUser(cookieStore)
    if (!user) {
      return NextResponse.json<ApiResponse<null>>(
        { error: 'Unauthorized', message: 'User not authenticated' },
        { status: 401 }
      )
    }
    if (workspaceId && !(await userCanAccessWorkspace(user.id, workspaceId))) {
      return NextResponse.json<ApiResponse<null>>({ error: 'Workspace not found or unauthorized' }, { status: 404 })
    }

    const workspaceIds = workspaceId ? [workspaceId] : await getAccessibleWorkspaceIds(user.id)
    const clinics = await listVisibleClinics(user.id, workspaceIds)
    const selected = cookieStore.get('clinicId')?.value
    const current = await ensureCurrentClinic(cookieStore, clinics)
    // Without a selection the screens take the first one, so it has to be the current one.
    return NextResponse.json({ data: current === selected ? clinics : withFirst(clinics, current) })
  } catch (error) {
    console.error('Unexpected error fetching clinics:', error)
    return NextResponse.json<ApiResponse<null>>({ error: 'Internal server error' }, { status: 500 })
  }
}

/** POST /api/clinics - Selects the clinic to work with. */
export async function POST(request: Request) {
  try {
    const bodyResult = await readJson(request)
    if ('error' in bodyResult) return bodyResult.error
    const parsed = validateSchema(selectClinicSchema, bodyResult.data)
    if ('error' in parsed) return parsed.error
    const { clinicId } = parsed.data

    const cookieStore = cookies()
    const { user } = await getCurrentUser(cookieStore)
    if (!user) return NextResponse.json<ApiResponse<null>>({ error: 'Unauthorized' }, { status: 401 })

    if (!(await convexUserHasClinicAccess(user.id, clinicId))) {
      return NextResponse.json<ApiResponse<null>>({ error: 'Access denied to clinic' }, { status: 403 })
    }

    const clinic = (await getConvexDocumentByLegacyId('clinics', clinicId)) as { workspace_id?: string } | null
    if (!clinic?.workspace_id) {
      return NextResponse.json<ApiResponse<null>>({ error: 'Failed to resolve clinic workspace' }, { status: 500 })
    }

    setClinicIdCookie(clinicId, cookieStore)
    // Not httpOnly: the browser reads it to know which workspace is open.
    cookieStore.set('workspaceId', clinic.workspace_id, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 30,
      path: '/',
    })
    return NextResponse.json<ApiResponse<null>>({ message: 'Clinic selected successfully' })
  } catch (error) {
    console.error('Error setting clinic:', error)
    return NextResponse.json<ApiResponse<null>>({ error: 'Internal server error' }, { status: 500 })
  }
}
