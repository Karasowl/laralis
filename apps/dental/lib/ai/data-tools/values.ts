/** Value helpers shared by the data engine. Pure functions. */

// Same zone the rest of the app assumes for clinic dates
export const CLINIC_TIME_ZONE = 'America/Mexico_City'

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
const MIDNIGHT_UTC = /^\d{4}-\d{2}-\d{2}[T ]00:00:00(\.0+)?(Z|\+00(:?00)?)?$/
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/
const HAS_ZONE = /(Z|[+-]\d{2}(:?\d{2})?)$/

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CLINIC_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === ''
}

/**
 * Calendar day (YYYY-MM-DD) of a date or timestamp, or null when it is not one.
 * Zoned timestamps convert to the clinic zone. Dates stored as midnight UTC stay on
 * their written day: converting them would move them to the previous one.
 */
export function toDay(value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (DATE_ONLY.test(value)) return value
  if (MIDNIGHT_UTC.test(value)) return value.slice(0, 10)
  if (!TIMESTAMP.test(value)) return null
  if (!HAS_ZONE.test(value)) return value.slice(0, 10)
  const date = new Date(value.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'))
  return Number.isNaN(date.getTime()) ? value.slice(0, 10) : dayFormatter.format(date)
}

/** Today in the clinic, whatever the clock of the server says */
export const clinicToday = (): string => dayFormatter.format(new Date())

export function isDateOnly(value: unknown): value is string {
  return typeof value === 'string' && DATE_ONLY.test(value)
}

export function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'bigint') return Number(value)
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim())) return Number(value)
  return null
}

/** Case and accent insensitive text */
export function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
}

/** Compares numbers as numbers, dates by day when asked for a day, the rest as text */
export function compareValues(a: unknown, b: unknown): number {
  if (isDateOnly(b) || isDateOnly(a)) {
    const dayA = toDay(a)
    const dayB = toDay(b)
    if (dayA && dayB) return dayA < dayB ? -1 : dayA > dayB ? 1 : 0
  }
  const numA = toNumber(a)
  const numB = toNumber(b)
  if (numA !== null && numB !== null) return numA - numB
  const textA = normalizeText(a)
  const textB = normalizeText(b)
  return textA < textB ? -1 : textA > textB ? 1 : 0
}

export type DateBucket = 'day' | 'week' | 'month' | 'year'

export function bucketDate(value: unknown, bucket: DateBucket): string | null {
  const day = toDay(value)
  if (!day) return null
  if (bucket === 'day') return day
  if (bucket === 'month') return day.slice(0, 7)
  if (bucket === 'year') return day.slice(0, 4)
  // Week: labelled with its Monday
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
  return date.toISOString().slice(0, 10)
}
