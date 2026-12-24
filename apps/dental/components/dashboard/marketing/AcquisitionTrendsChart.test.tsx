import { cloneElement, type ReactElement } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AcquisitionTrendsChart } from './AcquisitionTrendsChart'
import { buildAcquisitionView } from './marketing-view'

// There is no screen to measure here, so the chart gets its size by hand
vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))

const firstDaysOfMay = (patients: number[]) => buildAcquisitionView(
  patients.map((count, index) => ({ month: `d${index + 1}`, patients: count })),
  { from: '2026-05-01', to: '2026-05-05' },
  { locale: 'es', now: new Date(2026, 4, 5, 12) }
)

describe('AcquisitionTrendsChart', () => {
  it('says what the dashed line of the average is', () => {
    render(<AcquisitionTrendsChart view={firstDaysOfMay([1, 0, 2, 1, 0])} />)
    expect(screen.getByText('average')).toBeTruthy()
  })

  it('draws the average even when it is over every point, as in a period with half weeks', () => {
    const view = { ...firstDaysOfMay([8, 8, 8, 8, 8]), average: 9.2 }
    const { container } = render(<AcquisitionTrendsChart view={view} />)
    expect(container.querySelector('.recharts-reference-line line')).toBeTruthy()
  })

  it('names no line when nobody new came, there is none to name', () => {
    render(<AcquisitionTrendsChart view={firstDaysOfMay([0, 0, 0, 0, 0])} />)
    expect(screen.queryByText('average')).toBeNull()
  })
})
