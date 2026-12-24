import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AcquisitionTrendsChart } from './AcquisitionTrendsChart'
import { buildAcquisitionView } from './marketing-view'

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

  it('names no line when nobody new came, there is none to name', () => {
    render(<AcquisitionTrendsChart view={firstDaysOfMay([0, 0, 0, 0, 0])} />)
    expect(screen.queryByText('average')).toBeNull()
  })
})
