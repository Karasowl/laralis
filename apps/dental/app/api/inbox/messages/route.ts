import { NextResponse } from 'next/server'
import { withPermission } from '@/lib/middleware/with-permission'
import { validateSchema } from '@/lib/validation'
import { z } from 'zod'
import { findConversation, listMessages } from '../store'

export const dynamic = 'force-dynamic'

const querySchema = z.object({ conversationId: z.string().uuid() })

export const GET = withPermission('inbox.view', async (request, { clinicId }) => {
  const parsed = validateSchema(querySchema, {
    conversationId: request.nextUrl.searchParams.get('conversationId'),
  })
  if ('error' in parsed) return parsed.error

  const found = await findConversation(parsed.data.conversationId, clinicId)
  if ('error' in found) return found.error
  return NextResponse.json({ data: await listMessages(found.conversation.id) })
})
