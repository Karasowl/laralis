import { addCalendarDays, getClinicToday, isCalendarDate } from '@/lib/calendar/clinic-time'

/** For what already happened, like a visit or a prescription: a day that exists and is not still to come */
export const isPastDay = (value: unknown, today: string): value is string => isCalendarDate(value) && value <= today

/**
 * The same for the server, which does not know what day it is where the request comes from. At 23:30 in
 * Mexico City it is already tomorrow in Cancún, and what the form puts by itself would be refused. The
 * form does compare with the day of the device.
 */
export const canHaveHappened = (value: unknown, today: string = getClinicToday()): value is string =>
  isPastDay(value, addCalendarDays(today, 1))

/** Often it is the year that was written wrong */
export const isOverAYearOld = (day: string, today: string) =>
  isCalendarDate(day) && day < `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`
