import { formatCurrency } from '@/lib/money'

export interface MoneyFormat {
  currency: string
  locale: string
}

/** Full amount. A rounding residue never reads as "-$0.00". */
export function formatPanelMoney(cents: number, format: MoneyFormat): string {
  const whole = Number.isFinite(cents) ? Math.round(cents) : 0
  return formatCurrency(whole === 0 ? 0 : whole, format)
}

/** "12,346%", with the separators that the money uses. */
export function formatPanelPercent(value: number, digits: number, { locale }: MoneyFormat): string {
  const rounded = Number(value.toFixed(digits)) || 0
  const options = { minimumFractionDigits: digits, maximumFractionDigits: digits }
  return `${new Intl.NumberFormat(locale, options).format(rounded)}%`
}

/** Symbol of the currency, apart from the amount when it takes several letters. */
function axisPrefix({ currency, locale }: MoneyFormat): string {
  let symbol = '$'
  try {
    const parts = new Intl.NumberFormat(locale, { style: 'currency', currency }).formatToParts(0)
    symbol = parts.find((part) => part.type === 'currency')?.value || symbol
  } catch {
    // An unknown currency keeps the usual symbol
  }
  return symbol.length > 1 ? `${symbol} ` : symbol
}

/** Short amount for chart axes, in the language of the screen: "-$47 mil", "$1.35M". */
export function formatPanelAxis(cents: number, uiLocale: string, format: MoneyFormat): string {
  const amount = Math.abs(cents) / 100
  // A chart without amounts goes from 0 to 4 cents, and each of them would read as one more zero
  if (amount > 0 && amount < 1) return ''

  const [value, unit] = amount >= 1_000_000
    ? [amount / 1_000_000, 'M']
    : amount >= 1_000 ? [amount / 1_000, uiLocale.startsWith('es') ? ' mil' : 'K'] : [amount, '']
  const number = new Intl.NumberFormat(format.locale, { maximumFractionDigits: 2 }).format(value)
  // The chart would break the label at a normal space
  return `${cents < 0 ? '-' : ''}${axisPrefix(format)}${number}${unit}`.replace(/ /g, '\u00a0')
}

/** Width in pixels of an axis with amounts. "USD 25.5 mil" needs more than "$25.5 mil". */
export function panelAxisWidth(format: MoneyFormat): number {
  return 57 + 7 * axisPrefix(format).length
}
