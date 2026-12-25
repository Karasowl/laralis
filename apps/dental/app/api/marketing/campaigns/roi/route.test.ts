import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANA, CENTRO, NORTE, app, call, type Row } from '@/tests/helpers/in-memory-app'
import { GET as channelRoi } from '@/app/api/analytics/channel-roi/route'
import { GET as campaignsRoi } from './route'

const campaign = (id: string, extra: Row = {}) => ({ id, clinic_id: CENTRO, name: id, is_active: true, ...extra })
const patient = (id: string, campaign_id: string | null) => ({ id, clinic_id: CENTRO, campaign_id })
const paid = (patient_id: string, treatment_date: string, price_cents: number, extra: Row = {}) => ({
  id: `${patient_id}-${treatment_date}`, clinic_id: CENTRO, patient_id, treatment_date, price_cents,
  amount_paid_cents: price_cents, is_paid: true, status: 'completed', ...extra,
})
const ad = (id: string, expense_date: string, amount_cents: number, campaign_id: string | null, extra: Row = {}) => ({
  id, clinic_id: CENTRO, category: 'Marketing', expense_date, amount_cents, campaign_id, ...extra,
})

const DECEMBER = 'startDate=2026-12-01&endDate=2026-12-31&includeArchived=true'
const results = async (query = DECEMBER) => (await call(campaignsRoi, `/api/marketing/campaigns/roi?${query}`)).body

describe('GET /api/marketing/campaigns/roi', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T18:00:00Z') })
    app.reset({
      categories: [{ id: 'meta', clinic_id: null, name: 'meta_ads', display_name: 'Meta Ads', entity_type: 'marketing_platform' }],
      marketing_campaigns: [
        campaign('Facebook', { platform_id: 'meta' }),
        campaign('Volantes'),
        campaign('Mayo', { is_archived: true }),
        campaign('Otra clinica', { clinic_id: NORTE }),
      ],
      patients: [
        patient('beto', 'Facebook'), patient('ana', 'Facebook'), patient('carla', 'Facebook'),
        patient('elena', 'Volantes'), patient('rita', null),
      ],
      treatments: [
        paid('beto', '2026-12-08', 1200000),
        // Came in May and came back in December, so in December she is not new
        paid('ana', '2026-05-10', 500000), paid('ana', '2026-12-02', 150000),
        // Booked and never came
        paid('carla', '2026-12-09', 250000, { status: 'scheduled', amount_paid_cents: 0 }),
        paid('elena', '2026-12-10', 1000000, { amount_paid_cents: 800000, is_paid: false }),
        paid('rita', '2026-12-19', 250000),
      ],
      expenses: [
        ad('fb', '2026-12-03', 600000, 'Facebook'),
        ad('flyers', '2026-12-05', 300000, null),
        ad('next week', '2026-12-30', 900000, 'Facebook'),
        // Kept its campaign when it stopped being marketing
        ad('power', '2026-12-06', 70000, 'Facebook', { category: 'Servicios' }),
      ],
    })
    await app.signIn(ANA, CENTRO)
  })
  afterEach(() => vi.useRealTimers())

  it('gives each campaign its new patients, what they paid and only what was spent on it', async () => {
    const { data } = await results()

    expect(data).toEqual([
      expect.objectContaining({
        name: 'Facebook', platform_name: 'Meta Ads', patientsCount: 1, revenueCents: 1200000, investmentCents: 600000, roi: 100,
      }),
      expect.objectContaining({
        name: 'Volantes', platform_name: '', patientsCount: 1, revenueCents: 800000, investmentCents: 0, roi: null,
      }),
      expect.objectContaining({ name: 'Mayo', status: 'archived', patientsCount: 0, revenueCents: 0 }),
    ])
  })

  it('says apart what was spent without a campaign', async () => {
    const { summary } = await results()

    expect(summary).toMatchObject({
      totalInvestmentCents: 900000, withoutCampaignCents: 300000, totalRevenueCents: 2000000, totalPatientsCount: 2,
    })
    // The flyers had no campaign and may have brought anyone: 20,000 came back for the 9,000 spent, not for 6,000
    expect(summary.averageROI).toBeCloseTo(122.2, 1)
    // A platform alone does not answer for it
    expect((await results(`${DECEMBER}&platformId=meta`)).summary).toMatchObject({
      totalInvestmentCents: 600000, withoutCampaignCents: 0,
    })
  })

  it('says it also in a clinic without campaigns', async () => {
    app.reset({ expenses: [ad('flyers', '2026-12-05', 300000, null)] })
    await app.signIn(ANA, CENTRO)

    expect(await results()).toMatchObject({ data: [], summary: { totalInvestmentCents: 300000, withoutCampaignCents: 300000 } })
  })

  it('counts who came in May in May', async () => {
    const { data } = await results('startDate=2026-05-01&endDate=2026-05-31')

    expect(data.map(({ name }: Row) => name)).toEqual(['Facebook', 'Volantes'])
    expect(data[0]).toMatchObject({ patientsCount: 1, revenueCents: 500000, investmentCents: 0 })
  })

  it('agrees with the other route that measures the campaigns', async () => {
    const { channels } = (await call(channelRoi, `/api/analytics/channel-roi?${DECEMBER}`)).body
    const { data } = await results()

    for (const { campaign: { name }, patients, revenueCents, investmentCents, roi } of channels) {
      expect(data.find((row: Row) => row.name === name)).toMatchObject({
        patientsCount: patients, revenueCents, investmentCents, roi: roi.value,
      })
    }
    expect(channels).toHaveLength(2)
  })
})
