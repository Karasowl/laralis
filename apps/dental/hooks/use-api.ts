'use client'

import { useCallback, useRef, useState } from 'react'
import useSWR from 'swr'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import {
  ApiError,
  RECENT_MS,
  getJson,
  getJsonNow,
  isUpToDate,
  knownAnswer,
  requestErrorMessage,
  sendJson,
} from '@/lib/api/browser'
import { useOnScreen, useRefresher } from '@/lib/api/browser-cache'
import { noticeLoaded, noticeLoadFailure } from '@/lib/api/notices'

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: any
  headers?: Record<string, string>
  /** Not shown yet: the hooks that use it send a fixed text in English. */
  showSuccessToast?: boolean
  successMessage?: string
  showErrorToast?: boolean
  errorMessage?: string
  /** The answer to a change never replaces what was loaded, so there is nothing to avoid with it. */
  updateState?: boolean
}

interface ApiResult<T> {
  success: boolean
  data?: T | null
  error?: string
}

type UseApiOptions = {
  autoFetch?: boolean
  /** The component shows an error when there is nothing to show, so the general notice would say it twice. */
  showsOwnError?: boolean
}

/**
 * Loads an address of the API and sends changes to it.
 *
 * What is loaded is shared: components that ask for the same address send one request, and coming back
 * to a screen shows what was there while it is checked. `loading` is true only while there is nothing
 * to show.
 */
export function useApi<T = any>(endpoint: string | null, opts: UseApiOptions = {}) {
  const t = useTranslations()
  // Without autoFetch nothing is requested until somebody calls get().
  const [requested, setRequested] = useState<string | null>(null)
  const key = endpoint && (opts.autoFetch || requested === endpoint) ? endpoint : null

  const isShowing = useRef(false)
  const { data, error, isLoading, mutate } = useSWR<T, ApiError>(key, getJson, {
    revalidateOnFocus: false,
    ...(opts.showsOwnError && {
      // With something on screen the component says nothing, and that may be old already
      onError: (failure: ApiError, url: string) => {
        if (isShowing.current) noticeLoadFailure(url, failure, t)
      },
    }),
  })
  isShowing.current = data !== undefined
  useOnScreen(key)

  const get = useCallback(async (): Promise<ApiResult<T>> => {
    if (!endpoint) return { success: false, error: 'Missing API endpoint' }
    setRequested(endpoint)
    void mutate()
    try {
      // The same request that the hook sends to refresh what it shows, so it travels once.
      return { success: true, data: await getJsonNow<T>(endpoint) }
    } catch (failure) {
      return { success: false, error: requestErrorMessage(failure, t) }
    }
  }, [endpoint, mutate, t])

  const execute = useCallback(
    async (options: ApiOptions = {}): Promise<ApiResult<T>> => {
      const { method = 'GET', body, headers, showErrorToast = true, errorMessage } = options
      if (!endpoint) return { success: false, error: 'Missing API endpoint' }
      if (method === 'GET') return get()

      try {
        return { success: true, data: await sendJson<T>(endpoint, { method, body, headers }) }
      } catch (failure) {
        const message = requestErrorMessage(failure, t)
        if (showErrorToast) toast.error(errorMessage || t('common.error'), { description: message })
        return { success: false, error: message }
      }
    },
    [endpoint, get, t]
  )

  type SendOptions = Omit<ApiOptions, 'method' | 'body'>
  const post = useCallback(
    (body: any, options?: SendOptions) => execute({ method: 'POST', body, ...options }),
    [execute]
  )
  const put = useCallback(
    (body: any, options?: SendOptions) => execute({ method: 'PUT', body, ...options }),
    [execute]
  )
  const patch = useCallback(
    (body: any, options?: SendOptions) => execute({ method: 'PATCH', body, ...options }),
    [execute]
  )
  const del = useCallback(
    (options?: Omit<ApiOptions, 'method'>) => execute({ method: 'DELETE', ...options }),
    [execute]
  )

  return {
    data: data ?? null,
    loading: isLoading,
    // What is already on screen is worth more than the error of checking it again.
    error: error && data === undefined ? requestErrorMessage(error, t) : null,
    execute,
    get,
    refetch: get,
    fetchData: get,
    post,
    put,
    patch,
    delete: del,
  }
}

type ParallelRequest = { endpoint: string; options?: ApiOptions }

/** What takes the place of a part that could not be loaded. */
const NOTHING = Object.freeze({})

const isRead = ({ options }: ParallelRequest) => (options?.method ?? 'GET') === 'GET'

/**
 * Loads several addresses together, for screens that keep the result in their own state.
 *
 * A part that fails is delivered as {}, so the others are shown all the same. If nothing changed since
 * it was last loaded, its last answer is delivered instead, because it is still true.
 *
 * A screen that has just been opened gets at once what is known, and it is checked afterwards. When the
 * check finds something new, fetchAll changes and the screens that load with it do it again.
 */
export function useParallelApi() {
  const t = useTranslations()
  const [loading, setLoading] = useState(false)
  const [round, setRound] = useState(0)
  const wasUsed = useRef(false)
  const latest = useRef<{ parts: ParallelRequest[]; values?: unknown[] }>({ parts: [] })

  const loadPart = useCallback(
    async (part: ParallelRequest): Promise<unknown> => {
      const { endpoint, options } = part
      try {
        const body = isRead(part) ? await getJson(endpoint) : await sendJson(endpoint, options)
        noticeLoaded(endpoint)
        return body
      } catch (error) {
        noticeLoadFailure(endpoint, error, t)
        return (isRead(part) && knownAnswer(endpoint)?.body) || NOTHING
      }
    },
    [t]
  )

  const check = useCallback(async () => {
    const shown = latest.current
    // What is still loading brings the latest already.
    if (!shown.values) return
    const values = await Promise.all(shown.parts.map(loadPart))
    const isNew = values.some((value, index) => value !== shown.values?.[index])
    const isWorse = values.some((value, index) => value === NOTHING && shown.values?.[index] !== NOTHING)
    if (isNew && !isWorse && shown === latest.current) setRound((count) => count + 1)
  }, [loadPart])
  const refresh = useCallback(() => {
    if (!latest.current.parts.every(({ endpoint }) => isUpToDate(endpoint))) void check()
  }, [check])
  useRefresher(refresh)

  const fetchAll = useCallback(
    async <T extends any[]>(parts: ParallelRequest[]): Promise<T> => {
      const call: typeof latest.current = { parts }
      latest.current = call
      const known = parts.map((part) => (isRead(part) ? knownAnswer(part.endpoint) : undefined))
      const isRecent = known.every((answer) => answer !== undefined && Date.now() - answer.at < RECENT_MS)
      const hasJustOpened = !wasUsed.current
      wasUsed.current = true

      if (isRecent || (hasJustOpened && !known.includes(undefined))) {
        call.values = known.map((answer) => answer?.body)
        if (!isRecent) void check()
        return [...call.values] as T
      }

      setLoading(true)
      call.values = await Promise.all(parts.map(loadPart))
      if (latest.current === call) setLoading(false)
      return [...call.values] as T
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new round is what makes fetchAll change
    [check, loadPart, round]
  )

  return { fetchAll, loading }
}
