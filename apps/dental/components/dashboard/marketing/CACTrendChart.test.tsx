import { cloneElement, type ReactElement } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CACTrendChart } from './CACTrendChart'
import type { CacView } from './marketing-view'

// There is no screen to measure here, so the chart gets its size by hand
vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))

const AVERAGE_CENTS = 19_000

const show = (cacCents: number, { averageCents = AVERAGE_CENTS, isOpen = false, ...changes }: Partial<CacView> & {
  averageCents?: number
  isOpen?: boolean
} = {}) => render(
  <CACTrendChart
    view={{
      accumulated: true,
      points: [{ label: '1 may', cacCents }, { label: '2 may', cacCents }],
      spendCents: cacCents,
      newPatients: 1,
      cacCents,
      ...changes,
    }}
    averageCents={averageCents}
    isOpen={isOpen}
  />
)
const zones = (container: HTMLElement) => Array.from(container.querySelectorAll('.recharts-reference-area path'))
/** Top and height of a zone, in pixels from the top of the chart. */
const box = (zone: Element) => ['y', 'height'].map((name) => Number(zone.getAttribute(name)))

describe('CACTrendChart', () => {
  it.each([
    ['below the average', 11_500, 'cac_result_cheaper'],
    ['on the average', 19_000, 'cac_result_same'],
    ['over it', 23_000, 'cac_result_pricier'],
  ])('says in words what a cost %s means', (_, cacCents, result) => {
    show(cacCents)
    expect(screen.getByText(result)).toBeTruthy()
    expect(screen.getByText('cac_lower_is_better')).toBeTruthy()
    expect(screen.queryByText('cac_no_history')).toBeNull()
  })

  it.each([
    ['every point is under the average', 11_500],
    ['every point is over it', 90_000],
  ])('draws a cheaper side and a more expensive one when %s', (_, cacCents) => {
    const { container } = show(cacCents)
    expect(zones(container)).toHaveLength(2)
    const [[cheaperTop, cheaperHeight], [pricierTop, pricierHeight]] = zones(container).map(box)
    expect(pricierTop).toBeLessThan(cheaperTop)
    expect(Math.min(cheaperHeight, pricierHeight)).toBeGreaterThan(10)
    expect(screen.getByText('cac_zone_cheaper')).toBeTruthy()
    expect(screen.getByText('cac_zone_pricier')).toBeTruthy()
  })

  it('compares with nothing when the clinic has no history, and says so', () => {
    const { container } = show(11_500, { averageCents: 0 })
    expect(screen.getByText('cac_result_alone')).toBeTruthy()
    expect(screen.getByText('cac_no_history')).toBeTruthy()
    expect(screen.getByText('notAvailable')).toBeTruthy()
    expect(zones(container)).toHaveLength(0)
  })

  it('reminds that the cost can still go down while the period goes on', () => {
    const { unmount } = show(23_000, { isOpen: true })
    expect(screen.getByText('cac_above_open_note')).toBeTruthy()
    unmount()

    show(23_000)
    expect(screen.queryByText('cac_above_open_note')).toBeNull()
  })

  it('has no conclusion when the money brought nobody or nothing was spent', () => {
    const { container, unmount } = show(0, { points: [], spendCents: 66_000, newPatients: 0, cacCents: null })
    expect(screen.getByText('cac_no_patients')).toBeTruthy()
    expect(screen.queryByText(/^cac_result/)).toBeNull()
    expect(zones(container)).toHaveLength(0)
    unmount()

    show(0, { newPatients: 4 })
    expect(screen.getByText('cac_no_spend')).toBeTruthy()
    expect(screen.queryByText(/^cac_result/)).toBeNull()
  })
})
