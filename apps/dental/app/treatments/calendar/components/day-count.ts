import { useTranslations } from 'next-intl'
import { isRequest, type CalendarAppointment } from '../appointments'

/** How many appointments a day has and, apart from them, how many requests: "3 citas, 1 solicitud por confirmar" */
export function useDayCount() {
  const t = useTranslations()

  return (appointments: CalendarAppointment[]) => {
    const requests = appointments.filter(isRequest).length
    const others = appointments.length - requests

    return [
      (others > 0 || requests === 0) && t('settings.calendar.appointmentsCount', { count: others }),
      requests > 0 && t('treatments.calendar.requests.toConfirm', { count: requests }),
    ].filter(Boolean).join(', ')
  }
}
