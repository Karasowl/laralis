import { NextResponse } from 'next/server'
import { withPermission } from '@/lib/middleware/with-permission'
import { closedConversation, conversationFromRequest, updateConversation } from '../store'

export const POST = withPermission('inbox.assign', async (request, { clinicId, userId }) => {
  const found = await conversationFromRequest(request, clinicId)
  if ('error' in found) return found.error
  if (found.conversation.status === 'closed') return closedConversation()

  const data = await updateConversation(found.conversation, { status: 'in_progress', assigned_user_id: userId })
  return NextResponse.json({ data })
})
