import type { AppointmentEmailData, BookingConfirmationData } from '@/lib/email/service'
import { insertNotificationRow, listNotificationRows, patchNotificationRow } from './rows'

const QUEUE = 'notification_retry_queue'

export type NotificationRetryChannel = 'email' | 'sms'
export type NotificationRetryStatus = 'pending' | 'processing' | 'succeeded' | 'abandoned' | 'cancelled'

export type EmailRetryPayload =
  | {
      kind: 'confirmation'
      emailData: AppointmentEmailData
    }
  | {
      kind: 'reminder'
      emailData: AppointmentEmailData
      hoursUntil: number
    }
  | {
      kind: 'booking_confirmation'
      data: BookingConfirmationData
    }

export interface NotificationRetryRow {
  id: string
  clinic_id: string
  channel: NotificationRetryChannel
  notification_id: string
  provider: string | null
  provider_message_id: string | null
  status: NotificationRetryStatus
  reason: string | null
  error_message: string | null
  retry_count: number
  max_attempts: number
  next_retry_at: string
  last_attempt_at: string | null
  processed_at: string | null
  metadata: Record<string, unknown>
  created_at: string
  updated_at: string
}

interface QueueNotificationRetryParams {
  clinicId: string
  channel: NotificationRetryChannel
  notificationId: string
  provider?: string | null
  providerMessageId?: string | null
  reason?: string | null
  errorMessage?: string | null
  metadata?: Record<string, unknown>
  maxAttempts?: number
  nextRetryAt?: Date
}

interface RetryStateUpdate {
  errorMessage?: string | null
  providerMessageId?: string | null
  retryCount?: number
  nextRetryAt?: Date
}

const RETRY_DELAYS_MINUTES = [5, 15, 60, 240, 24 * 60]

const NON_RETRYABLE_ERROR_PATTERNS = [
  /invalid\s+(api\s+)?key/i,
  /unauthorized/i,
  /forbidden/i,
  /not\s+configured/i,
  /config\s+incomplete/i,
  /invalid\s+(email|phone|number|recipient|to)/i,
  /mailbox\s+(unavailable|does not exist|not found)/i,
  /suppressed/i,
  /unsubscribe/i,
  /carrier\s+blocked/i,
  /permanent/i,
  /bounce/i,
]

const RETRYABLE_ERROR_PATTERNS = [
  /timeout/i,
  /timed?\s*out/i,
  /temporar/i,
  /rate\s*limit/i,
  /\b429\b/,
  /\b500\b/,
  /\b502\b/,
  /\b503\b/,
  /\b504\b/,
  /network/i,
  /connection/i,
  /econn/i,
  /etimedout/i,
  /service\s+unavailable/i,
]

export function isRetryableNotificationError(errorMessage?: string | null): boolean {
  const message = (errorMessage || '').trim()
  if (!message) return false

  if (NON_RETRYABLE_ERROR_PATTERNS.some((pattern) => pattern.test(message))) {
    return false
  }

  return RETRYABLE_ERROR_PATTERNS.some((pattern) => pattern.test(message))
}

export function calculateNotificationRetryAt(retryCount: number, now: Date = new Date()): Date {
  const safeRetryCount = Number.isFinite(retryCount) ? Math.max(0, Math.floor(retryCount)) : 0
  const delayMinutes = RETRY_DELAYS_MINUTES[Math.min(safeRetryCount, RETRY_DELAYS_MINUTES.length - 1)]
  return new Date(now.getTime() + delayMinutes * 60 * 1000)
}

export function buildEmailRetryMetadata(
  retryPayload: EmailRetryPayload,
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    ...extra,
    retry_payload: retryPayload,
  }
}

export function readEmailRetryPayload(metadata: unknown): EmailRetryPayload | null {
  if (!metadata || typeof metadata !== 'object') return null
  const payload = (metadata as Record<string, unknown>).retry_payload
  if (!payload || typeof payload !== 'object') return null

  const kind = (payload as { kind?: unknown }).kind
  if (kind === 'confirmation' || kind === 'reminder' || kind === 'booking_confirmation') {
    return payload as EmailRetryPayload
  }

  return null
}

/** A message that could not go out waits here for another try. A failure to store it only gets logged */
export async function queueNotificationRetry(params: QueueNotificationRetryParams): Promise<NotificationRetryRow | null> {
  if (!isRetryableNotificationError(params.errorMessage)) return null

  const nextRetryAt = (params.nextRetryAt || calculateNotificationRetryAt(0)).toISOString()
  const metadata = { ...(params.metadata || {}), queued_from: 'initial_failure' }

  try {
    const waiting = (await listNotificationRows(QUEUE))
      .filter((row) =>
        row.channel === params.channel &&
        row.notification_id === params.notificationId &&
        ['pending', 'processing'].includes(row.status))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]

    if (waiting) {
      const changes = {
        status: 'pending',
        provider: params.provider || waiting.provider || null,
        provider_message_id: params.providerMessageId || waiting.provider_message_id || null,
        reason: params.reason || waiting.reason || 'transient_provider_failure',
        error_message: params.errorMessage || waiting.error_message || null,
        max_attempts: params.maxAttempts || waiting.max_attempts || 3,
        next_retry_at: nextRetryAt,
        metadata: { ...(waiting.metadata || {}), ...metadata },
      }
      await patchNotificationRow(QUEUE, waiting.id, changes)
      return { ...waiting, ...changes } as unknown as NotificationRetryRow
    }

    return (await insertNotificationRow(QUEUE, {
      clinic_id: params.clinicId,
      channel: params.channel,
      notification_id: params.notificationId,
      provider: params.provider || null,
      provider_message_id: params.providerMessageId || null,
      status: 'pending',
      reason: params.reason || 'transient_provider_failure',
      error_message: params.errorMessage || null,
      retry_count: 0,
      max_attempts: params.maxAttempts || 3,
      next_retry_at: nextRetryAt,
      last_attempt_at: null,
      processed_at: null,
      metadata,
    })) as unknown as NotificationRetryRow
  } catch (error) {
    console.error('[notification-retry] Failed to queue retry:', error)
    return null
  }
}

export async function listDueNotificationRetries(limit = 25, now: Date = new Date()): Promise<NotificationRetryRow[]> {
  const due = (await listNotificationRows(QUEUE))
    .filter((row) => row.status === 'pending' && String(row.next_retry_at ?? '') <= now.toISOString())
    .sort((a, b) => String(a.next_retry_at ?? '').localeCompare(String(b.next_retry_at ?? '')))
  return due.slice(0, Math.max(1, Math.min(limit, 100))) as unknown as NotificationRetryRow[]
}

/** Before the message goes out, so it can not go out twice when what comes after fails */
export async function markNotificationRetryProcessing(retryId: string): Promise<void> {
  await patchNotificationRow(QUEUE, retryId, { status: 'processing', last_attempt_at: new Date().toISOString() })
}

export async function markNotificationRetrySucceeded(retryId: string, update: RetryStateUpdate = {}): Promise<void> {
  await patchNotificationRow(QUEUE, retryId, {
    status: 'succeeded',
    provider_message_id: update.providerMessageId || null,
    error_message: null,
    processed_at: new Date().toISOString(),
  })
}

export async function rescheduleNotificationRetry(
  retryId: string,
  update: Required<Pick<RetryStateUpdate, 'retryCount' | 'nextRetryAt'>> & RetryStateUpdate
): Promise<void> {
  await patchNotificationRow(QUEUE, retryId, {
    status: 'pending',
    retry_count: update.retryCount,
    next_retry_at: update.nextRetryAt.toISOString(),
    error_message: update.errorMessage || null,
    provider_message_id: update.providerMessageId || null,
  })
}

export async function abandonNotificationRetry(
  retryId: string,
  update: Required<Pick<RetryStateUpdate, 'retryCount'>> & RetryStateUpdate
): Promise<void> {
  await patchNotificationRow(QUEUE, retryId, {
    status: 'abandoned',
    retry_count: update.retryCount,
    error_message: update.errorMessage || null,
    provider_message_id: update.providerMessageId || null,
    processed_at: new Date().toISOString(),
  })
}
