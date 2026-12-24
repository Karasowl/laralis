import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { translatePage } from '@/lib/patients/translated-page'
import { NO_FILTERS } from '../prescription-list'
import { PrescriptionFilters } from './PrescriptionFilters'

/** The browser translates what is new right after it is painted */
const step = (action: () => void) => act(async () => action())

let stopTranslating: () => void
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  stopTranslating = translatePage()
})
afterEach(() => stopTranslating())

// Opening the list, or choosing in it, took the whole screen away
it('the filter of the state changes with the page translated by the browser', async () => {
  function Filters() {
    const [filters, setFilters] = useState(NO_FILTERS)
    const patients = { options: [], loading: false, failed: false, reload: vi.fn() }
    return <PrescriptionFilters filters={filters} onFiltersChange={setFilters} patients={patients} />
  }
  render(<Filters />)
  const state = screen.getByRole('combobox', { name: 'filters.status' })

  for (const name of ['status.active', 'filters.all']) {
    await step(() => fireEvent.keyDown(state, { key: 'Enter' }))
    await step(() => fireEvent.keyDown(screen.getByRole('option', { name }), { key: 'Enter' }))
    expect(state.textContent).toBe(name)
  }
})
