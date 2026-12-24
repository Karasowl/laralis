import { toast } from 'sonner'

/** How the change ended in Google Calendar */
export interface CalendarSyncResult {
  success: boolean
  eventId?: string | null
  error?: {
    code: 'not_connected' | 'token_expired' | 'api_error' | 'invalid_status'
    message: string
  }
}

/** Says it only when something went wrong. A state that does not go to the calendar is not a problem */
export function showCalendarSyncToast(calendarSync: CalendarSyncResult | undefined, t: (key: string) => string) {
  switch (calendarSync?.error?.code) {
    case 'not_connected':
      return toast.warning(t('settings.calendar.syncNotConnected'), { duration: 5000 })
    case 'token_expired':
      return toast.warning(t('settings.calendar.syncTokenExpired'), { duration: 5000 })
    case 'api_error':
      return toast.error(t('settings.calendar.syncApiError'), { duration: 5000 })
  }
}
