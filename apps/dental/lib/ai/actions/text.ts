/** Turns changes and analyses into text in the person's language. Used by the card and by the server. */
import { parseLocalDate } from '@/lib/date-utils'
import type { ActionChange, ChangeValue } from './changes'

export interface ActionText {
  /** Translator of the aiAssistant namespace */
  t: (key: string, values?: Record<string, string | number>) => string
  money: (cents: number) => string
  /** Language for numbers and dates */
  locale: string
}

/** Format of numbers and dates for a language of the app */
export const numberLocale = (language: string) => (language === 'es' ? 'es-MX' : 'en-US')

export const formatPercent = (value: number, locale: string) =>
  `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)}%`

export const formatDay = (day: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(parseLocalDate(day))

export function formatValue(value: ChangeValue, { t, money, locale }: ActionText): string {
  switch (value.kind) {
    case 'money':
      return money(value.cents)
    case 'percent':
      return formatPercent(value.value, locale)
    case 'number':
      return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value.value)
    case 'date':
      return formatDay(value.day, locale)
    case 'discount':
      if (value.type === 'percentage') return formatPercent(value.value, locale)
      // Fixed discounts are saved in pesos
      return value.type === 'fixed' ? money(Math.round(value.value * 100)) : t('actions.noDiscount')
    case 'note':
      return t(`actions.notes.${value.key}`)
    default:
      return value.text
  }
}

/** Difference between two amounts of money, or null when there is nothing to compare with */
export function changePercent({ before, after }: ActionChange): number | null {
  if (before?.kind !== 'money' || after.kind !== 'money' || before.cents <= 0) return null
  return ((after.cents - before.cents) / before.cents) * 100
}

export function formatDifference(percent: number | null, text: ActionText): string {
  if (percent === null) return text.t('results.noBaseline')
  return `${percent > 0 ? '+' : ''}${formatPercent(percent, text.locale)}`
}

/** Names come from the clinic's records: keep their symbols from turning into formatting */
export const plain = (value: string) => value.replace(/([\\`*_{}[\]<>#|~])/g, '\\$1')

export function changeLine(change: ActionChange, text: ActionText): string {
  const value = (part: ChangeValue) => (part.kind === 'text' ? plain(part.text) : formatValue(part, text))
  const name = change.label ? plain(change.label) : text.t(`actions.fields.${change.field}`)
  const values = change.before ? `${value(change.before)} → ${value(change.after)}` : value(change.after)
  return `- ${name}: ${values}`
}
