import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { NO_WORKING_DAYS, WorkingDaysSelector } from './WorkingDaysSelector'

const FOUND = {
  ...NO_WORKING_DAYS,
  detected: {
    pattern: { sunday: 0, monday: 1, tuesday: 0.62, wednesday: 1, thursday: 0.25, friday: 0.88, saturday: 0 },
    confidence: 84,
    sampleSize: 31,
    lastUpdated: '2026-12-01T00:00:00.000Z',
  },
}

describe('WorkingDaysSelector', () => {
  it('keeps the keyboard on its button while it looks for the days, and looks only once', async () => {
    let end = () => {}
    const look = vi.fn(() => new Promise<void>((resolve) => { end = resolve }))
    render(<WorkingDaysSelector value={null} onChange={vi.fn()} onRefreshPattern={look} />)
    const button = screen.getByRole('button', { name: 'refresh' })

    fireEvent.click(button)
    fireEvent.click(button)
    expect(look).toHaveBeenCalledTimes(1)
    expect(button.getAttribute('aria-disabled')).toBe('true')
    // The browser takes the keyboard away from a disabled button and does not give it back
    expect(button.hasAttribute('disabled')).toBe(false)

    await act(async () => end())
    fireEvent.click(button)
    expect(look).toHaveBeenCalledTimes(2)
  })

  it('does not show how sure it is, which nobody can use', () => {
    render(<WorkingDaysSelector value={FOUND} onChange={vi.fn()} />)
    screen.getByText('detected.title')
    expect(document.body.textContent).not.toMatch(/confidence|84%/)
  })

  it('says how to change the days that were found only to who has the button for it', () => {
    const { rerender } = render(<WorkingDaysSelector value={FOUND} onChange={vi.fn()} onRefreshPattern={vi.fn()} />)
    expect(screen.queryByText('detected.useHistoricalHelp')).not.toBeNull()
    rerender(<WorkingDaysSelector value={FOUND} onChange={vi.fn()} />)
    expect(screen.queryByText('detected.useHistoricalHelp')).toBeNull()
  })
})
