import { describe, expect, it } from 'vitest'
import { findSharesProblem, isLinkedTo, splitSpend, toCampaignLink, withoutCampaign } from './campaign-shares'

const part = (campaign_id: string, amount_cents: number) => ({ campaign_id, amount_cents })

describe('splitSpend', () => {
  it('gives the whole expense to its campaign, as always', () => {
    expect(splitSpend({ amount_cents: 25050, campaign_id: 'spring' })).toEqual({ shares: [part('spring', 25050)], unlinkedCents: 0 })
    expect(splitSpend({ amount_cents: 25050, campaign_id: null })).toEqual({ shares: [], unlinkedCents: 25050 })
    // One from before the parts existed
    expect(splitSpend({ amount_cents: 25050 })).toEqual({ shares: [], unlinkedCents: 25050 })
  })

  it('shares it among several and says how much is left', () => {
    const shares = [part('spring', 90000), part('summer', 30000)]
    expect(splitSpend({ amount_cents: 140000, campaign_id: null, campaign_shares: shares })).toEqual({ shares, unlinkedCents: 20000 })
  })

  it('returns the money of a deleted campaign to what nobody linked', () => {
    const known = new Set(['spring'])
    const shares = [part('gone', 90000), part('spring', 30000)]
    expect(splitSpend({ amount_cents: 140000, campaign_shares: shares }, known)).toEqual({
      shares: [part('spring', 30000)], unlinkedCents: 110000,
    })
    expect(splitSpend({ amount_cents: 140000, campaign_id: 'gone' }, known)).toEqual({ shares: [], unlinkedCents: 140000 })
  })

  it('never gives more than what was spent, whatever is stored', () => {
    const shares = [part('spring', 90000), part('summer', 30000), part('fall', 5000)]
    expect(splitSpend({ amount_cents: 100000, campaign_shares: shares })).toEqual({
      shares: [part('spring', 90000), part('summer', 10000)], unlinkedCents: 0,
    })
    expect(splitSpend({ amount_cents: 100000, campaign_shares: [part('spring', -500)] })).toEqual({ shares: [], unlinkedCents: 100000 })
  })
})

describe('findSharesProblem', () => {
  it('accepts up to the last cent and not one more', () => {
    expect(findSharesProblem([part('spring', 90000), part('summer', 50000)], 140000)).toBeNull()
    expect(findSharesProblem([part('spring', 90000), part('summer', 50001)], 140000)).toBe('tooMuch')
    expect(findSharesProblem([], 140000)).toBeNull()
  })

  it('refuses a repeated campaign, and what is not an amount', () => {
    expect(findSharesProblem([part('spring', 100), part('spring', 200)], 140000)).toBe('repeated')
    for (const cents of [0, -100, 10.5, NaN]) expect(findSharesProblem([part('spring', cents)], 140000)).toBe('amount')
  })
})

describe('what is stored', () => {
  it('uses the parts only when the expense is not whole of one campaign', () => {
    expect(toCampaignLink([part('spring', 140000)], 140000)).toEqual({ campaign_id: 'spring', campaign_shares: null })
    expect(toCampaignLink([part('spring', 90000)], 140000)).toEqual({ campaign_id: null, campaign_shares: [part('spring', 90000)] })
    expect(toCampaignLink([], 140000)).toEqual({ campaign_id: null, campaign_shares: null })
  })

  it('takes away only the campaign that is deleted', () => {
    const shares = [part('spring', 90000), part('summer', 30000)]
    expect(withoutCampaign({ campaign_shares: shares }, 'spring')).toEqual({ campaign_id: null, campaign_shares: [part('summer', 30000)] })
    expect(withoutCampaign({ campaign_shares: [part('spring', 90000)] }, 'spring')).toEqual({ campaign_id: null, campaign_shares: null })
    expect(withoutCampaign({ campaign_id: 'spring' }, 'spring')).toEqual({ campaign_id: null, campaign_shares: null })
    expect([isLinkedTo({ campaign_shares: shares }, 'summer'), isLinkedTo({ campaign_shares: shares }, 'fall')]).toEqual([true, false])
  })
})
