import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPresetRange } from '@/components/ui/smart-filters'
import { ExpenseSmartFilters } from './ExpenseSmartFilters'

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))

describe('ExpenseSmartFilters', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  const options = (...names: string[]) => names.map((name) => ({ value: name, label: name }))
  const subcategories = (category?: string) =>
    options(...(category === 'Servicios' ? ['Gas', 'Luz'] : category ? ['Equipos'] : ['Gas', 'Luz', 'Equipos']))

  const open = (label: string, filters = {}) => {
    const setFilters = vi.fn()
    render(
      <ExpenseSmartFilters
        filters={filters}
        setFilters={setFilters}
        categoryOptions={options('Servicios', 'Mantenimiento')}
        subcategoriesOf={subcategories}
      />
    )
    fireEvent.click(screen.getByText(label))
    return setFilters
  }

  it('filters once by the exact cents when the person stops typing', () => {
    const setFilters = open('filters.amount')
    const [minimum] = screen.getAllByRole('spinbutton') as HTMLInputElement[]
    for (const typed of ['1', '19', '19.9', '19.99']) {
      fireEvent.change(minimum, { target: { value: typed } })
      act(() => { vi.advanceTimersByTime(100) })
    }
    expect(minimum.value).toBe('19.99')
    // The shared field may take its own pause before telling what was typed
    for (const pause of [1000, 1000]) act(() => { vi.advanceTimersByTime(pause) })
    const amounts = setFilters.mock.calls.map(([updates]) => updates).filter((updates) => 'min_amount' in updates)
    // The multiplication alone gives 1998.9999999999998
    expect(amounts).toEqual([{ min_amount: 1999, max_amount: undefined }])
  })

  it('offers only the subcategories of the chosen category', () => {
    open('filters.subcategory', { category: 'Mantenimiento' })
    expect(screen.getByText('Equipos')).toBeTruthy()
    expect(screen.queryByText('Gas')).toBeNull()
  })

  it.each([
    ['Mantenimiento', undefined],
    ['Servicios', 'Gas'],
  ])('with the category %s keeps the subcategory only when something can match', (category, subcategory) => {
    const setFilters = open('filters.category', { subcategory: 'Gas' })
    fireEvent.click(screen.getByText(category))
    expect(setFilters).toHaveBeenLastCalledWith(expect.objectContaining({ category, subcategory }))
  })

  it('does not hide the expenses of next days when the person chooses all time', () => {
    const { from, to } = getPresetRange('thisMonth')
    const setFilters = open('thisMonth', { start_date: from, end_date: to })
    fireEvent.click(screen.getByText('allTime'))
    expect(setFilters).toHaveBeenCalledWith(expect.objectContaining({ start_date: undefined, end_date: undefined }))
  })
})
