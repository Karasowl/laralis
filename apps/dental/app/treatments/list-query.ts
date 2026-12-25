import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { detectPreset, type DateRange, type FilterValues } from '@/components/ui/smart-filters'
import { matchesFilters, type MirroredTreatment } from '@/convex/treatmentList'
import { pesosToCents } from '@/lib/money'

/**
 * The filters, the search and the page of the treatments list live in the address. Going back
 * from a patient, reloading or opening the list in another tab returns to the same place.
 */

const STATUSES = ['pending', 'completed', 'cancelled']
const TYPES = ['all', 'appointments', 'treatments'] as const

export type TreatmentTypeFilter = (typeof TYPES)[number]

export interface TreatmentListState {
  filters: FilterValues
  type: TreatmentTypeFilter
  search: string
  pageIndex: number
}

const readList = (value: string | null) => (value ? value.split(',').filter(Boolean) : [])

/** Pesos as they were typed, or nothing when it is not an amount */
function readAmount(value: string | null) {
  return value && Number.isFinite(Number(value)) && Number(value) >= 0 ? value : ''
}

export function readListState(query: string): TreatmentListState {
  const params = new URLSearchParams(query)
  const type = TYPES.find((option) => option === params.get('type')) ?? 'all'
  const page = Math.floor(Number(params.get('page')))

  return {
    filters: {
      treatment_date: { from: params.get('from') ?? '', to: params.get('to') ?? '' },
      status: readList(params.get('status')).filter((status) => STATUSES.includes(status)),
      service_id: readList(params.get('service')),
      patient_id: readList(params.get('patients')),
      price_cents: { from: readAmount(params.get('min')), to: readAmount(params.get('max')) },
      // Left out when it is off: the filter bar counts a `false` as one more active filter
      ...(params.get('balance') === '1' ? { has_balance: true } : {}),
    },
    type,
    search: params.get('q') ?? '',
    pageIndex: page > 1 ? page - 1 : 0,
  }
}

/**
 * The dates that narrow the list. For the picker "all the time" is a range that ends today, and
 * as a filter it would hide the appointments that are still to come.
 */
export function readChosenDates(range?: Partial<DateRange>): DateRange {
  const dates = { from: range?.from ?? '', to: range?.to ?? '' }
  return detectPreset(dates) === 'allTime' ? { from: '', to: '' } : dates
}

/** The same address with the changes applied. Listing something else starts at its first page */
export function writeListState(query: string, changes: Partial<TreatmentListState>): string {
  const params = new URLSearchParams(query)
  const set = (key: string, value: string) => (value ? params.set(key, value) : params.delete(key))

  if (changes.filters) {
    const { treatment_date, status, service_id, patient_id, price_cents, has_balance } = changes.filters
    const dates = readChosenDates(treatment_date)
    set('from', dates.from)
    set('to', dates.to)
    set('status', (status ?? []).join(','))
    set('service', (service_id ?? []).join(','))
    set('patients', (patient_id ?? []).join(','))
    set('min', price_cents?.from ?? '')
    set('max', price_cents?.to ?? '')
    set('balance', has_balance ? '1' : '')
  }
  if (changes.type !== undefined) set('type', changes.type === 'all' ? '' : changes.type)
  if (changes.search !== undefined) set('q', changes.search.trim())

  const pageIndex = changes.pageIndex ?? 0
  set('page', pageIndex > 0 ? String(pageIndex + 1) : '')

  return params.toString()
}

export function toServerQuery(state: TreatmentListState, options: { pageSize: number; today: string }) {
  const { treatment_date, status, service_id, patient_id, price_cents, has_balance } = state.filters
  const toCents = (pesos: string) => (pesos === '' ? undefined : pesosToCents(Number(pesos)))

  return {
    page: state.pageIndex,
    pageSize: options.pageSize,
    today: options.today,
    dateFrom: treatment_date.from || undefined,
    dateTo: treatment_date.to || undefined,
    statuses: status,
    serviceIds: service_id,
    patientIds: patient_id,
    priceFrom: toCents(price_cents.from),
    priceTo: toCents(price_cents.to),
    hasBalance: has_balance === true,
    typeFilter: state.type,
    search: state.search,
  }
}

/** Whether the list shows it with what is chosen on screen, in some of its pages. It comes with its patient and its service */
export const isInList = (treatment: MirroredTreatment, state: TreatmentListState, options: { today: string; patientId?: string }) =>
  matchesFilters(treatment, { ...toServerQuery(state, { pageSize: 1, today: options.today }), patientId: options.patientId })

export function useTreatmentListState() {
  const query = useSearchParams()?.toString() ?? ''
  const state = useMemo(() => readListState(query), [query])

  const update = useCallback((changes: Partial<TreatmentListState>) => {
    // From the address itself, so two changes in a row do not undo each other
    const next = writeListState(window.location.search, changes)
    window.history.replaceState(null, '', next ? `?${next}` : window.location.pathname)
  }, [])

  return [state, update] as const
}
