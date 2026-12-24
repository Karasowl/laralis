import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPresetRange, SmartFilters, type FilterConfig, type FilterValues } from './smart-filters'

const filters: FilterConfig[] = [
  { key: 'has_debt', label: 'Con deuda', type: 'boolean' },
  { key: 'recurring', label: 'Recurrente', type: 'select', options: [{ value: 'true', label: 'Sí' }, { value: 'false', label: 'No' }] },
  { key: 'minutes', label: 'Duración', type: 'number-range' },
  { key: 'granularity', label: 'Desglosar por', type: 'granularity' },
  { key: 'first_visit', label: 'Primera visita', type: 'date-range' },
]
const setScreen = (matches: boolean) =>
  vi.stubGlobal('matchMedia', () => ({ matches, addEventListener() {}, removeEventListener() {} }))

function List({ onChange, first }: { onChange?: (values: FilterValues) => void; first?: FilterValues }) {
  const [values, setValues] = useState<FilterValues>({ has_debt: false, recurring: '', minutes: { from: '', to: '' }, ...first })
  return (
    <SmartFilters
      filters={filters}
      values={values}
      onChange={(next) => {
        setValues(next)
        onChange?.(next)
      }}
    />
  )
}

describe('SmartFilters', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    setScreen(false)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('offers to clear only while something is filtered', () => {
    render(<List />)
    const debt = screen.getByRole('button', { name: 'Con deuda' })
    expect(screen.queryByText('clearAll')).toBeNull()

    fireEvent.click(debt)
    expect(debt.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('clearAll')).toBeTruthy()

    fireEvent.click(debt)
    expect(screen.queryByText('clearAll')).toBeNull()
  })

  it('goes on in the first filter after clearing them all, because the button is gone', () => {
    render(<List first={{ has_debt: true }} />)
    const clear = screen.getByRole('button', { name: 'clearAll' })
    clear.focus()
    fireEvent.click(clear)

    expect(screen.queryByText('clearAll')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Con deuda' }))
  })

  it('says which filter the chosen option belongs to', () => {
    render(<List />)
    fireEvent.click(screen.getByRole('button', { name: 'Recurrente' }))
    fireEvent.click(screen.getByRole('button', { name: 'No' }))

    expect(screen.getByRole('button', { name: 'Recurrente: No' })).toBeTruthy()
  })

  it('shows only the choice of a filter that always has one, and still says of what', () => {
    render(<List />)
    const button = screen.getByRole('button', { name: 'Desglosar por: day' })
    expect(button.textContent).toBe('day')

    fireEvent.click(button)
    expect(screen.getByRole('dialog', { name: 'Desglosar por' })).toBeTruthy()
  })

  it('knows the two weeks that the buttons of the chart can choose', () => {
    render(<List first={{ granularity: 'biweek' }} />)
    expect(screen.getByRole('button', { name: 'Desglosar por: biweek' }).textContent).toBe('biweek')
  })

  it('says which date it filters', () => {
    render(<List />)
    const button = screen.getByRole('button', { name: 'Primera visita: allTime' })
    expect(button.textContent).toBe('Primera visita')

    fireEvent.click(button)
    fireEvent.click(screen.getByRole('button', { name: 'thisMonth' }))
    expect(screen.getByRole('button', { name: 'Primera visita: thisMonth' }).textContent).toBe('thisMonth')
  })

  it('clears a date to every day, or to the period that its screen opens with', () => {
    setScreen(true)
    const onChange = vi.fn()
    const shortcut = (name: string) => screen.getByRole('button', { name }).querySelector('span[aria-hidden="true"]')
    const { unmount } = render(<List first={{ first_visit: { from: '2026-05-04', to: '2026-05-08' } }} onChange={onChange} />)
    fireEvent.click(shortcut('Primera visita: 04 may - 08 may 2026')!)
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ first_visit: { from: '', to: '' } }))
    expect(shortcut('Primera visita: allTime')).toBeNull()
    unmount()

    const period: FilterConfig[] = [{ key: 'period', label: 'Período', type: 'date-range', clearsTo: 'thisMonth' }]
    const month = getPresetRange('thisMonth')
    const { rerender } = render(<SmartFilters filters={period} values={{ period: getPresetRange('allTime') }} onChange={onChange} />)
    fireEvent.click(shortcut('Período: allTime')!)
    expect(onChange).toHaveBeenLastCalledWith({ period: month })
    // Nothing to clear where it already is
    rerender(<SmartFilters filters={period} values={{ period: month }} onChange={onChange} />)
    expect(shortcut('Período: thisMonth')).toBeNull()
  })

  it('takes the keyboard to the dates also on a phone', async () => {
    vi.useRealTimers()
    setScreen(true)
    render(<List />)
    const button = screen.getByRole('button', { name: 'Primera visita: allTime' })
    button.focus()
    fireEvent.click(button)

    const dates = await screen.findByRole('dialog', { name: 'Primera visita' })
    await waitFor(() => expect(dates.contains(document.activeElement)).toBe(true))
  })

  it('waits for the person to stop typing a number, and shows minutes without the money sign', () => {
    const onChange = vi.fn()
    render(<List onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Duración' }))
    const min = screen.getByLabelText<HTMLInputElement>('min')

    fireEvent.change(min, { target: { value: '2' } })
    fireEvent.change(min, { target: { value: '20' } })
    expect(onChange).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(500) })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ minutes: { from: '20', to: '' } }))
    expect(screen.getByText('Duración: 20 - ∞')).toBeTruthy()
  })

  it('explains a minimum over the maximum instead of showing an empty list', () => {
    render(<List />)
    fireEvent.click(screen.getByRole('button', { name: 'Duración' }))
    fireEvent.change(screen.getByLabelText('min'), { target: { value: '60' } })
    fireEvent.change(screen.getByLabelText('max'), { target: { value: '30' } })

    expect(screen.getByRole('alert').textContent).toBe('minOverMax')
  })
})
