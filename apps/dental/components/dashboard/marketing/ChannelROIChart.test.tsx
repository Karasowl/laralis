import { cloneElement, type ReactElement } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CampaignROI } from '@/hooks/use-campaign-roi'
import { ChannelROIChart } from './ChannelROIChart'

vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: null }) }))
// There is no screen to measure here, so the chart gets its size by hand
vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))

const campaign = (id: string, investmentCents: number, roi: number | null) => ({
  id, name: `Campaign ${id}`, platform_name: 'Meta Ads', investmentCents, revenueCents: 550_000, patientsCount: 3, roi,
}) as unknown as CampaignROI

describe('ChannelROIChart', () => {
  it('only says that nothing was spent when no campaign has a return to draw', () => {
    render(<ChannelROIChart campaigns={[campaign('a', 0, null), campaign('b', 0, null)]} isNew={false} />)
    expect(screen.getByText('roas_no_spend')).toBeTruthy()
    expect(screen.queryByTestId('channel-roi-chart')).toBeNull()
    expect(screen.getByText('Campaign a')).toBeTruthy()
  })

  it('draws the chart as soon as one campaign has a return', () => {
    render(<ChannelROIChart campaigns={[campaign('a', 100_000, 450), campaign('b', 0, null)]} isNew={false} />)
    expect(screen.getByTestId('channel-roi-chart')).toBeTruthy()
    expect(screen.queryByText('roas_no_spend')).toBeNull()
  })
})
