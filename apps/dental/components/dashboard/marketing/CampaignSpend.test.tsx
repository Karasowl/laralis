/** The whole way: the window, the routes, the permissions and the rows as Convex keeps them. */
import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { NextRequest } from 'next/server'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ANA, CENTRO, app, call, type Row } from '@/tests/helpers/in-memory-app'

vi.mock('next-intl', () => {
  // The numbers are part of what the person reads here
  const t = Object.assign((key: string, values: Row = {}) => [key, ...Object.values(values)].join(' '), { has: () => true })
  return { useTranslations: () => t, useLocale: () => 'es' }
})
const permissions = vi.hoisted(() => ({ denied: [] as string[] }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: null }) }))
vi.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({ can: (permission: string) => !permissions.denied.includes(permission), loading: false, error: null }),
}))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

import { GET as campaignsRoi } from '@/app/api/marketing/campaigns/roi/route'
import { GET as readSpend, PUT as saveSpend } from '@/app/api/marketing/campaigns/spend/route'
import type { CampaignROIResponse } from '@/hooks/use-campaign-roi'
import { MarketingROITable } from '../MarketingROITable'
import { usePanelQuery } from '../panel/use-panel-query'

const PERIOD = { from: '2026-12-01', to: '2026-12-24' }
const ad = (id: string, expense_date: string, amount_cents: number, extra: Row = {}) => ({
  id, clinic_id: CENTRO, category: 'Marketing', description: id, expense_date, amount_cents, ...extra,
})
const part = (campaign_id: string, amount_cents: number) => ({ campaign_id, amount_cents })
const stored = (id: string) => {
  const { campaign_id = null, campaign_shares = null } = app.row('expenses', id)!
  return { campaign_id, campaign_shares }
}

/** Reads the return of the campaigns as the tab of the panel does. */
function Panel() {
  const campaigns = usePanelQuery<CampaignROIResponse>(
    `/api/marketing/campaigns/roi?clinicId=${CENTRO}&startDate=${PERIOD.from}&endDate=${PERIOD.to}&includeArchived=true`
  )
  return campaigns.data && (
    <MarketingROITable
      campaigns={campaigns.data.data}
      withoutCampaignCents={campaigns.data.summary.withoutCampaignCents}
      clinicId={CENTRO}
      period={PERIOD}
      onSpendChanged={() => { void campaigns.refresh() }}
    />
  )
}

const open = async (button = /^linkToCampaign/) => {
  render(<Panel />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>{children}</SWRConfig>
    ),
  })
  fireEvent.click((await screen.findAllByRole('button', { name: button }))[0])
  const dialog = await screen.findByRole('dialog')
  await waitFor(() => expect(dialog.querySelector('li')).toBeTruthy())
  return dialog
}
const reopen = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'close' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  fireEvent.click(screen.getByRole('button', { name: 'reviewSpend' }))
  await screen.findByRole('dialog')
}
/** One expense of the window */
const expense = (name: string) => within(screen.getByRole('dialog')).getByText(name).closest('li')!
const press = async (name: string | RegExp, inside = screen.getByRole('dialog')) => {
  fireEvent.click(within(inside).getByRole('button', { name }))
  await waitFor(() => expect(document.querySelector('[aria-busy=true]')).toBeNull())
}
const amounts = () => within(screen.getByRole('dialog')).getAllByLabelText('amount') as HTMLInputElement[]
const type = (index: number, value: string) => fireEvent.change(amounts()[index], { target: { value } })
/** Radix keeps a native list next to its own */
const chooseCampaign = (index: number, value: string) =>
  fireEvent.change(screen.getByRole('dialog').querySelectorAll('select')[index], { target: { value } })
/** What the big table of the panel says, behind the window */
const inTable = (name: string) =>
  within(document.querySelector('table')!).queryByText(name)?.closest('tr')?.querySelectorAll('td')[1].textContent ?? null
const totalReturn = () => Array.from(document.querySelectorAll('dt')).find((label) => label.textContent === 'totalROI')!
  .parentElement!.querySelector('dd')!.textContent

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T18:00:00Z') })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Element.prototype.scrollIntoView = vi.fn()
  permissions.denied = []
  toast.success.mockClear()
  toast.error.mockClear()
  vi.stubGlobal('fetch', async (address: string, init: RequestInit = {}) => {
    const url = new URL(address, 'http://localhost')
    const isRoi = url.pathname.endsWith('/roi')
    const route = isRoi ? campaignsRoi : init.method === 'PUT' ? saveSpend : readSpend
    const { method = 'GET', body } = init
    return route(new NextRequest(url, { method, body: body as string | undefined }))
  })
  app.reset({
    categories: [{ id: 'radio', clinic_id: CENTRO, display_name: 'Radio', entity_type: 'marketing_platform' }],
    marketing_campaigns: [
      { id: 'autumn', clinic_id: CENTRO, name: 'Autumn', platform_id: 'radio', is_active: false },
      { id: 'smile', clinic_id: CENTRO, name: 'Smile', is_active: true },
    ],
    patients: [{ id: 'beto', clinic_id: CENTRO, campaign_id: 'smile' }],
    treatments: [{
      id: 't1', clinic_id: CENTRO, patient_id: 'beto', treatment_date: '2026-12-08', status: 'completed',
      price_cents: 400000, amount_paid_cents: 400000, is_paid: true,
    }],
    expenses: [
      ad('Ads of the first week', '2026-12-03', 140000, { vendor: 'Ads' }),
      ad('Flyers', '2026-12-12', 60000, { campaign_id: 'autumn' }),
    ],
  })
  await app.signIn(ANA, CENTRO)
})

describe('linking the advertising to its campaigns', () => {
  it('links an old expense whole with one touch, and the table behind changes', async () => {
    await open()
    expect(inTable('withoutCampaign')).toBe('$1,400.00')
    // 4,000 came back for the 2,000 that were spent, and not only for the 600 that had a campaign
    expect(totalReturn()).toBe('100.0%')
    screen.getByText('toLink 1 $1,400.00')
    const offered = within(expense('Ads of the first week')).getAllByRole('button').map((button) => button.textContent)
    expect(offered).toEqual(['Smile', 'Autumn (Radio, status.paused)', 'split'])

    await press('Smile')

    expect(stored('Ads of the first week')).toEqual({ campaign_id: 'smile', campaign_shares: null })
    await screen.findByText('allLinked')
    expect(expense('Ads of the first week').textContent).toContain('Smile$1,400.00')
    expect(document.activeElement).toBe(expense('Ads of the first week'))
    await waitFor(() => expect(inTable('Smile')).toBe('$1,400.00'))
    expect(inTable('withoutCampaign')).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('saved')
    // The window stays open although the button that opened it is gone
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('shares one expense, says live how much is left, and shows it the same when it opens again', async () => {
    await open()
    await press('split', expense('Ads of the first week'))
    screen.getByText('left $1,400.00')
    expect(document.activeElement).toBe(amounts()[0])
    type(0, '900')
    screen.getByText('left $500.00')
    await press('addPart')
    // Each campaign can be there only once
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'addPart' })).toBeNull()
    type(1, '300')
    screen.getByText('left $200.00')
    await press('save')

    const shares = [part('smile', 90000), part('autumn', 30000)]
    expect(stored('Ads of the first week')).toEqual({ campaign_id: null, campaign_shares: shares })
    await screen.findByText('toLink 1 $200.00')
    await waitFor(() => expect(['Smile', 'Autumn', 'withoutCampaign'].map(inTable)).toEqual(['$900.00', '$900.00', '$200.00']))

    await reopen()
    const saved = (await screen.findByText('Ads of the first week')).closest('li')!
    expect(saved.textContent).toContain('Smile$900.00Autumn (Radio, status.paused)$300.00withoutCampaign$200.00')
    await press('change', saved)
    expect(amounts().map((input) => input.value)).toEqual(['900.00', '300.00'])
    screen.getByText('left $200.00')
  })

  it('does not let link more than what was spent, neither on the screen nor sent straight to the server', async () => {
    await open()
    await press('split', expense('Ads of the first week'))
    type(0, '1400.01')
    screen.getByText('over $0.01 $1,400.00')
    const save = within(screen.getByRole('dialog')).getByRole('button', { name: 'save' })
    expect(save).toHaveProperty('disabled', true)
    fireEvent.submit(save.closest('form')!)
    type(0, '1400')
    screen.getByText('nothingLeft')

    // An amount that is missing or cannot be read is not saved as zero
    for (const wrong of ['', '0', '12.345', 'abc']) {
      type(0, wrong)
      await press('save')
      screen.getByText('amountError')
    }
    expect(stored('Ads of the first week')).toEqual({ campaign_id: null, campaign_shares: null })

    const sent = await call(saveSpend, '/api/marketing/campaigns/spend', {
      method: 'PUT',
      body: { clinic_id: CENTRO, expense_id: 'Ads of the first week', amount_cents: 140000, shares: [part('smile', 90000), part('autumn', 50001)] },
    })
    expect(sent).toEqual({ status: 400, body: { code: 'INVALID_SHARES', error: 'dashboardComponents.campaignSpend.errors.tooMuch' } })
    expect(stored('Ads of the first week')).toEqual({ campaign_id: null, campaign_shares: null })
  })

  it('undoes it: takes the parts away, and moves an expense from one campaign to another', async () => {
    await open(/^reviewSpend/)
    // It was wrong since before
    await press('change', expense('Flyers'))
    expect(within(expense('Flyers')).queryByRole('button', { name: /Autumn/ })).toBeNull()
    await press('Smile', expense('Flyers'))
    expect(stored('Flyers')).toEqual({ campaign_id: 'smile', campaign_shares: null })
    await waitFor(() => expect(['Smile', 'Autumn'].map(inTable)).toEqual(['$600.00', '$0.00']))

    await press('split', expense('Ads of the first week'))
    type(0, '900')
    chooseCampaign(0, 'autumn')
    await press('save')
    expect(stored('Ads of the first week')).toEqual({ campaign_id: null, campaign_shares: [part('autumn', 90000)] })

    await press('change', expense('Ads of the first week'))
    await press(/^whole/)
    await press('leaveWithout')
    expect(stored('Ads of the first week')).toEqual({ campaign_id: null, campaign_shares: null })
    await waitFor(() => expect(['Autumn', 'withoutCampaign'].map(inTable)).toEqual(['$0.00', '$1,400.00']))
    // Taking out each part by hand does the same
    await press('split', expense('Ads of the first week'))
    type(0, '1400')
    await press('save')
    expect(stored('Ads of the first week').campaign_id).toBe('smile')
    await press('change', expense('Ads of the first week'))
    await press('split')
    await press('removePart Smile')
    await press('save')
    expect(stored('Ads of the first week')).toEqual({ campaign_id: null, campaign_shares: null })
  })

  it('says it when somebody corrected the amount meanwhile, saves nothing and shows the new one', async () => {
    await open()
    app.reset({
      marketing_campaigns: app.rows('marketing_campaigns'),
      expenses: [ad('Ads of the first week', '2026-12-03', 100000)],
    })
    await app.signIn(ANA, CENTRO)
    await press('Smile')

    expect(toast.error).toHaveBeenCalledWith('dashboardComponents.campaignSpend.errors.amountChanged')
    expect(stored('Ads of the first week')).toEqual({ campaign_id: null, campaign_shares: null })
    await screen.findByText('toLink 1 $1,000.00')
  })

  it('takes who has no campaigns to create one', async () => {
    app.reset({ expenses: [ad('Flyers', '2026-12-12', 60000)] })
    await app.signIn(ANA, CENTRO)
    const dialog = await open()
    expect((await within(dialog).findByRole('link', { name: 'createCampaign' })).getAttribute('href')).toBe('/marketing')
    expect(within(expense('Flyers')).queryAllByRole('button')).toEqual([])
  })

  it('has no buttons for who may not change an expense', async () => {
    for (const denied of ['expenses.edit', 'expenses.view']) {
      permissions.denied = [denied]
      const { unmount } = render(<Panel />)
      expect(await screen.findAllByText('withoutCampaign')).toHaveLength(2)
      expect(screen.queryAllByRole('button')).toEqual([])
      unmount()
    }
  })
})
