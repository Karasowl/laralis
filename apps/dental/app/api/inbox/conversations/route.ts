import { NextResponse } from 'next/server'
import { withPermission } from '@/lib/middleware/with-permission'
import { listConversations } from '../store'

export const dynamic = 'force-dynamic'

export const GET = withPermission('inbox.view', async (_request, { clinicId }) => {
  return NextResponse.json({ data: await listConversations(clinicId) })
})
