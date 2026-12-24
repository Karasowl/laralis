import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getConvexDocumentByLegacyId, upsertConvexDocumentByLegacyId } from '@/lib/convex/server'
import { clinicActor } from '@/lib/security/clinic-actor'
import { createClient } from '@/lib/supabase/server'
import { readJson, validateSchema } from '@/lib/validation'
import { getWhatsAppConfig, sendWhatsAppMessage } from '@/lib/whatsapp/service'
import type { MessageStatus, WhatsAppProvider } from '@/lib/whatsapp/types'

export const dynamic = 'force-dynamic'

const STAGE_SUPABASE_REF = 'kafbqdliromcveojtdar'

const testWhatsAppSchema = z.object({
  phone: z.string().trim().min(6).max(40).optional(),
})

function qaTestMode(request: NextRequest): 'mock' | 'fail' | null {
  const mode = request.headers.get('x-laralis-qa-whatsapp-test')
  if (!(process.env.NEXT_PUBLIC_SUPABASE_URL || '').includes(STAGE_SUPABASE_REF)) return null
  return mode === 'mock' || mode === 'fail' ? mode : null
}

interface TestMessage {
  clinicId: string
  phone: string
  recipientName: string
  content: string
  provider: WhatsAppProvider
}

async function storeResult(
  message: TestMessage,
  result: { messageId: string | null; status: MessageStatus; error?: string | null; metadata: Record<string, unknown> }
) {
  const now = new Date().toISOString()
  const id = crypto.randomUUID()
  try {
    await upsertConvexDocumentByLegacyId('whatsapp_notifications', id, {
      id,
      clinic_id: message.clinicId,
      notification_type: 'custom',
      recipient_phone: message.phone,
      recipient_name: message.recipientName,
      message_content: message.content,
      status: result.status,
      sent_at: result.status === 'sent' ? now : null,
      error_message: result.error || null,
      provider: message.provider,
      provider_message_id: result.messageId,
      provider_status: result.status,
      cost_cents: 0,
      metadata: { source: 'settings_test', ...result.metadata },
      created_at: now,
      updated_at: now,
    })
  } catch (error) {
    // The message is already out: not writing it down must not look as if it had failed.
    console.error('[settings/notifications/test-whatsapp] The test was not written down:', error)
  }
}

export async function POST(request: NextRequest) {
  const actor = await clinicActor('settings.edit')
  if ('error' in actor) return actor.error
  const body = await readJson(request)
  if ('error' in body) return body.error
  const parsed = validateSchema(testWhatsAppSchema, body.data, 'Invalid test payload')
  if ('error' in parsed) return parsed.error

  try {
    const { clinicId } = actor
    const [clinic, config, { data: session }] = await Promise.all([
      getConvexDocumentByLegacyId('clinics', clinicId) as Promise<{ name?: string; phone?: string | null } | null>,
      getWhatsAppConfig(clinicId),
      createClient().auth.getUser(),
    ])
    const phone = parsed.data.phone || clinic?.phone || ''
    if (!phone) return NextResponse.json({ error: 'A WhatsApp test phone number is required' }, { status: 400 })
    if (!config?.enabled) {
      return NextResponse.json({ error: 'WhatsApp is not enabled for this clinic' }, { status: 400 })
    }

    const message: TestMessage = {
      clinicId,
      phone,
      recipientName: session.user?.email || 'settings user',
      content: `Mensaje de prueba de Laralis para ${clinic?.name || 'tu clínica'}. Tu configuración de WhatsApp está activa.`,
      provider: config.provider,
    }

    const mode = qaTestMode(request)
    if (mode) {
      const failed = mode === 'fail'
      const messageId = `qa-whatsapp-test-${failed ? 'failed-' : ''}${Date.now()}`
      const error = failed ? 'QA forced WhatsApp test failure' : null
      await storeResult(message, { messageId, status: failed ? 'failed' : 'sent', error, metadata: { qa: true, mode } })
      return failed
        ? NextResponse.json({ error, messageId }, { status: 500 })
        : NextResponse.json({ success: true, messageId, provider: config.provider, status: 'sent' })
    }

    const sent = await sendWhatsAppMessage({ clinicId, recipientPhone: phone, content: message.content })
    const status = sent.success ? sent.status || 'sent' : 'failed'
    await storeResult(message, { messageId: sent.messageId || null, status, error: sent.error, metadata: { qa: false } })
    if (!sent.success) {
      return NextResponse.json({ error: sent.error || 'Failed to send WhatsApp test message' }, { status: 500 })
    }
    return NextResponse.json({ success: true, messageId: sent.messageId, provider: config.provider, status })
  } catch (error) {
    console.error('[settings/notifications/test-whatsapp] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
