import { useSwrApi } from '@/hooks/use-swr-api'
import type { RequestCheck } from '@/lib/calendar/pending-request'
import { useClinicId, withClinic } from '@/lib/patients/use-clinic-id'

/** What has to be known before confirming the request. With null it asks for nothing */
export function useRequestCheck(id: string | null) {
  const clinicId = useClinicId()
  const { data, error, isValidating, refresh } = useSwrApi<{ data: RequestCheck }>(
    id && withClinic(`/api/bookings/${id}`, clinicId)
  )

  return {
    check: data?.data ?? null,
    failed: data === null && error !== null,
    isRetrying: isValidating,
    retry: refresh,
  }
}
