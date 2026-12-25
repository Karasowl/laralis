import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Calendar } from './calendar'

const day = (month: number, date: number) => new Date(2026, month - 1, date)
const active = () => document.activeElement?.getAttribute('aria-label')
const goTo = (day: HTMLElement) => act(() => day.focus())
const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key })
const stops = () =>
  screen.getAllByRole('button').filter((button) => button.hasAttribute('data-day') && button.tabIndex === 0)

describe('Calendar with the keyboard', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(day(12, 24))
  })
  afterEach(() => vi.useRealTimers())

  it('stops at one day out of the two months: the chosen one, or today', () => {
    const { rerender } = render(<Calendar mode="range" locale="en" numberOfMonths={2} />)
    expect(stops().map((stop) => stop.getAttribute('aria-label'))).toEqual(['Thursday, December 24th, 2026'])

    rerender(<Calendar mode="range" locale="en" numberOfMonths={2} selected={{ from: day(12, 31) }} />)
    // The grid of January also draws December 31
    expect(stops().map((stop) => stop.getAttribute('aria-label'))).toEqual(['Thursday, December 31st, 2026'])
  })

  it('walks the days with the arrows, and goes to the start and the end of the week', () => {
    render(<Calendar mode="single" locale="en" selected={day(12, 16)} />)
    goTo(stops()[0])

    press('ArrowRight')
    expect(active()).toBe('Thursday, December 17th, 2026')
    press('ArrowUp')
    expect(active()).toBe('Thursday, December 10th, 2026')
    press('Home')
    expect(active()).toBe('Monday, December 7th, 2026')
    press('End')
    expect(active()).toBe('Sunday, December 13th, 2026')
    expect(stops()).toHaveLength(1)
  })

  it('goes on to a month that is not on screen, on both sides', () => {
    render(<Calendar mode="range" locale="en" numberOfMonths={2} selected={{ from: day(1, 31), to: day(2, 1) }} />)

    goTo(screen.getByRole('button', { name: 'Saturday, February 28th, 2026' }))
    press('ArrowRight')
    expect(active()).toBe('Sunday, March 1st, 2026')
    expect(screen.getByText('February 2026')).toBeTruthy()

    goTo(screen.getByRole('button', { name: 'Tuesday, February 3rd, 2026' }))
    press('ArrowUp')
    expect(active()).toBe('Tuesday, January 27th, 2026')
    expect(screen.getByText('January 2026')).toBeTruthy()
  })

  it('chooses the day where the keyboard is, and leaves the keys of the browser alone', () => {
    const onSelect = vi.fn()
    render(<Calendar mode="single" locale="en" selected={day(12, 16)} onSelect={onSelect} disabled={(date) => date.getDate() === 17} />)
    goTo(stops()[0])
    expect(fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft', altKey: true })).toBe(true)
    expect(active()).toBe('Wednesday, December 16th, 2026')

    press('ArrowRight')
    fireEvent.click(document.activeElement!)
    expect(onSelect).not.toHaveBeenCalled()

    press('ArrowRight')
    fireEvent.click(document.activeElement!)
    expect(onSelect).toHaveBeenCalledWith(day(12, 18))
  })
})
