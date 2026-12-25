import { NextRequest, NextResponse } from 'next/server'
import crypto from 'node:crypto'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { aiService } from '@/lib/ai'
import type { Message as AIMessage } from '@/lib/ai'
import { hasAIConfig, validateAIConfig } from '@/lib/ai/config'
import { buildInboxSystemPrompt } from '@/lib/ai/prompts/inbox-prompt'
import { updateWhatsAppDeliveryStatus } from '@/lib/whatsapp/delivery-status'
import { sendWhatsAppMessage } from '@/lib/whatsapp/service'
import { Dialog360WhatsAppProvider } from '@/lib/whatsapp/providers/dialog360'
import { TwilioWhatsAppProvider } from '@/lib/whatsapp/providers/twilio'
import type { MessageStatus, SendMessageResult } from '@/lib/whatsapp/types'
import { shouldUseConvexOnlyWritePath } from '@/lib/data-backend'
import {
  decodeConvexValue,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexTable,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'

// QA route contract: @qa-webhook-guard external Twilio webhook verified by provider signature.
/**
 * Twilio signs every outbound webhook request with HMAC-SHA1 over
 * `<full url> + sorted(form params concatenated as key+value)`,
 * base64-encoded, in the `X-Twilio-Signature` header.
 *
 * Skipping validation lets anyone POST fake WhatsApp messages to this
 * endpoint and burn AI / SMS credits, create fake leads, or talk to the
 * bot pretending to be a patient. Always validate.
 *
 * Reference: https://www.twilio.com/docs/usage/security#validating-requests
 */
function verifyTwilioSignature(
  signature: string | null,
  url: string,
  params: Record<string, string>,
  authToken: string
): boolean {
  if (!signature || !authToken) return false
  const sortedKeys = Object.keys(params).sort()
  const data = sortedKeys.reduce((acc, key) => acc + key + params[key], url)
  const expected = crypto
    .createHmac('sha1', authToken)
    .update(Buffer.from(data, 'utf-8'))
    .digest('base64')
  // timing-safe comparison
  const sigBuf = Buffer.from(signature)
  const expBuf = Buffer.from(expected)
  if (sigBuf.length !== expBuf.length) return false
  return crypto.timingSafeEqual(sigBuf, expBuf)
}

export const runtime = 'nodejs'
export const maxDuration = 30
export const dynamic = 'force-dynamic'

const HANDOFF_KEYWORDS = [
  'agente',
  'humano',
  'persona',
  'asesor',
  'call center',
  'callcenter',
  'llamar',
  'llamada',
]

const STAGE_SUPABASE_REF = 'kafbqdliromcveojtdar'

function isStageQaHeader(request: NextRequest, header: string, value: string): boolean {
  return (
    request.headers.get(header) === value &&
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.includes(STAGE_SUPABASE_REF))
  )
}

function isQaWebhookMockRequest(request: NextRequest): boolean {
  return isStageQaHeader(request, 'x-laralis-qa-webhook', 'mock')
}

function isQaWebhookSendMockRequest(request: NextRequest): boolean {
  return isStageQaHeader(request, 'x-laralis-qa-whatsapp-send', 'mock')
}

function qaWhatsAppSendResult(messageIdPrefix: string): SendMessageResult {
  return {
    success: true,
    messageId: `${messageIdPrefix}-${Date.now()}`,
    status: 'sent',
  }
}

function normalizeContactAddress(value: string): string {
  if (!value) return value
  return value.startsWith('whatsapp:') ? value : `whatsapp:${value}`
}

function stripWhatsAppPrefix(value: string): string {
  return value.replace(/^whatsapp:/i, '')
}

function shouldHandoff(text: string): boolean {
  const lower = text.toLowerCase()
  return HANDOFF_KEYWORDS.some((keyword) => lower.includes(keyword))
}

async function sendWebhookWhatsAppMessage(
  request: NextRequest,
  params: {
    clinicId: string
    recipientPhone: string
    content: string
  }
) {
  if (isQaWebhookMockRequest(request) || isQaWebhookSendMockRequest(request)) {
    return qaWhatsAppSendResult('qa-whatsapp-webhook')
  }

  return sendWhatsAppMessage(params)
}

interface CtwaReferral {
  ctwa_clid: string | null
  ad_id: string | null
  ad_source_type: string | null
  ad_source_url: string | null
  ad_headline: string | null
  ad_body: string | null
  ad_media_type: string | null
  ad_media_url: string | null
}

/**
 * Click-to-WhatsApp ads attach a `referral` object to the FIRST inbound
 * message from a user that clicked the ad. Twilio surfaces it via Referral*
 * form fields; 360dialog forwards Meta's Cloud API `referral` object.
 */
function extractCtwaReferralFromTwilio(form: Record<string, string>): CtwaReferral | null {
  const ctwaClid = form.ReferralCtwaClid?.trim()
  const sourceId = form.ReferralSourceId?.trim()
  const sourceType = form.ReferralSourceType?.trim()
  const sourceUrl = form.ReferralSourceUrl?.trim()
  const headline = form.ReferralHeadline?.trim()
  const body = form.ReferralBody?.trim()
  const mediaType = form.ReferralMediaType?.trim()
  const mediaUrl = form.ReferralMediaUrl?.trim()

  // Only emit a referral if at least one identifier-ish field is present.
  // Twilio passes the same Referral* keys for posts (no ctwa_clid) so we
  // accept ad_id (source_id) as a fallback signal.
  if (!ctwaClid && !sourceId && !sourceUrl) {
    return null
  }

  return {
    ctwa_clid: ctwaClid || null,
    ad_id: sourceId || null,
    ad_source_type: sourceType || null,
    ad_source_url: sourceUrl || null,
    ad_headline: headline || null,
    ad_body: body || null,
    ad_media_type: mediaType || null,
    ad_media_url: mediaUrl || null,
  }
}

function extractCtwaReferralFromCloudApi(referral: unknown): CtwaReferral | null {
  if (!referral || typeof referral !== 'object') return null
  const data = referral as Record<string, unknown>
  const text = (key: string) => {
    const value = data[key]
    return typeof value === 'string' && value.trim() ? value.trim() : null
  }

  const mediaUrl = text('image_url') || text('video_url') || text('thumbnail_url')
  const ctwaClid = text('ctwa_clid')
  const sourceId = text('source_id')
  const sourceUrl = text('source_url')

  if (!ctwaClid && !sourceId && !sourceUrl) {
    return null
  }

  return {
    ctwa_clid: ctwaClid,
    ad_id: sourceId,
    ad_source_type: text('source_type'),
    ad_source_url: sourceUrl,
    ad_headline: text('headline'),
    ad_body: text('body'),
    ad_media_type: text('media_type'),
    ad_media_url: mediaUrl,
  }
}

interface InboundWhatsAppMessage {
  clinicId: string | null
  campaignId: string | null
  fromRaw: string
  toRaw: string
  body: string
  profileName: string
  messageSid: string
  ctwaReferral: CtwaReferral | null
  providerMetadata?: Record<string, unknown>
}

interface ProviderStatusUpdate {
  messageId: string
  status: MessageStatus
  timestamp?: string
  errorMessage?: string
  provider: string
}

function mapProviderStatus(providerStatus: string): MessageStatus {
  const statusMap: Record<string, MessageStatus> = {
    queued: 'pending',
    sending: 'pending',
    sent: 'sent',
    delivered: 'delivered',
    read: 'read',
    failed: 'failed',
    undelivered: 'undelivered',
    accepted: 'sent',
    seen: 'read',
    error: 'failed',
  }

  return statusMap[providerStatus.toLowerCase()] || 'pending'
}

function extractDialog360StatusUpdates(payload: unknown): ProviderStatusUpdate[] {
  if (!payload || typeof payload !== 'object') return []
  const entries = Array.isArray((payload as any).entry) ? (payload as any).entry : []
  const updates: ProviderStatusUpdate[] = []

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : []
    for (const change of changes) {
      const statuses = Array.isArray(change?.value?.statuses) ? change.value.statuses : []
      for (const status of statuses) {
        if (!status?.id || !status?.status) continue
        updates.push({
          messageId: String(status.id),
          status: mapProviderStatus(String(status.status)),
          timestamp: status.timestamp
            ? new Date(Number.parseInt(String(status.timestamp), 10) * 1000).toISOString()
            : undefined,
          errorMessage: status.errors?.[0]?.message || status.errors?.[0]?.title,
          provider: '360dialog',
        })
      }
    }
  }

  return updates
}

function extractDialog360MessageBody(message: any): string {
  const textBody = typeof message?.text?.body === 'string' ? message.text.body.trim() : ''
  if (textBody) return textBody

  const buttonTitle =
    typeof message?.interactive?.button_reply?.title === 'string'
      ? message.interactive.button_reply.title.trim()
      : ''
  if (buttonTitle) return buttonTitle

  const listTitle =
    typeof message?.interactive?.list_reply?.title === 'string'
      ? message.interactive.list_reply.title.trim()
      : ''
  if (listTitle) return listTitle

  return ''
}

function extractDialog360InteractiveReply(message: any): Record<string, string> | null {
  const buttonReply = message?.interactive?.button_reply
  if (buttonReply?.id || buttonReply?.title) {
    return {
      type: 'button_reply',
      id: String(buttonReply.id || ''),
      title: String(buttonReply.title || ''),
    }
  }

  const listReply = message?.interactive?.list_reply
  if (listReply?.id || listReply?.title) {
    return {
      type: 'list_reply',
      id: String(listReply.id || ''),
      title: String(listReply.title || ''),
    }
  }

  return null
}

function extractDialog360InboundMessages(
  payload: unknown,
  clinicId: string | null,
  campaignId: string | null
): InboundWhatsAppMessage[] {
  if (!payload || typeof payload !== 'object') return []
  const entries = Array.isArray((payload as any).entry) ? (payload as any).entry : []
  const messages: InboundWhatsAppMessage[] = []

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : []
    for (const change of changes) {
      const value = change?.value || {}
      const metadata = value.metadata || {}
      const contacts = Array.isArray(value.contacts) ? value.contacts : []
      const inboundMessages = Array.isArray(value.messages) ? value.messages : []

      for (const message of inboundMessages) {
        const body = extractDialog360MessageBody(message)
        if (!body) continue
        const interactiveReply = extractDialog360InteractiveReply(message)

        const fromRaw = typeof message.from === 'string' ? `+${message.from.replace(/^\+/, '')}` : ''
        const contact = contacts.find((row: any) => String(row?.wa_id || '') === String(message.from || ''))
        const profileName =
          typeof contact?.profile?.name === 'string'
            ? contact.profile.name.trim()
            : ''

        messages.push({
          clinicId,
          campaignId,
          fromRaw,
          toRaw: metadata.display_phone_number || metadata.phone_number_id || '',
          body,
          profileName,
          messageSid: typeof message.id === 'string' ? message.id : '',
          ctwaReferral: extractCtwaReferralFromCloudApi(message.referral),
          providerMetadata: {
            provider: '360dialog',
            phone_number_id: metadata.phone_number_id || null,
            display_phone_number: metadata.display_phone_number || null,
            message_type: message.type || null,
            ...(interactiveReply ? { interactive_reply: interactiveReply } : {}),
          },
        })
      }
    }
  }

  return messages
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const aBuffer = Buffer.from(a)
  const bBuffer = Buffer.from(b)
  if (aBuffer.length !== bBuffer.length) return false
  return crypto.timingSafeEqual(aBuffer, bBuffer)
}

function expectedBasicAuthorization(): string | null {
  const exact = process.env.WHATSAPP_WEBHOOK_BASIC_AUTH?.trim()
  if (exact) {
    return exact.startsWith('Basic ')
      ? exact
      : `Basic ${Buffer.from(exact).toString('base64')}`
  }

  const user = process.env.WHATSAPP_WEBHOOK_BASIC_USER?.trim()
  const password = process.env.WHATSAPP_WEBHOOK_BASIC_PASSWORD?.trim()
  if (!user || !password) return null

  return `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`
}

function verifyBasicAuthorization(request: NextRequest): boolean {
  const expected = expectedBasicAuthorization()
  const actual = request.headers.get('authorization') || ''
  return Boolean(expected && actual && timingSafeStringEqual(actual, expected))
}

async function applyProviderStatusUpdates(updates: ProviderStatusUpdate[]) {
  for (const update of updates) {
    await updateWhatsAppDeliveryStatus({
      providerMessageId: update.messageId,
      status: update.status,
      timestamp: update.timestamp,
      errorMessage: update.errorMessage,
      provider: update.provider,
    })
  }
}

async function parseTwilioFormRequest(request: NextRequest): Promise<Record<string, string>> {
  const form = await request.formData()
  const formParams: Record<string, string> = {}
  form.forEach((value, key) => {
    formParams[key] = String(value)
  })
  return formParams
}

async function handleTwilioWebhook(
  request: NextRequest,
  clinicId: string | null,
  campaignId: string | null
): Promise<NextResponse> {
  const formParams = await parseTwilioFormRequest(request)

  // Verify Twilio signature BEFORE we trust any field. Build the URL
  // exactly as Twilio saw it (including query string). Use the
  // x-forwarded-* headers because Vercel terminates TLS upstream.
  const proto = request.headers.get('x-forwarded-proto') || 'https'
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || ''
  const fullUrl = `${proto}://${host}${request.nextUrl.pathname}${request.nextUrl.search}`
  const authToken = process.env.TWILIO_AUTH_TOKEN || ''
  const signature = request.headers.get('x-twilio-signature')

  // Allow opting out only in stage QA. In production the signature is required.
  const qaMock = isQaWebhookMockRequest(request)
  const sigOk = qaMock || verifyTwilioSignature(signature, fullUrl, formParams, authToken)
  if (!sigOk && process.env.NODE_ENV === 'production') {
    console.warn('[whatsapp/webhook] Rejecting unsigned request from', request.headers.get('x-forwarded-for'))
    return NextResponse.json({ error: 'Invalid signature' }, { status: 403 })
  }

  const twilioStatus = new TwilioWhatsAppProvider().parseStatusWebhook(formParams)
  if (twilioStatus) {
    await applyProviderStatusUpdates([{
      ...twilioStatus,
      provider: 'twilio',
    }])
    return new NextResponse('', { status: 200 })
  }

  return handleInboundWhatsAppMessage(request, {
    clinicId,
    campaignId,
    fromRaw: formParams.From || '',
    toRaw: formParams.To || '',
    body: (formParams.Body || formParams.ButtonText || formParams.ButtonPayload || '').trim(),
    profileName: (formParams.ProfileName || '').trim(),
    messageSid: (formParams.MessageSid || '').trim(),
    ctwaReferral: extractCtwaReferralFromTwilio(formParams),
    providerMetadata: {
      provider: 'twilio',
      account_sid: formParams.AccountSid || null,
      messaging_service_sid: formParams.MessagingServiceSid || null,
      button_text: formParams.ButtonText || null,
      button_payload: formParams.ButtonPayload || null,
    },
  })
}

async function handleDialog360Webhook(
  request: NextRequest,
  clinicId: string | null,
  campaignId: string | null
): Promise<NextResponse> {
  const qaMock = isQaWebhookMockRequest(request)
  if (!qaMock && process.env.NODE_ENV === 'production' && !verifyBasicAuthorization(request)) {
    console.warn('[whatsapp/webhook] Rejecting unauthorized 360dialog request from', request.headers.get('x-forwarded-for'))
    return NextResponse.json({ error: 'Invalid authorization' }, { status: 403 })
  }

  const payload = await request.json()
  const provider = new Dialog360WhatsAppProvider()
  const firstStatus = provider.parseStatusWebhook(payload)
  const statusUpdates = extractDialog360StatusUpdates(payload)

  if (firstStatus && statusUpdates.length === 0) {
    statusUpdates.push({
      ...firstStatus,
      provider: '360dialog',
    })
  }

  if (statusUpdates.length > 0) {
    await applyProviderStatusUpdates(statusUpdates)
    return new NextResponse('', { status: 200 })
  }

  const inboundMessages = extractDialog360InboundMessages(payload, clinicId, campaignId)
  if (inboundMessages.length === 0) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  for (const inbound of inboundMessages) {
    const response = await handleInboundWhatsAppMessage(request, inbound)
    if (response.status >= 400) {
      return response
    }
  }

  return new NextResponse('', { status: 200 })
}

export async function POST(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const clinicId = searchParams.get('clinicId')
  const campaignId = searchParams.get('campaignId')
  const contentType = request.headers.get('content-type') || ''

  try {
    if (contentType.includes('application/json')) {
      return await handleDialog360Webhook(request, clinicId, campaignId)
    }

    return await handleTwilioWebhook(request, clinicId, campaignId)
  } catch (error) {
    console.error('[whatsapp webhook] Error:', error)
    return new NextResponse('Internal Server Error', { status: 500 })
  }
}

type ConvexRow = Record<string, any>

/**
 * Strip Convex bookkeeping fields from a mirrored document so the row matches the
 * shape the Supabase path produces. `_id`/`_creationTime` are Convex's own system
 * fields; `legacyId`/`legacyTable` are added by prepareConvexRow on write. JSONB
 * values are key-decoded so semantic keys (e.g. `provider_metadata`) round-trip.
 */
function stripConvexMetadata(doc: ConvexRow | null): ConvexRow | null {
  if (!doc) return null
  const { _id, _creationTime, legacyId, legacyTable, ...rest } = doc
  return decodeConvexValue(rest) as ConvexRow
}

/**
 * Convex-only port of handleInboundWhatsAppMessage. In
 * DATA_WRITE_MODE_INBOX_MESSAGES=convex Supabase is unreachable, so every
 * supabaseAdmin read/write the Supabase path performs would throw on its first
 * .from() call. This mirrors the full inbound flow against Convex:
 *   - dedup by channel_message_id (listByClinic + in-memory filter, since
 *     channel_message_id is not a clinic-scoped index),
 *   - resolve clinic via marketing_campaign_channels when clinicId is absent,
 *   - read the clinics doc,
 *   - read-or-create the lead (first-touch CTWA attribution preserved),
 *   - read-or-create the inbox_conversation,
 *   - insert inbox_messages rows AND replicate the Postgres trigger
 *     update_inbox_conversation_stats (last_message_at/preview/unread_count) which
 *     does not run in Convex,
 *   - drive the same name/email collection + AI reply state machine.
 * Postgres-default columns (id/created_at/updated_at, and per-table CHECK/NOT NULL
 * defaults like leads.status='new', conversations.status='bot') are set explicitly
 * because Convex does not fill them. The lead/conversation/message tables have no
 * is_active column (verified against migration 74), so none is set.
 */
async function handleInboundWhatsAppMessageConvex(
  request: NextRequest,
  inbound: InboundWhatsAppMessage
): Promise<NextResponse> {
  try {
    let { clinicId, campaignId } = inbound
    const { fromRaw, toRaw, body, profileName, messageSid, ctwaReferral, providerMetadata } = inbound

    if (!fromRaw || !body) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }

    const contactAddress = normalizeContactAddress(fromRaw)
    const channelAddress = normalizeContactAddress(toRaw)
    const normalizedPhone = stripWhatsAppPrefix(contactAddress)

    // Resolve clinic first so we can scope the dedup + lead/conversation reads.
    if (!clinicId) {
      const channels = ((await listConvexTable('marketing_campaign_channels')) as ConvexRow[])
        .map((row) => stripConvexMetadata(row) as ConvexRow)
        .filter(
          (row) =>
            row.channel_type === 'whatsapp' &&
            row.channel_address === channelAddress &&
            row.is_active === true
        )
      const channel = channels[0]
      if (channel) {
        clinicId = channel.clinic_id
        if (!campaignId && channel.campaign_id) {
          campaignId = channel.campaign_id
        }
      }
    }

    if (!clinicId) {
      return NextResponse.json({ error: 'Missing clinic context' }, { status: 400 })
    }

    // Idempotency: skip if this provider message id was already stored. Convex has
    // no clinic-scoped channel_message_id index, so scan this clinic's messages.
    if (messageSid) {
      const conversations = (await listConvexDocumentsByClinic('inbox_conversations', clinicId)) as ConvexRow[]
      const conversationIds = new Set(
        conversations.map((row) => String((stripConvexMetadata(row) as ConvexRow).id))
      )
      // Messages aren't clinic-scoped in storage; filter by this clinic's conversations.
      const allMessages = (await listConvexTable('inbox_messages')) as ConvexRow[]
      const duplicate = allMessages
        .map((row) => stripConvexMetadata(row) as ConvexRow)
        .some(
          (row) =>
            row.channel_message_id === messageSid &&
            conversationIds.has(String(row.conversation_id))
        )
      if (duplicate) {
        return new NextResponse('', { status: 200 })
      }
    }

    const clinic = stripConvexMetadata(
      (await getConvexDocumentByLegacyId('clinics', clinicId)) as ConvexRow | null
    )
    if (!clinic) {
      return NextResponse.json({ error: 'Clinic not found' }, { status: 404 })
    }

    // Read-or-create the lead. Match the Supabase query: clinic_id + phone, most
    // recent created_at wins.
    const clinicLeads = ((await listConvexDocumentsByClinic('leads', clinicId)) as ConvexRow[])
      .map((row) => stripConvexMetadata(row) as ConvexRow)
      .filter((row) => row.phone === normalizedPhone)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    const lead = clinicLeads[0] || null

    let leadId = lead?.id as string | undefined
    let conversationState = lead?.full_name ? 'chatting' : 'collecting_name'

    if (!leadId) {
      const now = new Date().toISOString()
      const newLeadId = crypto.randomUUID()
      const newLead: ConvexRow = {
        id: newLeadId,
        clinic_id: clinicId,
        campaign_id: campaignId || null,
        phone: normalizedPhone,
        full_name: profileName || null,
        channel: 'whatsapp',
        status: 'new',
        metadata: {},
        created_at: now,
        updated_at: now,
        ...(ctwaReferral
          ? {
              ctwa_clid: ctwaReferral.ctwa_clid,
              ad_id: ctwaReferral.ad_id,
              ad_source_type: ctwaReferral.ad_source_type,
              ad_source_url: ctwaReferral.ad_source_url,
              ad_headline: ctwaReferral.ad_headline,
              ad_body: ctwaReferral.ad_body,
              ad_media_type: ctwaReferral.ad_media_type,
              ad_media_url: ctwaReferral.ad_media_url,
            }
          : {}),
      }
      await upsertConvexDocumentByLegacyId('leads', newLeadId, newLead)
      leadId = newLeadId
      if (newLead.full_name) {
        conversationState = 'chatting'
      }
    } else {
      // First-touch wins: only backfill CTWA fields if the lead never had any.
      const referralUpdate = ctwaReferral && !lead?.ctwa_clid
        ? {
            ctwa_clid: ctwaReferral.ctwa_clid,
            ad_id: ctwaReferral.ad_id,
            ad_source_type: ctwaReferral.ad_source_type,
            ad_source_url: ctwaReferral.ad_source_url,
            ad_headline: ctwaReferral.ad_headline,
            ad_body: ctwaReferral.ad_body,
            ad_media_type: ctwaReferral.ad_media_type,
            ad_media_url: ctwaReferral.ad_media_url,
          }
        : {}

      await patchConvexDocumentByLegacyId('leads', leadId, {
        last_contacted_at: new Date().toISOString(),
        status: lead?.status === 'new' ? 'contacted' : lead?.status,
        updated_at: new Date().toISOString(),
        ...referralUpdate,
      })
    }

    // Read-or-create the active conversation (status in bot/pending/in_progress,
    // most recent last_message_at wins).
    const openStatuses = new Set(['bot', 'pending', 'in_progress'])
    const clinicConversations = ((await listConvexDocumentsByClinic('inbox_conversations', clinicId)) as ConvexRow[])
      .map((row) => stripConvexMetadata(row) as ConvexRow)
      .filter((row) => row.contact_address === contactAddress && openStatuses.has(String(row.status)))
      .sort((a, b) => String(b.last_message_at || '').localeCompare(String(a.last_message_at || '')))

    let conversation = clinicConversations[0] || null
    let createdConversation = false

    if (!conversation) {
      const now = new Date().toISOString()
      const newConversationId = crypto.randomUUID()
      const newConversation: ConvexRow = {
        id: newConversationId,
        clinic_id: clinicId,
        campaign_id: campaignId || null,
        lead_id: leadId || null,
        channel: 'whatsapp',
        contact_address: contactAddress,
        contact_name: profileName || lead?.full_name || null,
        status: 'bot',
        conversation_state: conversationState,
        unread_count: 0,
        last_message_at: now,
        last_message_preview: body.slice(0, 200),
        metadata: {},
        created_at: now,
        updated_at: now,
      }
      await upsertConvexDocumentByLegacyId('inbox_conversations', newConversationId, newConversation)
      conversation = newConversation
      createdConversation = true
    }

    // Insert the inbound message + replicate update_inbox_conversation_stats.
    await insertInboxMessageConvex({
      conversationId: conversation.id,
      role: 'user',
      content: body,
      direction: 'inbound',
      channelMessageId: messageSid || null,
      metadata: {
        from: contactAddress,
        to: channelAddress,
        profile_name: profileName || null,
        ...(providerMetadata ? { provider_metadata: providerMetadata } : {}),
        ...(ctwaReferral ? { ctwa_referral: ctwaReferral } : {}),
      },
      currentUnreadCount: Number(conversation.unread_count || 0),
    })

    if (conversation.status !== 'bot') {
      return new NextResponse('', { status: 200 })
    }

    if (shouldHandoff(body)) {
      await patchConvexDocumentByLegacyId('inbox_conversations', conversation.id, {
        status: 'pending',
        updated_at: new Date().toISOString(),
      })
      await sendWebhookWhatsAppMessage(request, {
        clinicId,
        recipientPhone: normalizedPhone,
        content: 'Gracias. Un agente te contactara en breve.',
      })
      return new NextResponse('', { status: 200 })
    }

    if (conversation.conversation_state === 'collecting_name') {
      if (createdConversation) {
        await sendWebhookWhatsAppMessage(request, {
          clinicId,
          recipientPhone: normalizedPhone,
          content: 'Hola. Para ayudarte mejor, cual es tu nombre?',
        })
        return new NextResponse('', { status: 200 })
      }

      await patchConvexDocumentByLegacyId('leads', leadId!, {
        full_name: body,
        status: 'contacted',
        updated_at: new Date().toISOString(),
      })
      await patchConvexDocumentByLegacyId('inbox_conversations', conversation.id, {
        conversation_state: 'collecting_email',
        contact_name: body,
        updated_at: new Date().toISOString(),
      })
      await sendWebhookWhatsAppMessage(request, {
        clinicId,
        recipientPhone: normalizedPhone,
        content: 'Gracias. Cual es tu correo?',
      })
      return new NextResponse('', { status: 200 })
    }

    if (conversation.conversation_state === 'collecting_email') {
      await patchConvexDocumentByLegacyId('leads', leadId!, {
        email: body,
        status: 'contacted',
        updated_at: new Date().toISOString(),
      })
      await patchConvexDocumentByLegacyId('inbox_conversations', conversation.id, {
        conversation_state: 'chatting',
        updated_at: new Date().toISOString(),
      })
      await sendWebhookWhatsAppMessage(request, {
        clinicId,
        recipientPhone: normalizedPhone,
        content: 'Listo, gracias. En que te puedo ayudar?',
      })
      return new NextResponse('', { status: 200 })
    }

    if (!hasAIConfig()) {
      await sendWebhookWhatsAppMessage(request, {
        clinicId,
        recipientPhone: normalizedPhone,
        content: 'Gracias. Un agente te respondera pronto.',
      })
      return new NextResponse('', { status: 200 })
    }

    try {
      validateAIConfig()
    } catch (error) {
      console.error('[whatsapp webhook] AI config error:', error)
      await sendWebhookWhatsAppMessage(request, {
        clinicId,
        recipientPhone: normalizedPhone,
        content: 'Gracias. Un agente te respondera pronto.',
      })
      return new NextResponse('', { status: 200 })
    }

    const campaign = campaignId
      ? stripConvexMetadata((await getConvexDocumentByLegacyId('marketing_campaigns', campaignId)) as ConvexRow | null)
      : null

    const conversationMessages = ((await listConvexTable('inbox_messages')) as ConvexRow[])
      .map((row) => stripConvexMetadata(row) as ConvexRow)
      .filter((row) => String(row.conversation_id) === String(conversation!.id))
      .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))
      .slice(0, 20)

    const systemPrompt = buildInboxSystemPrompt({
      clinicName: clinic.name,
      clinicPhone: clinic.phone,
      clinicEmail: clinic.email,
      campaignName: campaign?.name || null,
      leadName: lead?.full_name || profileName || null,
      leadEmail: lead?.email || null,
    })

    const aiMessages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      ...conversationMessages
        .filter((msg) => msg.role !== 'system')
        .map((msg) => ({
          role: msg.role === 'agent' ? 'assistant' : msg.role,
          content: msg.content,
        })),
    ]

    const reply = await aiService.chat(aiMessages)

    const sendResult = await sendWebhookWhatsAppMessage(request, {
      clinicId,
      recipientPhone: normalizedPhone,
      content: reply,
    })

    // Re-read the latest unread_count: the inbound insert above already bumped it.
    const latestConversation = stripConvexMetadata(
      (await getConvexDocumentByLegacyId('inbox_conversations', conversation.id)) as ConvexRow | null
    )

    await insertInboxMessageConvex({
      conversationId: conversation.id,
      role: 'assistant',
      content: reply,
      direction: 'outbound',
      channelMessageId: sendResult.messageId || null,
      metadata: {
        provider_status: sendResult.status || null,
        provider_error: sendResult.error || null,
      },
      currentUnreadCount: Number(latestConversation?.unread_count ?? conversation.unread_count ?? 0),
    })

    return new NextResponse('', { status: 200 })
  } catch (error) {
    console.error('[whatsapp webhook] Convex error:', error)
    return new NextResponse('Internal Server Error', { status: 500 })
  }
}

/**
 * Insert an inbox_messages row in Convex and replicate the Postgres
 * update_inbox_conversation_stats trigger (which does not run in Convex):
 * the parent conversation's last_message_at/preview/updated_at are refreshed and
 * unread_count is incremented only for inbound messages.
 */
async function insertInboxMessageConvex(params: {
  conversationId: string
  role: 'user' | 'assistant'
  content: string
  direction: 'inbound' | 'outbound'
  channelMessageId: string | null
  metadata: Record<string, unknown>
  currentUnreadCount: number
}) {
  const now = new Date().toISOString()
  const messageId = crypto.randomUUID()
  const message: ConvexRow = {
    id: messageId,
    conversation_id: params.conversationId,
    role: params.role,
    content: params.content,
    direction: params.direction,
    message_type: 'text',
    channel_message_id: params.channelMessageId,
    metadata: params.metadata,
    created_at: now,
  }
  await upsertConvexDocumentByLegacyId('inbox_messages', messageId, message)

  // Replicate trigger_update_inbox_conversation_stats.
  const nextUnread =
    params.direction === 'inbound' ? params.currentUnreadCount + 1 : params.currentUnreadCount
  await patchConvexDocumentByLegacyId('inbox_conversations', params.conversationId, {
    last_message_at: now,
    last_message_preview: params.content.slice(0, 200),
    unread_count: nextUnread,
    updated_at: now,
  })
}

async function handleInboundWhatsAppMessage(
  request: NextRequest,
  inbound: InboundWhatsAppMessage
) {
  // Convex-only write path: Supabase is unreachable, so replicate the full inbound
  // flow (clinic config read + leads/inbox_conversations/inbox_messages writes)
  // directly against Convex. Default mode keeps the Supabase path below.
  if (shouldUseConvexOnlyWritePath('inbox_messages')) {
    return handleInboundWhatsAppMessageConvex(request, inbound)
  }

  try {
    let { clinicId, campaignId } = inbound
    const { fromRaw, toRaw, body, profileName, messageSid, ctwaReferral, providerMetadata } = inbound

    if (!fromRaw || !body) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }

    if (messageSid) {
      const { data: existingMessages } = await supabaseAdmin
        .from('inbox_messages')
        .select('id')
        .eq('channel_message_id', messageSid)
        .limit(1)

      if (existingMessages && existingMessages.length > 0) {
        return new NextResponse('', { status: 200 })
      }
    }

    const contactAddress = normalizeContactAddress(fromRaw)
    const channelAddress = normalizeContactAddress(toRaw)
    const normalizedPhone = stripWhatsAppPrefix(contactAddress)

    if (!clinicId) {
      const { data: channel } = await supabaseAdmin
        .from('marketing_campaign_channels')
        .select('clinic_id, campaign_id')
        .eq('channel_type', 'whatsapp')
        .eq('channel_address', channelAddress)
        .eq('is_active', true)
        .maybeSingle()

      if (channel) {
        clinicId = channel.clinic_id
        if (!campaignId && channel.campaign_id) {
          campaignId = channel.campaign_id
        }
      }
    }

    if (!clinicId) {
      return NextResponse.json(
        { error: 'Missing clinic context' },
        { status: 400 }
      )
    }

    const { data: clinic, error: clinicError } = await supabaseAdmin
      .from('clinics')
      .select('id, name, phone, email')
      .eq('id', clinicId)
      .single()

    if (clinicError || !clinic) {
      return NextResponse.json({ error: 'Clinic not found' }, { status: 404 })
    }

    const { data: lead } = await supabaseAdmin
      .from('leads')
      .select('*')
      .eq('clinic_id', clinicId)
      .eq('phone', normalizedPhone)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    let leadId = lead?.id as string | undefined
    let conversationState = lead?.full_name ? 'chatting' : 'collecting_name'

    if (!leadId) {
      const { data: newLead, error: leadError } = await supabaseAdmin
        .from('leads')
        .insert({
          clinic_id: clinicId,
          campaign_id: campaignId || null,
          phone: normalizedPhone,
          full_name: profileName || null,
          channel: 'whatsapp',
          status: 'new',
          ...(ctwaReferral
            ? {
                ctwa_clid: ctwaReferral.ctwa_clid,
                ad_id: ctwaReferral.ad_id,
                ad_source_type: ctwaReferral.ad_source_type,
                ad_source_url: ctwaReferral.ad_source_url,
                ad_headline: ctwaReferral.ad_headline,
                ad_body: ctwaReferral.ad_body,
                ad_media_type: ctwaReferral.ad_media_type,
                ad_media_url: ctwaReferral.ad_media_url,
              }
            : {}),
        })
        .select()
        .single()

      if (leadError || !newLead) {
        return NextResponse.json({ error: 'Failed to create lead' }, { status: 500 })
      }

      leadId = newLead.id
      if (newLead.full_name) {
        conversationState = 'chatting'
      }
    } else {
      // Only fill CTWA fields if the existing lead never had attribution.
      // First-touch wins: a returning visitor who clicks a different ad
      // shouldn't overwrite the ad that originally generated this lead.
      const referralUpdate = ctwaReferral && !lead?.ctwa_clid
        ? {
            ctwa_clid: ctwaReferral.ctwa_clid,
            ad_id: ctwaReferral.ad_id,
            ad_source_type: ctwaReferral.ad_source_type,
            ad_source_url: ctwaReferral.ad_source_url,
            ad_headline: ctwaReferral.ad_headline,
            ad_body: ctwaReferral.ad_body,
            ad_media_type: ctwaReferral.ad_media_type,
            ad_media_url: ctwaReferral.ad_media_url,
          }
        : {}

      await supabaseAdmin
        .from('leads')
        .update({
          last_contacted_at: new Date().toISOString(),
          status: lead?.status === 'new' ? 'contacted' : lead?.status,
          ...referralUpdate,
        })
        .eq('id', leadId)
    }

    const { data: existingConversation } = await supabaseAdmin
      .from('inbox_conversations')
      .select('*')
      .eq('clinic_id', clinicId)
      .eq('contact_address', contactAddress)
      .in('status', ['bot', 'pending', 'in_progress'])
      .order('last_message_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    let conversation = existingConversation
    let createdConversation = false

    if (!conversation) {
      const { data: newConversation, error: conversationError } = await supabaseAdmin
        .from('inbox_conversations')
        .insert({
          clinic_id: clinicId,
          campaign_id: campaignId || null,
          lead_id: leadId || null,
          channel: 'whatsapp',
          contact_address: contactAddress,
          contact_name: profileName || lead?.full_name || null,
          status: 'bot',
          conversation_state: conversationState,
          last_message_at: new Date().toISOString(),
          last_message_preview: body.slice(0, 200),
        })
        .select()
        .single()

      if (conversationError || !newConversation) {
        return NextResponse.json(
          { error: 'Failed to create conversation' },
          { status: 500 }
        )
      }

      conversation = newConversation
      createdConversation = true
    }

    await supabaseAdmin.from('inbox_messages').insert({
      conversation_id: conversation.id,
      role: 'user',
      content: body,
      direction: 'inbound',
      message_type: 'text',
      channel_message_id: messageSid || null,
      metadata: {
        from: contactAddress,
        to: channelAddress,
        profile_name: profileName || null,
        ...(providerMetadata ? { provider_metadata: providerMetadata } : {}),
        ...(ctwaReferral ? { ctwa_referral: ctwaReferral } : {}),
      },
    })

    if (conversation.status !== 'bot') {
      return new NextResponse('', { status: 200 })
    }

    if (shouldHandoff(body)) {
      await supabaseAdmin
        .from('inbox_conversations')
        .update({ status: 'pending' })
        .eq('id', conversation.id)

      await sendWebhookWhatsAppMessage(request, {
        clinicId,
        recipientPhone: normalizedPhone,
        content: 'Gracias. Un agente te contactara en breve.',
      })

      return new NextResponse('', { status: 200 })
    }

    if (conversation.conversation_state === 'collecting_name') {
      if (createdConversation) {
        await sendWebhookWhatsAppMessage(request, {
          clinicId,
          recipientPhone: normalizedPhone,
          content: 'Hola. Para ayudarte mejor, cual es tu nombre?',
        })
        return new NextResponse('', { status: 200 })
      }

      await supabaseAdmin
        .from('leads')
        .update({ full_name: body, status: 'contacted' })
        .eq('id', leadId)

      await supabaseAdmin
        .from('inbox_conversations')
        .update({ conversation_state: 'collecting_email', contact_name: body })
        .eq('id', conversation.id)

      await sendWebhookWhatsAppMessage(request, {
        clinicId,
        recipientPhone: normalizedPhone,
        content: 'Gracias. Cual es tu correo?',
      })

      return new NextResponse('', { status: 200 })
    }

    if (conversation.conversation_state === 'collecting_email') {
      await supabaseAdmin
        .from('leads')
        .update({ email: body, status: 'contacted' })
        .eq('id', leadId)

      await supabaseAdmin
        .from('inbox_conversations')
        .update({ conversation_state: 'chatting' })
        .eq('id', conversation.id)

      await sendWebhookWhatsAppMessage(request, {
        clinicId,
        recipientPhone: normalizedPhone,
        content: 'Listo, gracias. En que te puedo ayudar?',
      })

      return new NextResponse('', { status: 200 })
    }

    if (!hasAIConfig()) {
      await sendWebhookWhatsAppMessage(request, {
        clinicId,
        recipientPhone: normalizedPhone,
        content: 'Gracias. Un agente te respondera pronto.',
      })
      return new NextResponse('', { status: 200 })
    }

    try {
      validateAIConfig()
    } catch (error) {
      console.error('[whatsapp webhook] AI config error:', error)
      await sendWebhookWhatsAppMessage(request, {
        clinicId,
        recipientPhone: normalizedPhone,
        content: 'Gracias. Un agente te respondera pronto.',
      })
      return new NextResponse('', { status: 200 })
    }

    const { data: campaign } = campaignId
      ? await supabaseAdmin
          .from('marketing_campaigns')
          .select('id, name')
          .eq('id', campaignId)
          .maybeSingle()
      : { data: null }

    const { data: recentMessages } = await supabaseAdmin
      .from('inbox_messages')
      .select('role, content')
      .eq('conversation_id', conversation.id)
      .order('created_at', { ascending: true })
      .limit(20)

    const systemPrompt = buildInboxSystemPrompt({
      clinicName: clinic.name,
      clinicPhone: clinic.phone,
      clinicEmail: clinic.email,
      campaignName: campaign?.name || null,
      leadName: lead?.full_name || profileName || null,
      leadEmail: lead?.email || null,
    })

    const aiMessages: AIMessage[] = [
      { role: 'system', content: systemPrompt },
      ...(recentMessages || [])
        .filter((msg) => msg.role !== 'system')
        .map((msg) => ({
          role: msg.role === 'agent' ? 'assistant' : msg.role,
          content: msg.content,
        })),
    ]

    const reply = await aiService.chat(aiMessages)

    const sendResult = await sendWebhookWhatsAppMessage(request, {
      clinicId,
      recipientPhone: normalizedPhone,
      content: reply,
    })

    await supabaseAdmin.from('inbox_messages').insert({
      conversation_id: conversation.id,
      role: 'assistant',
      content: reply,
      direction: 'outbound',
      message_type: 'text',
      channel_message_id: sendResult.messageId || null,
      metadata: {
        provider_status: sendResult.status || null,
        provider_error: sendResult.error || null,
      },
    })

    return new NextResponse('', { status: 200 })
  } catch (error) {
    console.error('[whatsapp webhook] Error:', error)
    return new NextResponse('Internal Server Error', { status: 500 })
  }
}
