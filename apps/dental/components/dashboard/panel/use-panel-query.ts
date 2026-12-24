import { useCallback, useEffect, useRef, useState } from 'react'
import { useApi } from '@/hooks/use-api'

/** The panel stays open for hours at the front desk. */
export const REFRESH_EVERY_MS = 5 * 60 * 1000

/** What the routes answer to who may not read. The shared request hook only passes the text on. */
const DENIED_ANSWERS = ['Forbidden', 'Clinic access denied', 'You do not have access to this clinic']

interface Answer<T> {
  endpoint: string
  /** Null when that request failed. */
  data: T | null
}

export interface PanelQuery<T> {
  /** Null while it loads, when it failed and when nothing was asked. */
  data: T | null
  failed: boolean
  loading: boolean
  /** With `keepPrevious`, the numbers on screen belong to the previous question. */
  refreshing: boolean
  /** Starts again from the skeleton. */
  retry: () => void
  /** Asks again with the numbers on screen. False when the new ones did not arrive. */
  refresh: () => Promise<boolean>
}

interface PanelQueryOptions {
  /** Asks again every few minutes, with the numbers on screen meanwhile. */
  autoRefresh?: boolean
  /** Leaves the previous numbers until the new ones arrive, instead of a skeleton. */
  keepPrevious?: boolean
}

/**
 * A read for a card that shows its own error and its own retry button. Each
 * answer remembers its address, so a slow one never ends up under a new period.
 */
export function usePanelQuery<T>(
  endpoint: string | null,
  { autoRefresh = false, keepPrevious = false }: PanelQueryOptions = {}
): PanelQuery<T> {
  const { execute } = useApi<T>(endpoint)
  // `execute` changes on every render, the request must only depend on the address
  const latest = useRef({ endpoint, execute })
  latest.current = { endpoint, execute }
  const [answer, setAnswer] = useState<Answer<T> | null>(null)

  const refresh = useCallback(async () => {
    const asked = latest.current
    if (!asked.endpoint) return true
    const result = await asked.execute({ showErrorToast: false, updateState: false })
    if (latest.current.endpoint !== asked.endpoint) return true

    const next = { endpoint: asked.endpoint, data: (result.success && result.data) || null }
    // A refresh that fails keeps the numbers, one that is denied takes them away
    const isDenied = DENIED_ANSWERS.includes(result.error ?? '')
    setAnswer((previous) => {
      const isFailedRefresh = !next.data && !isDenied && previous?.endpoint === next.endpoint && previous.data
      return isFailedRefresh ? previous : next
    })
    return next.data !== null
  }, [])

  const retry = useCallback(() => {
    setAnswer(null)
    void refresh()
  }, [refresh])

  useEffect(() => { void refresh() }, [endpoint, refresh])

  useEffect(() => {
    if (!autoRefresh) return
    const timer = setInterval(() => { void refresh() }, REFRESH_EVERY_MS)
    return () => clearInterval(timer)
  }, [autoRefresh, refresh])

  const isCurrent = answer?.endpoint === endpoint
  const data = endpoint !== null && (isCurrent || keepPrevious) ? answer?.data ?? null : null
  const failed = endpoint !== null && isCurrent && data === null

  return {
    data,
    failed,
    loading: endpoint !== null && data === null && !failed,
    refreshing: data !== null && !isCurrent,
    retry,
    refresh,
  }
}
