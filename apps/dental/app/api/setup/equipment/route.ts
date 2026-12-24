import { NextResponse } from 'next/server'
import { isAnotherClinic, permissionError, unexpectedError } from '@/app/api/assets/clinic-error'
import { patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import { withPermission } from '@/lib/middleware/with-permission'

export const dynamic = 'force-dynamic'

/** Whoever can add assets says that the clinic owns none, and the guide goes on without the first one */
export const POST = withPermission('assets.create', async (request, { clinicId }) => {
  if (isAnotherClinic(request.nextUrl.searchParams.get('clinicId'), clinicId)) return permissionError()
  try {
    const answer = { no_own_equipment: true }
    await patchConvexDocumentByLegacyId('clinics', clinicId, { ...answer, updated_at: new Date().toISOString() })
    return NextResponse.json({ data: answer })
  } catch (error) {
    console.error('Unexpected error in POST /api/setup/equipment:', error)
    return unexpectedError()
  }
})
