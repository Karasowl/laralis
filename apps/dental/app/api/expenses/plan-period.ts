import { CLINIC_TIME_ZONE } from '@/lib/ai/data-tools/values'
import type { Period } from '@/lib/calc/period'
import { formatDateToISO } from '@/lib/date-utils'

/** Today in the clinic. Its evening is already tomorrow in UTC */
export const clinicToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TIME_ZONE }).format(new Date())

/** The current month of the clinic, from its first to its last day */
export function clinicMonth(): Period {
  const [year, month] = clinicToday().split('-').map(Number)
  return {
    from: formatDateToISO(new Date(year, month - 1, 1)),
    to: formatDateToISO(new Date(year, month, 0)),
  }
}
