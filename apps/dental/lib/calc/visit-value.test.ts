import { describe, expect, it } from 'vitest'
import { visitValueCents } from './visit-value'

describe('visitValueCents', () => {
  it('divides by the visits, not by the treatments', () => {
    // 40 treatments of $500 done in 20 visits
    expect(visitValueCents(2_000_000, 20)).toBe(100_000)
  })

  it('gives whole cents', () => {
    expect(visitValueCents(100_000, 3)).toBe(33_333)
  })

  it('has nothing to say without visits, without income or without permission to see them', () => {
    expect(visitValueCents(2_000_000, 0)).toBeNull()
    expect(visitValueCents(0, 4)).toBeNull()
    expect(visitValueCents(2_000_000, undefined)).toBeNull()
    expect(visitValueCents(undefined, 20)).toBeNull()
  })
})
