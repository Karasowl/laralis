import { describe, expect, it } from 'vitest'
import { oneLineSize } from './FitAmount'

/** Part of the width of the card, in hundredths, that the letter of an amount can measure. */
const share = (amount: string) => Number(oneLineSize(amount)?.match(/([\d.]+)cqi/)?.[1])

describe('oneLineSize', () => {
  it('leaves the letter of the card while the amount fits', () => {
    expect(oneLineSize('$77,750.00')).toMatch(/^min\(1em, /)
  })

  it('makes it smaller as the amount gets longer', () => {
    expect(share('$1,250,000.00')).toBeLessThan(share('$77,750.00'))
    expect(share('USD\u00a01,250,000.00')).toBeLessThan(share('$1,250,000.00'))
  })

  it('keeps room for every digit, so none is cut', () => {
    // Ten characters of 0.65 ems and three of 0.27, measured with the letters of the app
    expect(100 / share('$1,250,000.00')).toBeGreaterThan(10 * 0.65 + 3 * 0.27)
  })

  it('does not touch a text without digits, which can take two lines', () => {
    expect(oneLineSize('No disponible')).toBeUndefined()
    expect(oneLineSize('***')).toBeUndefined()
  })
})
