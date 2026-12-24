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

const numberFrom = (raw: unknown): number | null => {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  // "$1,500.50 pesos", "45 min", "75%", "5 años"
  const match = String(raw).trim().match(/^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(?:pesos|mxn|%|min(?:uto)?s?|minutes?|d[ií]as?|days?|horas?|hours?|meses|months?|porciones|portions?)?\.?$/i)
  return match ? Number(match[1].replace(/,/g, '') + (match[2] ?? '')) : null
}

const YEARS = /^(\d+)\s*(?:años?|years?)$/i

function readDate(raw: string, today: string): string | null {
  if (isCalendarDay(raw.slice(0, 10)) && /^\d{4}-\d{2}-\d{2}(T|$)/.test(raw)) return raw.slice(0, 10)
  const slashes = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (slashes) {
    const day = `${slashes[3]}-${slashes[2].padStart(2, '0')}-${slashes[1].padStart(2, '0')}`
    return isCalendarDay(day) ? day : null
  }
  return ['hoy', 'today'].includes(normalizeText(raw)) ? today : null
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
      const digits = said.replace(/[\s().-]/g, '')
      return /^\+?\d{10,15}$/.test(digits) ? { value: digits } : { problem: 'phone' }
    }
    case 'email': {
      const email = said.toLowerCase().replace(/\s/g, '')
      return z.string().email().safeParse(email).success ? { value: email } : { problem: 'email' }
    }
    case 'date': {
      const day = readDate(said, today)
      if (!day) return { problem: 'date' }
      return field.past && day > today ? { problem: 'futureDate' } : { value: day }
    }
    case 'money': {
      const pesos = numberFrom(raw)
      if (pesos === null || pesos <= 0 || pesos > MAX_PESOS) return { problem: 'money' }
      const cents = Math.round(pesos * 100)
      return cents > 0 ? { value: field.unit === 'cents' ? cents : cents / 100 } : { problem: 'money' }
    }
    case 'number': {
      const years = field.step === 12 ? said.match(YEARS) : null
      const value = years ? Number(years[1]) * 12 : numberFrom(raw)
      if (value === null || (!field.decimals && !Number.isInteger(value))) return { problem: 'number' }
      if (value < field.min || value > field.max) return { problem: 'range' }
      return field.step && value % field.step !== 0 ? { problem: 'step' } : { value }
    }
    case 'choice': {
      const wanted = normalizeText(said)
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
