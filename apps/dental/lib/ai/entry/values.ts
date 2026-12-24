/** Turns what the person said into the value of a field. Pure functions, the same for typed text and for the model's reading. */
import { z } from 'zod'
import type { EntryField } from '../contexts/EntityContextBuilder'
import { normalizeText } from '../data-tools/values'
import { isCalendarDay } from '../snapshot/rows'

export type EntryProblem =
  | 'phone'
  | 'email'
  | 'date'
  | 'futureDate'
  | 'money'
  | 'number'
  | 'range'
  | 'step'
  | 'choice'
  | 'empty'

export type EntryReading = { value: string | number; problem?: undefined } | { value?: undefined; problem: EntryProblem }

const MAX_TEXT = 2000
const MAX_PESOS = 90_000_000_000

/** How much each word counts in the unit the form saves */
const UNITS: Record<string, Array<[word: RegExp, times: number]>> = {
  money: [[/^(pesos|mxn)$/, 1]],
  est_minutes: [[/^min(uto|ute)?s?$/, 1], [/^(horas?|hours?|h)$/, 60]],
  minutes: [[/^min(uto|ute)?s?$/, 1], [/^(horas?|hours?|h)$/, 60]],
  hours_per_day: [[/^(horas?|hours?|h)$/, 1]],
  work_days: [[/^(dias?|days?)$/, 1]],
  real_pct: [[/^(%|por ciento|percent)$/, 1]],
  portions: [[/^(porcion(es)?|portions?)$/, 1]],
  depreciation_months: [[/^(mes(es)?|months?)$/, 1], [/^(anos?|years?)$/, 12]],
}

/** "$1,500.50 pesos", "45 min", "5 años". Null when it is anything else */
function numberFrom(raw: unknown, unit: string): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  const match = normalizeText(raw).match(/^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*([^\d.,]*)\.?$/)
  if (!match) return null
  const word = match[3].trim()
  const times = word ? UNITS[unit]?.find(([pattern]) => pattern.test(word))?.[1] : 1
  return times ? Number(match[1].replace(/,/g, '') + (match[2] ?? '')) * times : null
}

const CENTS_APART = /^(.*?\d)\s*(?:pesos)?\s+con\s+(\d{1,2})\s*centavos?\.?$/i

/** Voice writes "1250 pesos con 50 centavos" */
function pesosFrom(raw: unknown): number | null {
  const apart = String(raw).trim().match(CENTS_APART)
  if (!apart) return numberFrom(raw, 'money')
  const pesos = numberFrom(apart[1], 'money')
  return pesos !== null && Number.isInteger(pesos) ? pesos + Number(apart[2]) / 100 : null
}

const MONTHS = [
  ['enero', 'january'],
  ['febrero', 'february'],
  ['marzo', 'march'],
  ['abril', 'april'],
  ['mayo', 'may'],
  ['junio', 'june'],
  ['julio', 'july'],
  ['agosto', 'august'],
  ['septiembre', 'september', 'setiembre'],
  ['octubre', 'october'],
  ['noviembre', 'november'],
  ['diciembre', 'december'],
]

const DAYS_FROM_TODAY: Record<string, number> = { hoy: 0, today: 0, ayer: -1, yesterday: -1, manana: 1, tomorrow: 1 }

const calendarDay = (year: string, month: number | string, day: string): string | null => {
  const date = `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`
  return isCalendarDay(date) ? date : null
}

function readDate(raw: string, today: string): string | null {
  const said = normalizeText(raw).replace(/\.$/, '')
  if (/^\d{4}-\d{2}-\d{2}(t|$)/.test(said)) return isCalendarDay(said.slice(0, 10)) ? said.slice(0, 10) : null
  const slashes = said.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (slashes) return calendarDay(slashes[3], slashes[2], slashes[1])

  const words = said.match(/^(\d{1,2})(?: de)? ([a-z]+)(?: del?|,)? (\d{4})$/) ?? said.match(/^([a-z]+) (\d{1,2}),? (\d{4})$/)
  if (words) {
    const [day, name] = /^\d/.test(words[1]) ? [words[1], words[2]] : [words[2], words[1]]
    const month = MONTHS.findIndex((names) => names.includes(name)) + 1
    return month > 0 ? calendarDay(words[3], month, day) : null
  }

  const days = DAYS_FROM_TODAY[said]
  if (days === undefined) return null
  const date = new Date(`${today}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Voice writes "ana arroba ejemplo punto com" */
function emailFrom(said: string): string {
  if (said.includes('@')) return said.toLowerCase().replace(/\s/g, '')
  return normalizeText(said)
    .replace(/\s*\barroba\b\s*/g, '@')
    .replace(/\s*\bpunto\b\s*/g, '.')
    .replace(/\s*\bguion bajo\b\s*/g, '_')
    .replace(/\s*\bguion\b\s*/g, '-')
    .replace(/\s/g, '')
    .replace(/\.$/, '')
}

/**
 * The value to save, or what is wrong with it. `labels` are the options of the field in the
 * language of the person.
 */
export function readEntryValue(field: EntryField, raw: unknown, today: string, labels: Record<string, string> = {}): EntryReading {
  const said = String(raw ?? '').trim()
  if (!said) return { problem: 'empty' }

  switch (field.kind) {
    case 'phone': {
      const digits = said.replace(/[\s(),.-]/g, '')
      return /^\+?\d{10,15}$/.test(digits) ? { value: digits } : { problem: 'phone' }
    }
    case 'email': {
      const email = emailFrom(said)
      return z.string().email().safeParse(email).success ? { value: email } : { problem: 'email' }
    }
    case 'date': {
      const day = readDate(said, today)
      if (!day) return { problem: 'date' }
      return field.past && day > today ? { problem: 'futureDate' } : { value: day }
    }
    case 'money': {
      const pesos = pesosFrom(raw)
      if (pesos === null || pesos <= 0 || pesos > MAX_PESOS) return { problem: 'money' }
      const cents = Math.round(pesos * 100)
      return cents > 0 ? { value: field.unit === 'cents' ? cents : cents / 100 } : { problem: 'money' }
    }
    case 'number': {
      const value = numberFrom(raw, field.name)
      if (value === null || (!field.decimals && !Number.isInteger(value))) return { problem: 'number' }
      if (value < field.min || value > field.max) return { problem: 'range' }
      return field.step && value % field.step !== 0 ? { problem: 'step' } : { value }
    }
    case 'choice': {
      // Voice adds a final period
      const wanted = normalizeText(said).replace(/\.$/, '')
      const option = field.options.find((key) => key === wanted || normalizeText(labels[key]) === wanted)
      return option ? { value: option } : { problem: 'choice' }
    }
    default:
      return { value: said.slice(0, MAX_TEXT) }
  }
}

/** Fields that hold a name or a few words. The others take whole sentences */
const SHORT_TEXTS = ['first_name', 'last_name', 'name', 'presentation', 'concept', 'vendor']
const PERSON_NAMES = ['first_name', 'last_name']
const SHORT_WORDS = 4

const TALKING =
  /\?|\b(se llama|llamad[oa]|(nombre|apellidos?|direccion|proveedor) (es|son)|es para|no (lo )?(tengo|se)|ningun[oa]?|saltar|omitir|pasar|siguiente|skip|next|none|ayuda|help|que (es|pongo|escribo)|what|his name|her name|is called)\b/

/** True when the text is not just the value: a sentence around it, a question or a wish to skip it */
export function needsReading(field: EntryField, said: string): boolean {
  if (TALKING.test(normalizeText(said))) return true
  return SHORT_TEXTS.includes(field.name) && said.trim().split(/\s+/).length > SHORT_WORDS
}

/** Voice adds a final period, and names are often typed in lower case */
export function tidyText(field: EntryField, said: string): string {
  if (!SHORT_TEXTS.includes(field.name)) return said.trim()
  const clean = said.trim().replace(/[.,;]+$/, '')
  return PERSON_NAMES.includes(field.name) && clean === clean.toLowerCase()
    ? clean.replace(/(^|[\s-])(\S)/g, (_match, before: string, letter: string) => before + letter.toUpperCase())
    : clean
}

export interface EntryRecord {
  id: string
  label: string
  /** What else the save needs from it */
  detail?: Record<string, unknown>
}

/**
 * Records that match what the person said: the same name, a name inside the sentence, or every word
 * said is part of the name. More than one means that the person has to be more precise.
 */
export function matchRecords(said: string, records: EntryRecord[]): EntryRecord[] {
  const wanted = normalizeText(said).replace(/[¿?¡!.,;:"']/g, ' ').replace(/\s+/g, ' ').trim()
  if (!wanted) return []
  const named = records.map((record) => ({ record, name: normalizeText(record.label).replace(/\s+/g, ' ') }))

  const same = named.filter(({ name }) => name === wanted || name.split(' / ').pop() === wanted)
  if (same.length > 0) return same.map(({ record }) => record)

  const inside = named.filter(({ name }) => name && ` ${wanted} `.includes(` ${name} `))
  if (inside.length > 0) {
    // "Limpieza profunda" also contains "Limpieza": the longest one is what they said
    const longest = Math.max(...inside.map(({ name }) => name.length))
    return inside.filter(({ name }) => name.length === longest).map(({ record }) => record)
  }

  const words = wanted.split(' ')
  return named
    .filter(({ name }) => {
      const parts = name.split(/[\s/]+/)
      return words.every((word) => parts.some((part) => part.startsWith(word)))
    })
    .map(({ record }) => record)
}
