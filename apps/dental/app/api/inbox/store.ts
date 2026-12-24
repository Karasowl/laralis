/**
 * Reads and writes of the inbox on Convex. The WhatsApp webhook stores the incoming
 * conversations and messages in the same tables.
 */
import { NextResponse } from 'next/server'
import { z } from 'zod'
import {
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexTable,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { CLINIC_TIME_ZONE } from '@/lib/ai/data-tools/values'
import { buildAcquisitionUpdate } from '@/lib/patients/acquisition'
import { applyAllOrNothing, toStoredRow, type RowOperation } from '@/lib/snapshots'
import { readJson, validateSchema } from '@/lib/validation'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows of Convex, which has no types for them
export type InboxRow = Record<string, any>

const PREVIEW_LENGTH = 200

const clean = (document: InboxRow): InboxRow => toStoredRow(document)

const newestFirst = (left: InboxRow, right: InboxRow) =>
  String(right.last_message_at ?? right.created_at ?? '').localeCompare(
    String(left.last_message_at ?? left.created_at ?? '')
  )

const conversationSchema = z.object({ conversationId: z.string().uuid() })

/** The conversation, or the response that explains why it cannot be used from this clinic. */
export async function findConversation(
  conversationId: string,
  clinicId: string
): Promise<{ conversation: InboxRow } | { error: NextResponse }> {
  const document = (await getConvexDocumentByLegacyId('inbox_conversations', conversationId)) as InboxRow | null
  if (!document) {
    return { error: NextResponse.json({ error: 'Conversation not found' }, { status: 404 }) }
  }
  if (document.clinic_id !== clinicId) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }
  return { conversation: clean(document) }
}

/** Reads { conversationId } from the request and finds that conversation in the clinic. */
export async function conversationFromRequest(request: Request, clinicId: string) {
  const body = await readJson(request)
  if ('error' in body) return body
  const parsed = validateSchema(conversationSchema, body.data, 'Invalid payload')
  if ('error' in parsed) return parsed
  return findConversation(parsed.data.conversationId, clinicId)
}

export function closedConversation() {
  return NextResponse.json({ error: 'Conversation is closed', code: 'CONVERSATION_CLOSED' }, { status: 400 })
}

export async function updateConversation(conversation: InboxRow, changes: InboxRow): Promise<InboxRow> {
  const patch = { ...changes, updated_at: new Date().toISOString() }
  await patchConvexDocumentByLegacyId('inbox_conversations', conversation.id, patch)
  return { ...conversation, ...patch }
}

// Up to here it is cheaper to ask for each row than to read all the patients of the clinic.
const FEW_ROWS = 20

/** The rows of the clinic with these ids, by id. */
async function linkedRows(table: string, clinicId: string, ids: unknown[]): Promise<Map<string, InboxRow>> {
  const wanted = Array.from(new Set(ids.filter(Boolean).map(String)))
  const rows = (await (wanted.length > FEW_ROWS
    ? listConvexDocumentsByClinic(table, clinicId)
    : Promise.all(wanted.map((id) => getConvexDocumentByLegacyId(table, id))))) as Array<InboxRow | null>
  return new Map(rows.flatMap((row) => (row?.clinic_id === clinicId ? [[String(row.id), row] as const] : [])))
}

/** Conversations of a clinic, newest first, with the campaign, lead and patient the list shows. */
export async function listConversations(clinicId: string): Promise<InboxRow[]> {
  const conversations = (await listConvexDocumentsByClinic('inbox_conversations', clinicId)) as InboxRow[]
  const [campaignById, leadById, patientById] = await Promise.all([
    linkedRows('marketing_campaigns', clinicId, conversations.map((row) => row.campaign_id)),
    linkedRows('leads', clinicId, conversations.map((row) => row.lead_id)),
    linkedRows('patients', clinicId, conversations.map((row) => row.patient_id)),
  ])

  return conversations
    .map((document) => {
      const conversation = clean(document)
      const campaign = campaignById.get(String(conversation.campaign_id))
      const lead = leadById.get(String(conversation.lead_id))
      const patient = patientById.get(String(conversation.patient_id))
      return {
        ...conversation,
        marketing_campaigns: campaign ? { id: campaign.id, name: campaign.name } : null,
        leads: lead
          ? {
              id: lead.id,
              full_name: lead.full_name ?? null,
              phone: lead.phone ?? null,
              email: lead.email ?? null,
              status: lead.status ?? null,
              converted_patient_id: lead.converted_patient_id ?? null,
            }
          : null,
        patients: patient
          ? {
              id: patient.id,
              first_name: patient.first_name ?? null,
              last_name: patient.last_name ?? null,
              phone: patient.phone ?? null,
            }
          : null,
      }
    })
    .sort(newestFirst)
}

/** Messages of a conversation, oldest first. */
export async function listMessages(conversationId: string): Promise<InboxRow[]> {
  const documents = (await listConvexTable('inbox_messages')) as InboxRow[]
  return documents
    .filter((document) => document.conversation_id === conversationId)
    .map(clean)
    .sort((left, right) => String(left.created_at ?? '').localeCompare(String(right.created_at ?? '')))
}

/**
 * Stores what a person of the clinic answered and moves the conversation to them. It also
 * does what the update_inbox_conversation_stats trigger did in Postgres.
 */
export async function storeReply(params: {
  conversation: InboxRow
  userId: string
  content: string
  result: { success: boolean; messageId?: string; status?: string; error?: string }
}): Promise<InboxRow> {
  const { conversation, userId, content, result } = params
  const now = new Date().toISOString()
  const message = {
    id: crypto.randomUUID(),
    conversation_id: conversation.id,
    role: 'agent',
    sender_user_id: userId,
    content,
    direction: 'outbound',
    message_type: 'text',
    channel_message_id: result.messageId ?? null,
    metadata: { provider_status: result.status ?? null, provider_error: result.error ?? null },
    created_at: now,
  }
  await upsertConvexDocumentByLegacyId('inbox_messages', message.id, message)
  await updateConversation(conversation, {
    status: 'in_progress',
    assigned_user_id: conversation.assigned_user_id || userId,
    last_message_at: now,
    last_message_preview: content.slice(0, PREVIEW_LENGTH),
  })
  return message
}

// The clinics are in Mexico: after 18:00 the UTC date is already tomorrow.
const dayInMexico = (moment: unknown) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TIME_ZONE }).format(new Date(String(moment)))

const sameText = (left: unknown, right: unknown) =>
  Boolean(left) && String(left).trim().toLowerCase() === String(right ?? '').trim().toLowerCase()

type Person = {
  firstName: string
  lastName?: string | null
  email?: string | null
  phone?: string | null
  notes?: string | null
}

/**
 * Creates the patient of a lead and links the lead and the conversation to it. If the lead
 * is already a patient, it returns that patient instead of creating another one.
 */
export async function convertLead(conversation: InboxRow, person: Person) {
  const lead = conversation.lead_id
    ? ((await getConvexDocumentByLegacyId('leads', conversation.lead_id)) as InboxRow | null)
    : null

  const linkedId = conversation.patient_id || lead?.converted_patient_id
  if (linkedId) {
    const linked = (await getConvexDocumentByLegacyId('patients', linkedId)) as InboxRow | null
    // A patient deleted later does not count: the lead can be converted again.
    if (linked) {
      const updated =
        conversation.patient_id === linkedId ? conversation : await updateConversation(conversation, { patient_id: linkedId })
      return { patient: clean(linked), conversation: updated, alreadyLinked: true }
    }
  }

  const name = `${person.firstName} ${person.lastName ?? ''}`.trim()
  const email = person.email || lead?.email || null
  const patients = (await listConvexDocumentsByClinic('patients', conversation.clinic_id)) as InboxRow[]
  if (email && patients.some((patient) => sameText(patient.email, email))) {
    return { duplicate: 'DUPLICATE_PATIENT_EMAIL', data: { email } }
  }
  if (patients.some((patient) => sameText(`${patient.first_name ?? ''} ${patient.last_name ?? ''}`, name))) {
    return { duplicate: 'DUPLICATE_PATIENT_NAME', data: { name } }
  }

  const now = new Date().toISOString()
  const patient = {
    id: crypto.randomUUID(),
    clinic_id: conversation.clinic_id,
    active: true,
    first_name: person.firstName,
    last_name: person.lastName ?? null,
    email,
    phone: person.phone || lead?.phone || null,
    notes: person.notes || null,
    ...buildAcquisitionUpdate({ campaign_id: lead?.campaign_id || conversation.campaign_id || null }),
    ...(lead?.source_id ? { source_id: lead.source_id } : {}),
    // They wrote, but have not come yet. It is filled when their first appointment is completed.
    first_visit_date: null,
    acquisition_date: dayInMexico(lead?.created_at ?? conversation.created_at ?? now),
    created_at: now,
    updated_at: now,
  }
  // The three together. A patient without its links would look like a duplicate the next time.
  // The conversation is read again because a message may have arrived.
  const found = await findConversation(String(conversation.id), String(conversation.clinic_id))
  const latest = 'error' in found ? conversation : found.conversation
  const updated: InboxRow = { ...latest, patient_id: patient.id, updated_at: now }
  const converted = { status: 'converted', converted_patient_id: patient.id, converted_at: now, updated_at: now }
  const operations: RowOperation[] = [
    { op: 'put', table: 'patients', row: patient },
    ...(lead ? [{ op: 'put' as const, table: 'leads', row: { ...toStoredRow(lead), ...converted } }] : []),
    { op: 'put', table: 'inbox_conversations', row: { ...updated, id: String(conversation.id) } },
  ]
  const before: Record<string, InboxRow | null> = { leads: lead && toStoredRow(lead), inbox_conversations: latest }
  await applyAllOrNothing(operations, (table) => before[table])
  return { patient, conversation: updated, alreadyLinked: false }
}
