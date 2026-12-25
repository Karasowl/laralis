import { useSwrApi } from '@/hooks/use-swr-api'
import type { Treatment } from '@/hooks/use-treatments'
import { useClinicId, withClinic } from '@/lib/patients/use-clinic-id'
import { getMonthRange } from './calendar-dates'

/**
 * The treatments of the calendar month of `day`. Each month is its own request and keeps its own
 * answer: a late one never lands on another month, and one already seen comes back at once.
 */
export function useMonthTreatments(day: string) {
  const clinicId = useClinicId()
  const { from, to } = getMonthRange(day)
  const { data, error, isValidating, refresh } = useSwrApi<{ data: Treatment[] }>(
    withClinic(`/api/treatments?date_from=${from}&date_to=${to}`, clinicId)
  )

  return {
    /** Null while they are on their way or when they could not be read */
    treatments: data?.data ?? null,
    failed: data === null && error !== null,
    isRetrying: isValidating,
    retry: refresh,
  }
}
