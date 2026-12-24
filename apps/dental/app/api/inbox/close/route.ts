import { NextResponse } from 'next/server'
import { withPermission } from '@/lib/middleware/with-permission'
import { conversationFromRequest, updateConversation } from '../store'

export const POST = withPermission('inbox.close', async (request, { clinicId }) => {
  const found = await conversationFromRequest(request, clinicId)
  if ('error' in found) return found.error
  const { conversation } = found
  if (conversation.status === 'closed') return NextResponse.json({ data: conversation })

  const data = await updateConversation(conversation, { status: 'closed', ended_at: new Date().toISOString() })
  return NextResponse.json({ data })
})
