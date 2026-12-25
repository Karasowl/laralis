import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANA, CENTRO, LUIS, NORTE, app, call, type Row } from '@/tests/helpers/in-memory-app'
import { GET as campaignsRoi } from '../roi/route'
import { DELETE as deleteCampaign } from '../[id]/route'
import { PUT as editExpense } from '@/app/api/expenses/[id]/route'
import { GET, PUT } from './route'

const ad = (id: string, expense_date: string, amount_cents: number, extra: Row = {}) => ({
  id, clinic_id: CENTRO, category: 'Marketing', description: id, expense_date, amount_cents, ...extra,
})
const part = (campaign_id: string, amount_cents: number) => ({ campaign_id, amount_cents })
const DECEMBER = 'startDate=2026-12-01&endDate=2026-12-31&includeArchived=true'

const list = async (query = DECEMBER) => (await call(GET, `/api/marketing/campaigns/spend?${query}`)).body.data
const link = (expense_id: string, amount_cents: number, shares: Row[], extra: Row = {}) =>
  call(PUT, '/api/marketing/campaigns/spend', { method: 'PUT', body: { clinic_id: CENTRO, expense_id, amount_cents, shares, ...extra } })
const stored = (id: string) => {
  const { campaign_id = null, campaign_shares = null } = app.row('expenses', id)!
  return { campaign_id, campaign_shares }
}
const roi = async () => {
  const { data, summary } = (await call(campaignsRoi, `/api/marketing/campaigns/roi?${DECEMBER}`)).body
  return {
    ...Object.fromEntries(data.map((row: Row) => [row.name, row.investmentCents])),
    loose: summary.withoutCampaignCents,
    total: summary.totalInvestmentCents,
  }
}
const UNTOUCHED = { campaign_id: null, campaign_shares: null }

describe('/api/marketing/campaigns/spend', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T18:00:00Z') })
    app.reset({
      categories: [{ id: 'meta', clinic_id: null, display_name: 'Meta Ads', entity_type: 'marketing_platform' }],
      marketing_campaigns: [
        { id: 'autumn', clinic_id: CENTRO, name: 'Autumn', is_active: false },
        { id: 'braces', clinic_id: CENTRO, name: 'Braces', is_active: true, is_archived: true },
        { id: 'smile', clinic_id: CENTRO, name: 'Smile', is_active: true, platform_id: 'meta' },
        { id: 'north', clinic_id: NORTE, name: 'North', is_active: true },
      ],
      expenses: [
        ad('linked', '2026-12-20', 60000, { campaign_id: 'smile' }),
        ad('old', '2026-12-02', 140000, { vendor: 'Ads' }),
        ad('new', '2026-12-10', 40000, { campaign_id: 'deleted long ago' }),
        ad('later', '2026-12-30', 90000),
        ad('november', '2026-11-30', 90000),
        ad('power', '2026-12-05', 70000, { category: 'Servicios' }),
        ad('of the other clinic', '2026-12-05', 70000, { clinic_id: NORTE }),
      ],
    })
    await app.signIn(ANA, CENTRO)
  })
  afterEach(() => vi.useRealTimers())

  it('lists the advertising of the period with what is left to link first, and the running campaign first', async () => {
    const { expenses, campaigns } = await list()

    expect(expenses.map(({ id }: Row) => id)).toEqual(['new', 'old', 'linked'])
    expect(expenses[1]).toEqual({
      id: 'old', expense_date: '2026-12-02', description: 'old', vendor: 'Ads', amount_cents: 140000, shares: [], unlinked_cents: 140000,
    })
    expect(expenses[0]).toMatchObject({ shares: [], unlinked_cents: 40000 })
    expect(campaigns).toEqual([
      { id: 'smile', name: 'Smile', platform_name: 'Meta Ads', status: 'active' },
      expect.objectContaining({ id: 'autumn', status: 'inactive' }),
      expect.objectContaining({ id: 'braces', status: 'archived' }),
    ])
  })

  it('links an old expense whole, and the return of the campaigns counts it there', async () => {
    expect(await roi()).toEqual({ Smile: 60000, Autumn: 0, Braces: 0, loose: 180000, total: 240000 })

    expect(await link('old', 140000, [part('smile', 140000)])).toMatchObject({ status: 200, body: { data: { unlinked_cents: 0 } } })

    expect(stored('old')).toEqual({ campaign_id: 'smile', campaign_shares: null })
    expect(await roi()).toEqual({ Smile: 200000, Autumn: 0, Braces: 0, loose: 40000, total: 240000 })
  })

  it('shares one expense among several, leaves a part without a campaign, and undoes it', async () => {
    const shares = [part('smile', 90000), part('autumn', 30000)]
    await link('old', 140000, shares)

    expect(stored('old')).toEqual({ campaign_id: null, campaign_shares: shares })
    expect(await roi()).toEqual({ Smile: 150000, Autumn: 30000, Braces: 0, loose: 60000, total: 240000 })
    expect((await list()).expenses.find(({ id }: Row) => id === 'old')).toMatchObject({ shares, unlinked_cents: 20000 })

    await link('old', 140000, [part('autumn', 140000)])
    expect(stored('old')).toEqual({ campaign_id: 'autumn', campaign_shares: null })

    await link('old', 140000, [])
    expect(stored('old')).toEqual(UNTOUCHED)
    expect(await roi()).toMatchObject({ Smile: 60000, Autumn: 0, loose: 180000 })
  })

  it('never links more than what was spent, whatever arrives', async () => {
    const refused = [
      [part('smile', 140001)],
      [part('smile', 90000), part('autumn', 50001)],
      [part('smile', 90000), part('smile', 100)],
      [part('smile', 0)],
      [part('smile', -100), part('autumn', 140100)],
      [part('smile', 100.5)],
      [part('north', 100)],
      [part('invented', 100)],
    ]
    for (const shares of refused) {
      const { status, body } = await link('old', 140000, shares)
      expect([status, body.error]).toEqual([400, expect.stringContaining('dashboardComponents.campaignSpend.errors.')])
    }
    // Neither saying that it cost more
    expect((await link('old', 200000, [part('smile', 200000)])).status).toBe(409)
    expect(stored('old')).toEqual(UNTOUCHED)
  })

  it('saves nothing when the expense changed or is not there anymore', async () => {
    const changed = await link('old', 150000, [part('smile', 100000)])
    expect([changed.status, changed.body]).toEqual([409, { code: 'AMOUNT_CHANGED', error: 'dashboardComponents.campaignSpend.errors.amountChanged' }])
    for (const id of ['deleted', 'power', 'of the other clinic']) {
      expect((await link(id, 70000, [part('smile', 70000)])).body).toEqual({
        code: 'EXPENSE_NOT_FOUND', error: 'dashboardComponents.campaignSpend.errors.gone',
      })
    }
    expect(app.rows('expenses').filter((row) => row.updated_at)).toEqual([])
  })

  it('keeps its parts through the Expenses screen, which cannot leave the expense under them', async () => {
    const edit = (body: Row) => call(editExpense, '/api/expenses/old', { method: 'PUT', id: 'old', body })
    const shares = [part('smile', 90000), part('autumn', 30000)]
    await link('old', 140000, shares)

    expect(await edit({ amount_pesos: 1000 })).toMatchObject({ status: 400, body: { error: 'expenses.validation.sharesOverAmount' } })
    expect(app.row('expenses', 'old')).toMatchObject({ amount_cents: 140000, campaign_shares: shares })
    expect((await edit({ amount_pesos: 1200, vendor: 'Meta' })).status).toBe(200)
    expect(await roi()).toEqual({ Smile: 150000, Autumn: 30000, Braces: 0, loose: 40000, total: 220000 })
  })

  it('gives back the part of a campaign that is deleted, and keeps the others', async () => {
    await link('old', 140000, [part('smile', 90000), part('autumn', 30000)])
    expect((await call(deleteCampaign, '/api/marketing/campaigns/autumn', { method: 'DELETE', id: 'autumn' })).status).toBe(200)

    expect(stored('old')).toEqual({ campaign_id: null, campaign_shares: [part('smile', 90000)] })
    expect(await roi()).toEqual({ Smile: 150000, Braces: 0, loose: 90000, total: 240000 })
  })

  it('is only for who may change the expenses of that clinic', async () => {
    const refused = async () => [
      (await call(GET, `/api/marketing/campaigns/spend?clinicId=${CENTRO}`)).status,
      (await link('old', 140000, [part('smile', 140000)])).status,
    ]
    await app.signIn(LUIS)
    expect(await refused()).toEqual([403, 403])
    app.cookies.clear()
    expect(await refused()).toEqual([401, 401])
    expect(stored('old')).toEqual(UNTOUCHED)

    // Luis works with Ana and may only look
    const worksWithAna = (permissions: Row) => app.reset({
      workspace_users: [{
        id: 'luis-with-ana', workspace_id: 'workspace-ana', user_id: LUIS, role: 'viewer', is_active: true, custom_permissions: permissions,
      }],
      expenses: [ad('old', '2026-12-02', 140000)],
      marketing_campaigns: [{ id: 'smile', clinic_id: CENTRO, name: 'Smile', is_active: true }],
    })
    worksWithAna({ campaigns_u2e_view: true, expenses_u2e_view: true, expenses_u2e_edit: false })
    await app.signIn(LUIS, CENTRO)
    expect(await refused()).toEqual([200, 403])
    worksWithAna({ campaigns_u2e_view: true, campaigns_u2e_edit: true, expenses_u2e_view: false })
    await app.signIn(LUIS, CENTRO)
    expect(await refused()).toEqual([403, 403])
    expect(stored('old')).toEqual(UNTOUCHED)
  })
})
