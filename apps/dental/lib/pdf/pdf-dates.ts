import { getClinicToday, isCalendarDate } from '@/lib/calendar/clinic-time'
import { getAge } from '@/lib/patients/patient-fields'

type SavedDate = string | null | undefined

const dateFormatter = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

function toDay(value: SavedDate): string | null {
  const day = value?.slice(0, 10)
  return isCalendarDate(day) ? day : null
}

/** A day of the calendar is the same one whatever the time zone of the server */
export function formatDate(value: SavedDate): string {
  const day = toDay(value)
  return day ? dateFormatter.format(new Date(`${day}T00:00:00Z`)) : ''
}

const monthNumber = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7))

/** The age on the day of the prescription, so an old one does not change with each birthday */
export function formatAge(birthDate: SavedDate, prescriptionDate: SavedDate): string {
  const birth = toDay(birthDate)
  const day = toDay(prescriptionDate) ?? getClinicToday()
  const years = getAge(birth, day)
  if (!birth || years === null) return ''
  if (years > 0) return years === 1 ? '1 año' : `${years} años`

  const months = monthNumber(day) - monthNumber(birth) - (day.slice(8) < birth.slice(8) ? 1 : 0)
  if (months === 0) return 'Menos de 1 mes'
  return months === 1 ? '1 mes' : `${months} meses`
}
