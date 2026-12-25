'use client'

import { useCallback, useMemo } from 'react'
import { useSwrApi } from '@/hooks/use-swr-api'
import { useClinicId, withClinic } from './use-clinic-id'

/** The route of the services answers with the list itself, and the one of the patients puts it in `data` */
type ListAnswer<Row> = Row[] | { data?: Row[] }

function readList<Row>(answer: ListAnswer<Row> | null | undefined): Row[] {
  return (Array.isArray(answer) ? answer : answer?.data) ?? []
}

/**
 * The patients or the services a form offers. `reload` brings what was added or changed from
 * another computer. If that fails the ones on screen stay, and `failed` says that some may be missing.
 * `isReading` says that others may be on their way.
 */
export function useChoices<Row>(path: string, isNeeded = true) {
  const clinicId = useClinicId()
  const { data, error, loading, isValidating, refresh } = useSwrApi<ListAnswer<Row>>(
    isNeeded ? withClinic(path, clinicId) : null,
    // The ones before could be of another clinic
    { keepPreviousData: false }
  )
  const rows = useMemo(() => readList(data), [data])
  const reload = useCallback(async () => readList(await refresh()), [refresh])

  return { rows, loading, isReading: isValidating, failed: error !== null, reload }
}
