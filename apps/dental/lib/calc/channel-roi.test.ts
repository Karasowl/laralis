import { describe, expect, it } from 'vitest'
import { buildChannelRoi, type ChannelRoiInput } from './channel-roi'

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

  it('shares only the marketing money without a campaign', () => {
    const result = buildChannelRoi({
      ...base,
      expenses: [...base.expenses, { amount_cents: 40000, expense_date: '2026-09-07', category_id: 'mkt' }],
    })

    // Facebook has its own expenses, so all the money without a campaign is of the flyers
    expect(byId(result, 'fb').investmentCents).toBe(100000)
    expect(byId(result, 'vol').investmentCents).toBe(40000)
    const invested = result.channels.reduce((sum, channel) => sum + channel.investmentCents, 0)
    expect(invested).toBe(result.summary.totalMarketingExpensesCents)
  })

  it('shares it by the patients that each campaign brought', () => {
    const result = buildChannelRoi({
      ...base,
      expenses: [{ amount_cents: 40000, expense_date: '2026-09-07', category_id: 'mkt' }],
    })

    expect(byId(result, 'fb').investmentCents).toBe(30000)
    expect(byId(result, 'vol').investmentCents).toBe(10000)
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
