import { cloneElement, type ReactElement } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CACTrendChart } from './CACTrendChart'

// There is no screen to measure here, so the chart gets its size by hand
vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))

const TARGET_CENTS = 100_000

const show = (cacCents: number, isOpen = false) => render(
  <CACTrendChart
    view={{ accumulated: true, points: [], spendCents: cacCents, newPatients: 1, cacCents }}
    targetCents={TARGET_CENTS}
    isOpen={isOpen}
  />
)

describe('CACTrendChart', () => {
  it.each([
    ['below the target', 95_000, 'within_target', 'cac_below_by', 'cac_within_note'],
    ['on the target', 100_000, 'within_target', 'cac_below_by', 'cac_within_note'],
    ['a little over it', 109_000, 'near_target', 'cac_above_by', 'cac_near_note'],
    ['10% over it', 110_000, 'above_target', 'cac_above_by', 'cac_above_note'],
  ])('says the right thing with a cost %s', (_, cacCents, badge, difference, note) => {
    show(cacCents)
    for (const text of [badge, difference, note]) expect(screen.getByText(text)).toBeTruthy()
  })

  it('reminds that the cost can still go down while the period goes on', () => {
    show(150_000, true)
    expect(screen.getByText('cac_above_open_note')).toBeTruthy()
  })
})
