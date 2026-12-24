import { NextResponse } from 'next/server'
import { withPermission } from '@/lib/middleware/with-permission'
import { conversationFromRequest, updateConversation } from '../store'

export const POST = withPermission('inbox.view', async (request, { clinicId }) => {
  const found = await conversationFromRequest(request, clinicId)
  if ('error' in found) return found.error
  const { conversation } = found
  if (!conversation.unread_count) return NextResponse.json({ data: conversation })

  return NextResponse.json({ data: await updateConversation(conversation, { unread_count: 0 }) })
})
