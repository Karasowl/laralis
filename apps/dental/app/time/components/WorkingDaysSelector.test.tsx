import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkingDaysSelector } from './WorkingDaysSelector'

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
})
