import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CampaignROI } from '@/hooks/use-campaign-roi'
import { MarketingROITable } from './MarketingROITable'

vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: null }) }))

const campaign = (id: string, investmentCents: number, revenueCents: number) => ({
  id, name: id, platform_name: 'Meta Ads', investmentCents, revenueCents, patientsCount: 3, status: 'active',
  roi: investmentCents > 0 ? ((revenueCents - investmentCents) / investmentCents) * 100 : null,
}) as unknown as CampaignROI

const facebook = campaign('Facebook', 600_000, 1_200_000)
/** The number under a label at the top of the card. */
const total = (label: string) => screen.getByText(label).closest('div')!.querySelector('dd')!.textContent

describe('MarketingROITable', () => {
  it('gives its own row to the advertising that was not linked to a campaign', () => {
    render(<MarketingROITable campaigns={[facebook]} withoutCampaignCents={300_000} />)

    const row = within(screen.getByRole('table')).getByText('withoutCampaign').closest('tr')!
    expect(row.textContent).toContain('$3,000.00')
    expect(row.textContent).toContain('withoutCampaignHint')
    // On a phone there is no table, and the row is one more card of the list
    expect(within(screen.getByRole('list')).getByText('withoutCampaign').closest('li')!.textContent).toContain('$3,000.00')
    expect(total('totalInvestment')).toBe('$9,000.00')
    // Only the panel that says its clinic and its days can link it
    expect(screen.queryAllByRole('button')).toEqual([])
  })

  it('counts all the money in the total return while part of it has no campaign, and says so', () => {
    const { rerender } = render(<MarketingROITable campaigns={[facebook, campaign('Volantes', 0, 800_000)]} withoutCampaignCents={200_000} />)
    expect(total('totalROI')).toBe('150.0%')
    expect(screen.getByText('allTheMoney')).toBeTruthy()

    // Nothing is linked and no patient has a campaign: nobody knows it yet, and it did not lose everything
    rerender(<MarketingROITable campaigns={[]} withoutCampaignCents={200_000} />)
    expect(total('totalROI')).toBe('notKnownYet')
    expect(screen.getByText('unknownReturn')).toBeTruthy()
  })

  it('takes the total return only from the campaigns that cost something, and says with which money', () => {
    const { rerender } = render(<MarketingROITable campaigns={[facebook, campaign('Volantes', 0, 800_000)]} />)
    expect(total('totalRevenue')).toBe('$20,000.00')
    expect(total('totalROI')).toBe('100.0%')
    expect(screen.getByText('paidCampaignsOnly')).toBeTruthy()

    // When every campaign cost something, the two amounts beside it already say it
    rerender(<MarketingROITable campaigns={[facebook]} />)
    expect(total('totalROI')).toBe('100.0%')
    expect(screen.queryByText('paidCampaignsOnly')).toBeNull()
  })

  it('has no such row when all the advertising has its campaign', () => {
    render(<MarketingROITable campaigns={[facebook]} />)

    expect(screen.queryByText('withoutCampaign')).toBeNull()
    expect(total('totalInvestment')).toBe('$6,000.00')
  })

  it('shows that money also when the clinic has no campaigns, and says there are none only without it', () => {
    const { rerender } = render(<MarketingROITable campaigns={[]} withoutCampaignCents={300_000} isNew />)
    expect(screen.getAllByText('withoutCampaign')).toHaveLength(2)
    expect(screen.queryByText('no_campaigns_message')).toBeNull()

    rerender(<MarketingROITable campaigns={[]} isNew />)
    expect(screen.getByText('no_campaigns_message')).toBeTruthy()
  })
})
