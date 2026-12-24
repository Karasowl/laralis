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

  it('measures the return only with the campaigns that cost something', () => {
    // With all the income it would say 233%
    expect(totalCampaigns([facebook, flyers])).toEqual({
      investmentCents: 600000,
      revenueCents: 2000000,
      paidInvestmentCents: 600000,
      paidRevenueCents: 1200000,
      roi: 100,
      roas: 2,
    })
  })

  it('adds the money without a campaign to what was spent, but nobody knows what it brought', () => {
    expect(totalCampaigns([facebook, flyers], 300000)).toMatchObject({
      investmentCents: 900000, paidInvestmentCents: 600000, roi: 100, roas: 2,
    })
  })

  it('has no return when no campaign cost anything', () => {
    expect(totalCampaigns([flyers], 300000)).toMatchObject({ investmentCents: 300000, roi: null, roas: null })
    expect(totalCampaigns([])).toMatchObject({ investmentCents: 0, revenueCents: 0, roi: null, roas: null })
  })
})
