import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { PRESCRIPTION_STATUSES, type PrescriptionFilterValues } from './prescription-list'

/**
 * The filters and the search live in the address, as in the patients and the treatments, so
 * reloading or coming back from another screen returns to the same list.
 */

export interface PrescriptionListState {
  filters: PrescriptionFilterValues
  search: string
}

export function readListState(query: string): PrescriptionListState {
  const params = new URLSearchParams(query)
  const read = (name: string) => params.get(name) ?? ''

  return {
    filters: {
      status: PRESCRIPTION_STATUSES.find((status) => status === read('status')) ?? '',
      patientId: read('patient'),
      startDate: read('from'),
      endDate: read('to'),
    },
    search: read('search'),
  }
}

/** The same address with the changes applied */
export function writeListState(query: string, { filters, search }: Partial<PrescriptionListState>): string {
  const params = new URLSearchParams(query)
  const set = (name: string, value: string) => (value ? params.set(name, value) : params.delete(name))

  if (filters) {
    set('status', filters.status)
    set('patient', filters.patientId)
    set('from', filters.startDate)
    set('to', filters.endDate)
  }
  if (search !== undefined) set('search', search.trim())
  return params.toString()
}

export function usePrescriptionListState() {
  const address = useSearchParams()?.toString() ?? ''
  // Also kept here, because the address tells of a change a moment later, and in that moment the
  // box of a date goes back to what it had before and forgets the year that is being typed
  const [query, setQuery] = useState(address)
  useEffect(() => setQuery(window.location.search), [address])
  const state = useMemo(() => readListState(query), [query])

  const update = useCallback((changes: Partial<PrescriptionListState>) => {
    const next = writeListState(window.location.search, changes)
    window.history.replaceState(null, '', next ? `?${next}` : window.location.pathname)
    setQuery(next)
  }, [])

  return [state, update] as const
}
