import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { readChosenDates } from '@/app/treatments/list-query'
import type { FilterValues } from '@/components/ui/smart-filters'
import type { ListedPatient } from '@/hooks/use-patients'
import { ACQUISITION_TYPES, resolveAcquisitionType } from '@/lib/patients/acquisition'
import { getAge } from '@/lib/patients/patient-fields'
import { matchesPatientSearch } from '@/lib/patients/patient-lookup'

/**
 * The filters, the search and the page live in the address, so coming back from the history
 * of a patient returns to the same place.
 */

export const ORIGINS = [...ACQUISITION_TYPES, 'not_recorded'] as const
export const SEXES = ['male', 'female', 'other'] as const

/** Full years, both included */
export const AGE_RANGES = {
  '0-17': [0, 17],
  '18-30': [18, 30],
  '31-45': [31, 45],
  '46-60': [46, 60],
  '61+': [61, Infinity],
} as const

export interface PatientListState {
  filters: FilterValues
  search: string
  pageIndex: number
}

const oneOf = (options: readonly string[], value: string | null) => (value && options.includes(value) ? value : '')

export function readListState(query: string): PatientListState {
  const params = new URLSearchParams(query)
  const page = Math.floor(Number(params.get('page')))

  return {
    filters: {
      origin: (params.get('origin') ?? '').split(',').filter((origin) => oneOf(ORIGINS, origin)),
      gender: oneOf(SEXES, params.get('sex')),
      age_range: oneOf(Object.keys(AGE_RANGES), params.get('age')),
      first_visit_date: { from: params.get('from') ?? '', to: params.get('to') ?? '' },
      // Left out when it is off: the filter bar counts a `false` as one more active filter
      ...(params.get('debt') === '1' ? { has_debt: true } : {}),
    },
    search: params.get('search') ?? '',
    pageIndex: page > 1 ? page - 1 : 0,
  }
}

/** The same address with the changes applied. Listing something else starts at its first page */
export function writeListState(query: string, changes: Partial<PatientListState>): string {
  const params = new URLSearchParams(query)
  const set = (key: string, value: string) => (value ? params.set(key, value) : params.delete(key))

  if (changes.filters) {
    const { origin, gender, age_range, first_visit_date, has_debt } = changes.filters
    set('origin', (origin ?? []).join(','))
    set('sex', gender ?? '')
    set('age', age_range ?? '')
    const firstVisit = readChosenDates(first_visit_date)
    set('from', firstVisit.from)
    set('to', firstVisit.to)
    set('debt', has_debt ? '1' : '')
  }
  if (changes.search !== undefined) set('search', changes.search.trim())

  const pageIndex = changes.pageIndex ?? 0
  set('page', pageIndex > 0 ? String(pageIndex + 1) : '')

  return params.toString()
}

export function filterPatients(patients: ListedPatient[], state: PatientListState, today: string): ListedPatient[] {
  const { origin, gender, age_range, first_visit_date, has_debt } = state.filters
  const ages = AGE_RANGES[age_range as keyof typeof AGE_RANGES]

  return patients.filter((patient) => {
    if (!matchesPatientSearch(patient, state.search)) return false
    if (origin.length > 0 && !origin.includes(resolveAcquisitionType(patient) ?? 'not_recorded')) return false
    if (gender && patient.gender !== gender) return false
    if (has_debt && !((patient.activity?.balance_cents ?? 0) > 0)) return false

    const firstVisit = patient.first_visit_date?.slice(0, 10) ?? ''
    if (first_visit_date.from && firstVisit < first_visit_date.from) return false
    if (first_visit_date.to && (!firstVisit || firstVisit > first_visit_date.to)) return false

    if (!ages) return true
    const age = getAge(patient.birth_date, today)
    return age !== null && age >= ages[0] && age <= ages[1]
  })
}

export function usePatientListState() {
  const query = useSearchParams()?.toString() ?? ''
  const state = useMemo(() => readListState(query), [query])

  const update = useCallback((changes: Partial<PatientListState>) => {
    // From the address itself, so two changes in a row do not undo each other
    const next = writeListState(window.location.search, changes)
    window.history.replaceState(null, '', next ? `?${next}` : window.location.pathname)
  }, [])

  return [state, update] as const
}
