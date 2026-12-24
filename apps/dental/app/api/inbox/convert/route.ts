import { NextResponse } from 'next/server'
import { z } from 'zod'
import { duplicatePatient } from '@/app/api/patients/errors'
import { withAllPermissions } from '@/lib/middleware/with-permission'
import { userHasPermission } from '@/lib/permissions/check'
import { readJson, validateSchema } from '@/lib/validation'
import { convertLead, findConversation } from '../store'

const schema = z.object({
  conversationId: z.string().uuid(),
  firstName: z.string().trim().min(1).max(120),
  lastName: z.string().trim().min(1).max(120).optional().nullable(),
  email: z.string().trim().email().optional().nullable(),
  phone: z.string().trim().min(4).max(40).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  allowSameName: z.boolean().optional(),
})

/**
 * Promote a lead to a patient and link the conversation to that patient.
 * Idempotent: if the lead is already converted we return the existing
 * patient instead of duplicating it.
 *
 * Two people can have the same name. The answer says who has it already, and the same request
 * is saved once it comes with `allowSameName`.
 */
export const POST = withAllPermissions(
  ['inbox.view', 'patients.create'],
  async (request, { clinicId, userId }) => {
    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(schema, body.data, 'Invalid payload')
    if ('error' in parsed) return parsed.error

    const { conversationId, ...person } = parsed.data
    const found = await findConversation(conversationId, clinicId)
    if ('error' in found) return found.error

    const [result, canSeePatients] = await Promise.all([
      convertLead(found.conversation, person),
      userHasPermission(userId, clinicId, 'patients.view'),
    ])
    if (result.duplicate) {
      const { code, patients } = result.duplicate
      // Whose email it is stays out, because who converts may not be allowed to see the patients
      if (code === 'DUPLICATE_PATIENT_EMAIL') {
        return NextResponse.json({ error: code, data: { email: patients[0].email } }, { status: 409 })
      }
      return duplicatePatient(result.duplicate, canSeePatients)
    }
    const patient = canSeePatients ? result.patient : { id: result.patient.id }
    return NextResponse.json({ data: { ...result, patient } })
  }
)
