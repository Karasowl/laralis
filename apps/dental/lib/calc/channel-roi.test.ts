import { describe, expect, it } from 'vitest'
import { buildChannelRoi, totalCampaigns, type ChannelRoiInput } from './channel-roi'

const base: ChannelRoiInput = {
  from: '2026-09-01',
  to: '2026-09-30',
  campaigns: [{ id: 'fb', name: 'Facebook' }, { id: 'vol', name: 'Volantes' }],
  patients: [
    { id: 'p1', campaign_id: 'fb' },
    { id: 'p2', campaign_id: 'fb' },
    { id: 'p3', campaign_id: 'fb' },
    { id: 'p4', campaign_id: 'vol' },
    { id: 'p5', campaign_id: null },
  ],
  treatments: ['p1', 'p2', 'p3', 'p4', 'p5'].map(patient_id => ({
    patient_id,
    treatment_date: '2026-09-10',
    status: 'completed',
    price_cents: 50000,
    amount_paid_cents: 50000,
  })),
  expenses: [{ amount_cents: 100000, expense_date: '2026-09-05', campaign_id: 'fb', category_id: 'mkt' }],
  categories: [{ id: 'mkt', name: 'marketing' }],
  firstVisitDates: new Map(['p1', 'p2', 'p3', 'p4', 'p5'].map(id => [id, '2026-09-10'])),
}
const byId = (result: ReturnType<typeof buildChannelRoi>, id: string) =>
  result.channels.find(channel => channel.campaign.id === id)!

describe('buildChannelRoi', () => {
  it('does not charge a campaign the money of another one', () => {
    const result = buildChannelRoi(base)

    expect(byId(result, 'fb')).toMatchObject({ patients: 3, revenueCents: 150000, investmentCents: 100000 })
    expect(byId(result, 'fb').roi.value).toBeCloseTo(50)
    expect(byId(result, 'vol')).toMatchObject({ patients: 1, revenueCents: 50000, investmentCents: 0 })
    expect(byId(result, 'vol').roi.value).toBeNull()
    expect(result.summary).toMatchObject({ totalPatients: 4, totalMarketingExpensesCents: 100000 })
    expect(result.summary.bestChannel).toMatchObject({ name: 'Facebook' })
  })

  it('leaves the marketing money without a campaign apart, so a free one stays free', () => {
    const result = buildChannelRoi({
      ...base,
      expenses: [
        ...base.expenses,
        { amount_cents: 40000, expense_date: '2026-09-07', category_id: 'mkt' },
        // Its campaign does not exist any more
        { amount_cents: 5000, expense_date: '2026-09-08', campaign_id: 'gone', category_id: 'mkt' },
      ],
    })

    expect(byId(result, 'fb').investmentCents).toBe(100000)
    expect(byId(result, 'vol')).toMatchObject({ investmentCents: 0, roi: { value: null } })
    expect(result.withoutCampaignCents).toBe(45000)
    // Nothing is lost on the way: the parts add up to what was spent on marketing
    expect(result.summary.totalMarketingExpensesCents).toBe(145000)
  })

  it('gives each campaign its part of a shared expense, and leaves the rest without a campaign', () => {
    const shared = (amount_cents: number, parts: Record<string, number>) => ({
      amount_cents, expense_date: '2026-09-07', category_id: 'mkt', campaign_id: null,
      campaign_shares: Object.entries(parts).map(([campaign_id, cents]) => ({ campaign_id, amount_cents: cents })),
    })
    const result = buildChannelRoi({
      ...base,
      expenses: [...base.expenses, shared(140000, { fb: 90000, vol: 30000 }), shared(20000, { gone: 15000, vol: 5000 })],
    })

    expect(byId(result, 'fb').investmentCents).toBe(190000)
    expect(byId(result, 'vol').investmentCents).toBe(35000)
    expect(result.withoutCampaignCents).toBe(20000 + 15000)
    expect(result.summary.totalMarketingExpensesCents).toBe(260000)
  })

  it('counts who was new in the period and what they paid in it, not who came back', () => {
    const result = buildChannelRoi({
      ...base,
      firstVisitDates: new Map(base.firstVisitDates).set('p1', '2026-05-02'),
    })

    expect(byId(result, 'fb')).toMatchObject({ patients: 2, revenueCents: 100000, investmentCents: 100000 })
  })

  it('stops charging a campaign for an expense that is no longer marketing', () => {
    const result = buildChannelRoi({
      ...base,
      expenses: [...base.expenses, { amount_cents: 30000, expense_date: '2026-09-07', campaign_id: 'fb', category_id: 'luz', category: 'Servicios' }],
      categories: [...base.categories, { id: 'luz', name: 'servicios', display_name: 'Servicios' }],
    })

    expect(byId(result, 'fb').investmentCents).toBe(100000)
  })

  it('leaves refunds and other periods out', () => {
    const result = buildChannelRoi({
      ...base,
      treatments: [
        { ...base.treatments[0], is_refunded: true },
        { ...base.treatments[1], treatment_date: '2026-10-01' },
        base.treatments[2],
      ],
    })

    expect(byId(result, 'fb').revenueCents).toBe(50000)
  })
})

describe('totalCampaigns', () => {
  const facebook = { investmentCents: 600000, revenueCents: 1200000 }
  const flyers = { investmentCents: 0, revenueCents: 800000 }

  it('measures the return only with the campaigns that cost something once all the money has one', () => {
    // With all the income it would say 233%
    expect(totalCampaigns([facebook, flyers])).toEqual({
      investmentCents: 600000,
      revenueCents: 2000000,
      paidInvestmentCents: 600000,
      paidRevenueCents: 1200000,
      roi: 100,
      backPerPesoCents: 200,
      roas: 2,
    })
  })

  it('counts everything while part of the money has no campaign, because it may have brought anyone', () => {
    const totals = totalCampaigns([facebook, flyers], 200000)
    expect(totals).toMatchObject({ investmentCents: 800000, revenueCents: 2000000, paidInvestmentCents: 600000, roi: 150, roas: 2.5 })
    // Leaving out the biggest part of the money made a return of 1,900% look real
    expect(totalCampaigns([{ investmentCents: 80000, revenueCents: 1600000 }], 120000).roi).toBe(700)
  })

  it('measures also the money without a campaign when the campaigns that brought someone were free', () => {
    expect(totalCampaigns([flyers], 200000)).toMatchObject({ investmentCents: 200000, paidInvestmentCents: 0, roi: 300, roas: 4 })
  })

  it('has no return when nothing was spent, or when no campaign spent or brought anything', () => {
    expect(totalCampaigns([flyers])).toMatchObject({ investmentCents: 0, roi: null, roas: null })
    expect(totalCampaigns([])).toMatchObject({ investmentCents: 0, revenueCents: 0, roi: null, roas: null })
    const unused = { investmentCents: 0, revenueCents: 0 }
    expect(totalCampaigns([unused], 300000)).toMatchObject({ investmentCents: 300000, roi: null, roas: null })
    // One that cost money and brought nobody did lose it
    expect(totalCampaigns([{ investmentCents: 100000, revenueCents: 0 }], 300000).roi).toBe(-100)
  })
})
