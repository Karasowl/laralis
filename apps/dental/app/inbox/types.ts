export type ConversationStatus = 'bot' | 'pending' | 'in_progress' | 'closed'

export interface InboxConversation {
  id: string
  channel: string
  contact_address: string
  contact_name: string | null
  status: ConversationStatus
  conversation_state: string | null
  assigned_user_id: string | null
  last_message_at: string | null
  last_message_preview: string | null
  unread_count: number
  created_at: string
  marketing_campaigns?: { id: string; name: string } | null
  leads?: { id: string; full_name: string | null; phone: string | null; email: string | null; status: string | null } | null
  patients?: { id: string; first_name: string | null; last_name: string | null } | null
}

export interface InboxMessage {
  id: string
  content: string
  direction: 'inbound' | 'outbound'
  created_at: string
  metadata?: { provider_error?: string | null } | null
}

export type InboxAction = 'assign' | 'toggle-bot' | 'transfer' | 'close'

/** The phone without the prefix that Twilio adds. */
export const contactAddress = (conversation: InboxConversation) =>
  String(conversation.contact_address ?? '').replace(/^whatsapp:/i, '')

/** What the clinic calls them: as a patient, as they said they are called, or their phone. */
export function conversationName({ patients, leads, contact_name: contact, ...conversation }: InboxConversation): string {
  const patient = `${patients?.first_name ?? ''} ${patients?.last_name ?? ''}`.trim()
  return patient || leads?.full_name?.trim() || contact?.trim() || contactAddress(conversation as InboxConversation)
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Finds without caring about accents or capitals, also by the digits of the phone. */
export function searchConversations(conversations: InboxConversation[], search: string): InboxConversation[] {
  const wanted = plain(search.trim())
  if (!wanted) return conversations
  const digits = wanted.replace(/[\s()+-]/g, '')
  return conversations.filter((conversation) => {
    const texts = [
      conversationName(conversation),
      conversation.contact_name,
      conversation.last_message_preview,
      conversation.marketing_campaigns?.name,
    ]
    return (
      texts.some((text) => text && plain(text).includes(wanted)) ||
      (/^\d{3,}$/.test(digits) && contactAddress(conversation).replace(/\D/g, '').includes(digits))
    )
  })
}
