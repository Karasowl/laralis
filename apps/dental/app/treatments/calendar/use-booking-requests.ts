import { useCallback, useMemo } from 'react'
import { useSwrApi } from '@/hooks/use-swr-api'
import type { PendingRequest } from '@/lib/calendar/pending-request'
import { useClinicId, withClinic } from '@/lib/patients/use-clinic-id'

const byMoment = (one: PendingRequest, other: PendingRequest) =>
  `${one.requested_date} ${one.requested_time}`.localeCompare(`${other.requested_date} ${other.requested_time}`)

/** Every request from the public page that nobody answered, of whatever month, the soonest first */
export function useBookingRequests() {
  const clinicId = useClinicId()
  const { data, error, isValidating, refresh, mutate } = useSwrApi<{ data: PendingRequest[] }>(
    withClinic('/api/bookings?status=pending', clinicId)
  )

  const requests = useMemo(() => (data?.data ? [...data.data].sort(byMoment) : null), [data])

  /** Asks again, and answers with the ones that there are now */
  const reload = useCallback(async () => (await refresh())?.data ?? null, [refresh])

  /** Takes away the one that was just answered, without waiting for the list to come again */
  const remove = useCallback((id: string) => {
    void mutate((current) => current && { ...current, data: current.data.filter((request) => request.id !== id) }, { revalidate: false })
  }, [mutate])

  return {
    /** Null while they are on their way or when they could not be read */
    requests,
    failed: data === null && error !== null,
    isRetrying: isValidating,
    reload,
    remove,
  }
}
