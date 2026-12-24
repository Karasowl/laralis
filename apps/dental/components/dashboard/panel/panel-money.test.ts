import { describe, expect, it } from 'vitest'
import { formatPanelAxis, formatPanelMoney, formatPanelPercent, panelAxisWidth } from './panel-money'

const mxn = { currency: 'MXN', locale: 'es-MX' }

describe('formatPanelMoney', () => {
  it('puts the minus sign before the symbol', () => {
    expect(formatPanelMoney(-4_680_000, mxn)).toBe('-$46,800.00')
  })

  it('never shows a negative zero', () => {
    expect(formatPanelMoney(-0, mxn)).toBe('$0.00')
    expect(formatPanelMoney(-0.4, mxn)).toBe('$0.00')
    expect(formatPanelMoney(Number.NaN, mxn)).toBe('$0.00')
  })

  it('uses the currency of the clinic', () => {
    expect(formatPanelMoney(123_456, { currency: 'USD', locale: 'en-US' })).toBe('$1,234.56')
  })
})

describe('formatPanelPercent', () => {
  it('separates the thousands like the money does', () => {
    expect(formatPanelPercent(12_345_579, 0, mxn)).toBe('12,345,579%')
    expect(formatPanelPercent(854.545, 1, mxn)).toBe('854.5%')
    expect(formatPanelPercent(-60, 0, mxn)).toBe('-60%')
  })

  it('never shows a negative zero', () => {
    expect(formatPanelPercent(-0.04, 1, mxn)).toBe('0.0%')
  })
})

describe('formatPanelAxis', () => {
  /** The chart breaks a label at its normal spaces, so there cannot be any. */
  const oneLine = (text: string) => text.replace(/ /g, '\u00a0')

  it('reads the value as cents', () => {
    expect(formatPanelAxis(65_000, 'es', mxn)).toBe('$650')
    expect(formatPanelAxis(800_000, 'es', mxn)).toBe(oneLine('$8 mil'))
    expect(formatPanelAxis(3_500_000, 'es', mxn)).toBe(oneLine('$35 mil'))
    expect(formatPanelAxis(150_000_000, 'es', mxn)).toBe('$1.5M')
    expect(formatPanelAxis(0, 'es', mxn)).toBe('$0')
  })

  it('writes the amount where the line is drawn, not the nearest thousand', () => {
    expect(formatPanelAxis(1_950_000, 'es', mxn)).toBe(oneLine('$19.5 mil'))
    expect(formatPanelAxis(195_000, 'es', mxn)).toBe(oneLine('$1.95 mil'))
    expect(formatPanelAxis(135_000_000, 'en', mxn)).toBe('$1.35M')
  })

  it('leaves a single zero on the axis of a chart without amounts', () => {
    expect([0, 1, 2, 3, 4].map((cents) => formatPanelAxis(cents, 'es', mxn))).toEqual(['$0', '', '', '', ''])
  })

  it('follows the language of the screen and not the one of the clinic', () => {
    expect(formatPanelAxis(3_500_000, 'en', mxn)).toBe('$35K')
  })

  it('keeps the minus sign first and separates long symbols', () => {
    expect(formatPanelAxis(-500_000, 'es', mxn)).toBe(oneLine('-$5 mil'))
    expect(formatPanelAxis(500_000, 'es', { currency: 'USD', locale: 'es-MX' })).toBe(oneLine('USD 5 mil'))
  })

  it('separates the decimals like the cards do', () => {
    expect(formatPanelAxis(850_000, 'es', { currency: 'COP', locale: 'es-CO' })).toBe(oneLine('$8,5 mil'))
  })
})

describe('panelAxisWidth', () => {
  it('leaves more room for the symbols that take several letters', () => {
    expect(panelAxisWidth(mxn)).toBe(64)
    expect(panelAxisWidth({ currency: 'BRL', locale: 'pt-BR' })).toBe(78)
    expect(panelAxisWidth({ currency: 'USD', locale: 'es-MX' })).toBe(85)
  })
})
