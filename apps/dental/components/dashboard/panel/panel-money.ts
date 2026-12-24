import { formatCompactCurrency, formatCurrency } from '@/lib/money'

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

function currencySymbol({ currency, locale }: MoneyFormat): string {
  try {
    const parts = new Intl.NumberFormat(locale, { style: 'currency', currency }).formatToParts(0)
    return parts.find((part) => part.type === 'currency')?.value || '$'
  } catch {
    return '$'
  }
}

/** Short amount for chart axes, in the language of the screen: "-$47 mil", "$1.2M". */
export function formatPanelAxis(cents: number, uiLocale: string, format: MoneyFormat): string {
  const symbol = currencySymbol(format)
  const amount = formatCompactCurrency(Math.abs(cents), uiLocale).replace(/^\$/, '')
  const prefix = symbol.length > 1 ? `${symbol} ` : symbol
  return `${cents < 0 ? '-' : ''}${prefix}${amount}`
}
