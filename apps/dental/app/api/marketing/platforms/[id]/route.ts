import { NextRequest } from 'next/server'
import { clinicActor } from '@/lib/security/clinic-actor'
import { deletePlatform, readChange, serverError, updatePlatform } from '../../store'

export const dynamic = 'force-dynamic'

type Params = { params: { id: string } }

export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const change = await readChange(request, 'campaigns.edit')
    return 'error' in change ? change.error : await updatePlatform(params.id, change.clinicId, change.data)
  } catch (error) {
    return serverError('update platform', error)
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const actor = await clinicActor('campaigns.delete')
    return 'error' in actor ? actor.error : await deletePlatform(params.id, actor.clinicId)
  } catch (error) {
    return serverError('delete platform', error)
  }
}
