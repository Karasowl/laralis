import { NextResponse } from 'next/server'
import { withPermission } from '@/lib/middleware/with-permission'
import { closedConversation, conversationFromRequest, updateConversation } from '../store'

export const POST = withPermission('inbox.transfer', async (request, { clinicId }) => {
  const found = await conversationFromRequest(request, clinicId)
  if ('error' in found) return found.error
  if (found.conversation.status === 'closed') return closedConversation()

  const data = await updateConversation(found.conversation, { status: 'pending', assigned_user_id: null })
  return NextResponse.json({ data })
})
