import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useApi } from '@/hooks/use-api'

/** The panel stays open for hours at the front desk. */
export const REFRESH_EVERY_MS = 5 * 60 * 1000

/** What the routes answer to who may not read. The shared request hook only passes the text on. */
const DENIED_ANSWERS = ['Forbidden', 'Clinic access denied', 'You do not have access to this clinic']

interface Answer<T> {
  endpoint: string
  /** Null when that request failed. */
  data: T | null
  isDenied: boolean
  /** It is being asked again, so what it said still stands. */
  isAskedAgain?: boolean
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
  /** No card says that this read failed, so the general notice of the app has to. */
  hasNoCard?: boolean
}

/**
 * A read for a card that shows its own error and its own retry button. Each
 * answer remembers its address, so a slow one never ends up under a new period.
 */
export function usePanelQuery<T>(
  endpoint: string | null,
  { autoRefresh = false, keepPrevious = false, hasNoCard = false }: PanelQueryOptions = {}
): PanelQuery<T> {
  const t = useTranslations()
  // The request hook has data of its own when it shares what it loads with the rest of the app.
  // It can go on asking after it stops waiting, and ask again after a change on the screen.
  const { execute, data: shared, loading: isAsking } = useApi<T>(endpoint, { showsOwnError: !hasNoCard })
  // `execute` changes on every render, the request must only depend on the address
  const latest = useRef({ endpoint, execute, t })
  latest.current = { endpoint, execute, t }
  const [answer, setAnswer] = useState<Answer<T> | null>(null)

  const refresh = useCallback(async () => {
    const asked = latest.current
    if (!asked.endpoint) return true
    setAnswer((previous) => previous && { ...previous, isAskedAgain: true })
    const result = await asked.execute({ showErrorToast: false, updateState: false })
    if (latest.current.endpoint !== asked.endpoint) return true

    const { error = '' } = result
    const isDenied = DENIED_ANSWERS.includes(error) || (error !== '' && error === asked.t('connection.forbidden'))
    const next = { endpoint: asked.endpoint, data: (result.success && result.data) || null, isDenied }
    setAnswer((previous) => {
      // A refresh that fails keeps the numbers, one that is denied takes them away
      const isFailedRefresh = !next.data && !isDenied && previous?.endpoint === next.endpoint && previous.data
      return isFailedRefresh ? { ...previous, isAskedAgain: false } : next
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

  const current = endpoint !== null && answer?.endpoint === endpoint ? answer : null
  const own = current ?? (keepPrevious ? answer : null)
  const data = endpoint === null || current?.isDenied ? null : shared ?? own?.data ?? null
  const failed = current !== null && data === null && (current.isDenied || current.isAskedAgain || !isAsking)

  return {
    data,
    failed,
    loading: endpoint !== null && data === null && !failed,
    refreshing: data !== null && !shared && !current,
    retry,
    refresh,
  }
}
