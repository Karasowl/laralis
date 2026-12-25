import { describe, expect, it } from 'vitest'
import { judgeAds, type AdResults } from './ad-verdict'

const results = (changes: Partial<AdResults> = {}): AdResults => ({
  spendCents: 200_000,
  revenueCents: 1_800_000,
  campaignPatients: 16,
  newPatients: 16,
  hasCampaigns: true,
  ...changes,
})

describe('judgeAds', () => {
  it('says how much came back for each peso spent', () => {
    expect(judgeAds(results())).toEqual({ case: 'worth_it', backPerPesoCents: 900, uncountedPatients: 0 })
  })

  it.each([
    ['less came back than what was spent', { revenueCents: 50_000 }, 'less_back', 25],
    ['the patients have not paid yet', { revenueCents: 0 }, 'less_back', 0],
    ['exactly the same came back', { revenueCents: 200_000 }, 'worth_it', 100],
    ['nobody came', { revenueCents: 0, campaignPatients: 0 }, 'nobody_new', 0],
    ['there is no campaign to know who it brought', { revenueCents: 0, campaignPatients: 0, hasCampaigns: false }, 'spend_without_campaigns', 0],
    ['patients came and no spending was written down', { spendCents: 0 }, 'patients_without_spend', null],
    ['the campaigns spent nothing and brought nobody', { spendCents: 0, revenueCents: 0, campaignPatients: 0 }, 'no_spend', null],
    ['the clinic does not advertise', { spendCents: 0, revenueCents: 0, campaignPatients: 0, hasCampaigns: false }, 'no_campaigns', null],
  ])('tells the case when %s', (_, changes, verdict, backPerPesoCents) => {
    expect(judgeAds(results(changes))).toMatchObject({ case: verdict, backPerPesoCents })
  })

  it('never reads as all the money back when a part is missing', () => {
    expect(judgeAds(results({ revenueCents: 199_900 }))).toMatchObject({ case: 'less_back', backPerPesoCents: 99 })
  })

  it('counts apart the new patients without a campaign', () => {
    expect(judgeAds(results({ newPatients: 20 })).uncountedPatients).toBe(4)
    expect(judgeAds(results({ campaignPatients: 0, newPatients: 5 })).uncountedPatients).toBe(5)
    // The other answer has not arrived, or failed
    expect(judgeAds(results({ newPatients: 0 })).uncountedPatients).toBe(0)
  })

  it('does not talk about them when there is no advertising to judge', () => {
    const quiet = results({ spendCents: 0, revenueCents: 0, campaignPatients: 0, newPatients: 8 })
    expect(judgeAds(quiet).uncountedPatients).toBe(0)
  })
})
