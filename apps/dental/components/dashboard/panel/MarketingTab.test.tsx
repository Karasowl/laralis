import { cloneElement, type ReactElement } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { ANA, CENTRO, NORTE, app, call, type Row } from '@/tests/helpers/in-memory-app'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET as acquisitionTrends } from '@/app/api/analytics/acquisition-trends/route'
import { GET as cacTrend } from '@/app/api/analytics/cac-trend/route'
import { GET as marketingMetrics } from '@/app/api/analytics/marketing-metrics/route'
import { GET as campaignsRoi } from '@/app/api/marketing/campaigns/roi/route'
import { MarketingTab } from './MarketingTab'

vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))

const ROUTES = {
  '/api/analytics/acquisition-trends': acquisitionTrends,
  '/api/analytics/cac-trend': cacTrend,
  '/api/analytics/marketing-metrics': marketingMetrics,
  '/api/marketing/campaigns/roi': campaignsRoi,
}

// The screen remembers what each address answered, so every test looks at its own month
const december = { from: '2026-12-01', to: '2026-12-31' }
const november = { from: '2026-11-01', to: '2026-11-30' }
const september = { from: '2026-09-01', to: '2026-09-30' }
const august = { from: '2026-08-01', to: '2026-08-31' }
const june = { from: '2026-06-01', to: '2026-06-30' }

const campaigns = [
  { id: 'general', clinic_id: CENTRO, name: 'General', platform_id: 'meta', is_active: true },
  { id: 'sonrisas', clinic_id: CENTRO, name: 'Sonrisas', platform_id: 'meta', is_active: true },
]
const ad = (id: string, expense_date: string, amount_cents: number, campaign_id: string | null = null): Row =>
  ({ id, clinic_id: CENTRO, category: 'marketing', expense_date, amount_cents, campaign_id })

/** People who came for the first time in a month, one each day, and paid the same. */
const arrivals = (month: string, count: number, paidCents: number, campaign_id: string | null = null) => {
  const people = Array.from({ length: count }, (_, index) => ({
    id: `${campaign_id}-${month}-${index + 1}`,
    clinic_id: CENTRO,
    campaign_id,
  }))
  return {
    patients: people as Row[],
    treatments: people.map(({ id }, index): Row => ({
      id: `visit-${id}`,
      clinic_id: CENTRO,
      patient_id: id,
      treatment_date: `${month}-${String(index + 1).padStart(2, '0')}`,
      price_cents: paidCents,
      amount_paid_cents: paidCents,
      is_paid: true,
      status: 'completed',
    })),
  }
}

/** What the clinic of the tests has: its advertising and the people who came each month. */
async function clinicWith(expenses: Row[], groups: ReturnType<typeof arrivals>[], campaignRows: Row[] = campaigns) {
  app.reset({
    marketing_campaigns: campaignRows,
    expenses,
    patients: groups.flatMap((group) => group.patients),
    treatments: groups.flatMap((group) => group.treatments),
  })
  await app.signIn(ANA, CENTRO)
}

const history = {
  // $4,000 and 20 people in October, $200 each
  expenses: [ad('october', '2026-10-02', 400_000, 'general')],
  people: arrivals('2026-10', 20, 50_000, 'general'),
}

const verdict = async () => (await screen.findByTestId('ad-verdict')).textContent
const cost = async () => (await screen.findByTestId('cac-trend-chart-card')).textContent

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T18:00:00Z') })
  vi.stubGlobal('fetch', vi.fn(async (address: string) => {
    const route = ROUTES[address.split('?')[0] as keyof typeof ROUTES]
    const { status, body } = await call(route, address)
    return new Response(JSON.stringify(body), { status })
  }))
})
afterEach(() => { vi.useRealTimers() })

describe('MarketingTab', () => {
  it('counts the money without a campaign in a month that goes by', async () => {
    await clinicWith(
      [...history.expenses, ad('linked', '2026-12-02', 70_000, 'general'), ad('loose', '2026-12-05', 130_000)],
      [history.people, arrivals('2026-12', 16, 112_500, 'general'), arrivals('2026-12', 4, 50_000)]
    )
    render(<MarketingTab clinicId={CENTRO} range={december} />)

    const answer = await verdict()
    // $18,000 from 16 people over the whole $2,000, not over the $700 of the campaign
    expect(answer).toContain('worth_it.title')
    expect(answer).toMatch(/\$2,000\.00.*16.*\$9\.00/)
    expect(answer).toContain('uncounted')
    expect(answer).toContain('open')
    // $2,000 between the 20 who came, against $6,000 between 40 since the beginning
    expect(await cost()).toMatch(/cac_result_cheaper.*\$2,000\.00.*\$100\.00.*\$150\.00/)
  })

  it('does not call good a finished month when nobody came', async () => {
    await clinicWith([...history.expenses, ad('november', '2026-11-03', 90_000, 'general')], [history.people])
    render(<MarketingTab clinicId={CENTRO} range={november} />)

    const answer = await verdict()
    expect(answer).toContain('nobody_new.title')
    expect(answer).toMatch(/\$900\.00.*0.*\$0\.00/)
    expect(answer).not.toContain('open')
    const evolution = await cost()
    expect(evolution).toContain('cac_no_patients')
    expect(evolution).not.toContain('cac_result')
  })

  it('has no numbers to show to a clinic that never advertised', async () => {
    await clinicWith([], [arrivals('2026-06', 3, 50_000)], [])
    render(<MarketingTab clinicId={CENTRO} range={june} />)

    const answer = await verdict()
    expect(answer).toContain('no_campaigns.title')
    expect(answer).not.toContain('$')
    expect(await cost()).toContain('cac_no_spend')
  })

  it('compares with nothing in the first month of a clinic', async () => {
    vi.setSystemTime(new Date('2026-09-20T18:00:00Z'))
    await clinicWith([ad('first', '2026-09-03', 60_000, 'general')], [arrivals('2026-09', 6, 40_000, 'general')])
    render(<MarketingTab clinicId={CENTRO} range={september} />)

    expect(await verdict()).toMatch(/worth_it\.title.*\$600\.00.*6.*\$4\.00/)
    const evolution = await cost()
    expect(evolution).toContain('cac_result_alone')
    expect(evolution).toContain('cac_no_history')
    expect(evolution).toMatch(/\$100\.00.*notAvailable/)
  })

  it('warns about a finished month that was more expensive than the average', async () => {
    await clinicWith(
      [ad('july', '2026-07-02', 100_000, 'general'), ad('august', '2026-08-02', 500_000, 'general')],
      [arrivals('2026-07', 10, 50_000, 'general'), arrivals('2026-08', 5, 60_000, 'general')]
    )
    render(<MarketingTab clinicId={CENTRO} range={august} />)

    // $3,000 came back from $5,000
    expect(await verdict()).toMatch(/less_back\.title.*\$5,000\.00.*5.*\$0\.60/)
    const evolution = await cost()
    // $1,000 each against $6,000 between 15
    expect(evolution).toMatch(/cac_result_pricier.*\$1,000\.00.*\$400\.00/)
    expect(evolution).not.toContain('cac_above_open_note')
  })

  it('leaves the error of the campaigns to their table', async () => {
    await clinicWith([], [])
    const answerAll = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (address, init) => (
      String(address).includes('campaigns/roi') ? new Response('{}', { status: 400 }) : answerAll(address, init)
    ))
    render(<MarketingTab clinicId={NORTE} range={december} />)

    await waitFor(() => expect(screen.getAllByText('loadError')).toHaveLength(1))
    expect(screen.queryByTestId('ad-verdict')).toBeNull()
  })
})
