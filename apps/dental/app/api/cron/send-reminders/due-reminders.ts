import { listNotificationRows, readNotificationRow, type StoredNotification } from '@/lib/notifications/rows'

const MOST_PER_RUN = 50

export interface DueReminder {
  reminder: StoredNotification
  /** Null when somebody deleted it, and then there is nobody to remind */
  treatment: StoredNotification | null
  service: StoredNotification | null
  patient: StoredNotification | null
  clinic: StoredNotification | null
}

/**
 * The reminders whose time has come, the oldest first, with what their message says. Each row is read by its
 * id: this runs every 15 minutes, and reading whole tables to find nothing is what Convex charges for.
 */
export async function readDueReminders(now: Date): Promise<DueReminder[]> {
  const due = (await listNotificationRows('scheduled_reminders'))
    .filter((row) => row.status === 'pending' && Date.parse(row.scheduled_for) <= now.getTime())
    .sort((a, b) => Date.parse(a.scheduled_for) - Date.parse(b.scheduled_for))
    .slice(0, MOST_PER_RUN)

  const read = (table: string, id: unknown) => (id ? readNotificationRow(table, String(id)) : null)
  return Promise.all(due.map(async (reminder) => {
    const [treatment, clinic] = await Promise.all([
      read('treatments', reminder.treatment_id),
      read('clinics', reminder.clinic_id),
    ])
    // Of the appointment and not of the reminder: somebody may have corrected whose it is
    const [service, patient] = await Promise.all([
      read('services', treatment?.service_id),
      read('patients', treatment?.patient_id),
    ])
    return { reminder, treatment, service, patient, clinic }
  }))
}
