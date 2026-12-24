import { pesosToCents } from '@/lib/money'

const TYPED_AMOUNT = /^(\d+|\d{1,3}(,\d{3})+)?(\.\d*)?$/

/** Cents of a typed or pasted amount, zero when it is empty, or null when it cannot be read. */
export function parseGoalCents(typed: string): number | null {
  const text = typed.replace(/[\s$]/g, '')
  if (!TYPED_AMOUNT.test(text) || text === '.') return null
  const cents = pesosToCents(Number(text.replace(/,/g, '')))
  return Number.isSafeInteger(cents) ? cents : null
}
