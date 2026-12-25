import { NextRequest, NextResponse } from 'next/server'
import { requireCronAuth } from '@/lib/cron-auth'
import { patchNotificationRow } from '@/lib/notifications/rows'
import { readDueReminders } from './due-reminders'
import { sendReminder } from './send-reminder'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Unknown error')

/** GET /api/cron/send-reminders - Every 15 minutes, the reminders of appointments whose time has come. */
export async function GET(request: NextRequest) {
  const denied = requireCronAuth(request)
  if (denied) return denied

  const startedAt = Date.now()
  const results = {
    processed: 0,
    sent: 0,
    failed: 0,
    skipped: 0,
    push: { attempted: 0, sent: 0, failed: 0, skipped: 0 },
    errors: [] as string[],
  }

  try {
    const now = new Date(startedAt)
    for (const due of await readDueReminders(now)) {
      const { id } = due.reminder
      results.processed += 1
      try {
        const { status, reason, push } = await sendReminder(request, due, now)
        if (status === 'cancelled') results.skipped += 1
        else results[status] += 1
        if (status === 'failed') results.errors.push(`Reminder ${id}: ${reason}`)
        for (const key of Object.keys(results.push) as Array<keyof typeof results.push>) {
          results.push[key] += push?.[key] ?? 0
        }
      } catch (error) {
        console.error(`[cron/send-reminders] Error processing reminder ${id}:`, error)
        results.failed += 1
        results.errors.push(`Reminder ${id}: ${messageOf(error)}`)
        await patchNotificationRow('scheduled_reminders', id, { status: 'failed', error_message: messageOf(error) })
          .catch((patchError) => console.error(`[cron/send-reminders] Could not mark reminder ${id}:`, patchError))
      }
    }

    return NextResponse.json({ message: 'Reminder processing complete', ...results, duration: Date.now() - startedAt })
  } catch (error) {
    console.error('[cron/send-reminders] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error', ...results, duration: Date.now() - startedAt }, { status: 500 })
  }
}
