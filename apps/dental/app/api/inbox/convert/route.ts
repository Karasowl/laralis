import { NextResponse } from 'next/server'
import { z } from 'zod'
import { withAllPermissions } from '@/lib/middleware/with-permission'
import { readJson, validateSchema } from '@/lib/validation'
import { convertLead, findConversation } from '../store'

const schema = z.object({
  conversationId: z.string().uuid(),
  firstName: z.string().trim().min(1).max(120),
  lastName: z.string().trim().min(1).max(120).optional().nullable(),
  email: z.string().trim().email().optional().nullable(),
  phone: z.string().trim().min(4).max(40).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
})

/**
 * Promote a lead to a patient and link the conversation to that patient.
 * Idempotent: if the lead is already converted we return the existing
 * patient instead of duplicating it.
 */
export const POST = withAllPermissions(
  ['inbox.view', 'patients.create'],
  async (request, { clinicId }) => {
    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(schema, body.data, 'Invalid payload')
    if ('error' in parsed) return parsed.error

    const { conversationId, ...person } = parsed.data
    const found = await findConversation(conversationId, clinicId)
    if ('error' in found) return found.error

    const result = await convertLead(found.conversation, person)
    if ('duplicate' in result) {
      return NextResponse.json({ error: result.duplicate, data: result.data }, { status: 409 })
    }
    return NextResponse.json({ data: result })
  }
)
