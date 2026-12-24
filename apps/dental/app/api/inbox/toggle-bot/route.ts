import { NextResponse } from 'next/server'
import { withPermission } from '@/lib/middleware/with-permission'
import { closedConversation, conversationFromRequest, updateConversation } from '../store'

export const POST = withPermission('inbox.assign', async (request, { clinicId, userId }) => {
  const found = await conversationFromRequest(request, clinicId)
  if ('error' in found) return found.error
  const { conversation } = found
  if (conversation.status === 'closed') return closedConversation()

  const takesOver = conversation.status === 'bot'
  const data = await updateConversation(conversation, {
    status: takesOver ? 'in_progress' : 'bot',
    assigned_user_id: takesOver ? conversation.assigned_user_id || userId : conversation.assigned_user_id ?? null,
  })
  return NextResponse.json({ data })
})
