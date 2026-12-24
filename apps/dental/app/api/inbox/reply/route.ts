import { NextResponse } from 'next/server'
import { z } from 'zod'
import { withPermission } from '@/lib/middleware/with-permission'
import { isQaNotificationMockRequest } from '@/lib/notifications/qa'
import { sendWhatsAppMessage } from '@/lib/whatsapp/service'
import type { SendMessageResult } from '@/lib/whatsapp/types'
import { readJson, validateSchema } from '@/lib/validation'
import { closedConversation, findConversation, storeReply } from '../store'

const schema = z.object({
  conversationId: z.string().uuid(),
  content: z.string().trim().min(1),
})

export const POST = withPermission('inbox.reply', async (request, { clinicId, userId }) => {
  const body = await readJson(request)
  if ('error' in body) return body.error
  const parsed = validateSchema(schema, body.data, 'Invalid payload')
  if ('error' in parsed) return parsed.error

  const { conversationId, content } = parsed.data
  const found = await findConversation(conversationId, clinicId)
  if ('error' in found) return found.error
  const { conversation } = found

  if (conversation.status === 'closed') return closedConversation()
  if (conversation.channel !== 'whatsapp') {
    return NextResponse.json({ error: 'Unsupported channel' }, { status: 400 })
  }

  const sendResult: SendMessageResult = isQaNotificationMockRequest(request)
    ? { success: true, messageId: `qa-inbox-reply-${conversationId}-${Date.now()}`, status: 'sent' }
    : await sendWhatsAppMessage({ clinicId, recipientPhone: conversation.contact_address, content })

  const data = await storeReply({ conversation, userId, content, result: sendResult })

  if (!sendResult.success) {
    return NextResponse.json({ error: sendResult.error || 'Failed to send message', code: 'NOT_SENT', data }, { status: 502 })
  }
  return NextResponse.json({ data, sendResult })
})
