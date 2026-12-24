'use client'

import { useCallback, useRef, useState } from 'react'
import useSWR from 'swr'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { ApiError, getJson, knownAnswer, requestErrorMessage, sendJson, settledSoon } from '@/lib/api/browser'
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

  const { data, error, isLoading, mutate } = useSWR<T, ApiError>(key, getJson, { revalidateOnFocus: false })
  useOnScreen(key)

  const get = useCallback(async (): Promise<ApiResult<T>> => {
    if (!endpoint) return { success: false, error: 'Missing API endpoint' }
    setRequested(endpoint)
    void mutate()
    try {
      // The same request that the hook sends to refresh what it shows, so it travels once.
      return { success: true, data: await settledSoon(getJson<T>(endpoint)) }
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

/** Going to another screen and coming straight back does not ask for everything again. */
const RECENT_MS = 5000
const NOTHING = Object.freeze({})

/** Loads one part. Without permission for it, the other parts are shown all the same. */
async function loadPart({ endpoint, options }: ParallelRequest): Promise<unknown> {
  if (options?.method && options.method !== 'GET') return sendJson(endpoint, options)
  try {
    return await getJson(endpoint)
  } catch (error) {
    if (error instanceof ApiError && !error.passing) return NOTHING
    throw error
  }
}

const sameParts = (left: ParallelRequest[], right: ParallelRequest[]) =>
  left.map((part) => part.endpoint).join() === right.map((part) => part.endpoint).join()

/**
 * Loads several addresses together, for screens that keep the result in their own state.
 *
 * What was loaded before is delivered at once and checked afterwards. When the check finds something
 * new, fetchAll changes, and the screens that load with it do it again, this time without waiting.
 */
export function useParallelApi() {
  const t = useTranslations()
  const [loading, setLoading] = useState(false)
  const [round, setRound] = useState(0)
  const latest = useRef<{ parts: ParallelRequest[]; values?: unknown[] }>({ parts: [] })

  const check = useCallback(async () => {
    const shown = latest.current
    if (!shown.values) return
    try {
      const values = await Promise.all(shown.parts.map(loadPart))
      const isNew = values.length !== shown.values.length || values.some((value, i) => value !== shown.values?.[i])
      if (isNew && shown === latest.current) setRound((count) => count + 1)
    } catch (error) {
      noticeLoadFailure(error, t)
    }
  }, [t])
  useRefresher(check)

  const fetchAll = useCallback(
    async <T extends any[]>(parts: ParallelRequest[]): Promise<T> => {
      const call: typeof latest.current = { parts }
      latest.current = call

      const known = parts.map((part) => knownAnswer(part.endpoint))
      if (known.every((answer) => answer !== undefined)) {
        call.values = known.map((answer) => answer?.body)
        if (known.some((answer) => answer && Date.now() - answer.at > RECENT_MS)) void check()
        return call.values as T
      }

      setLoading(true)
      try {
        call.values = await Promise.all(parts.map(loadPart))
        noticeLoaded()
      } catch (error) {
        call.values = []
        noticeLoadFailure(error, t)
        if (sameParts(latest.current.parts, parts)) throw new Error(requestErrorMessage(error, t))
      } finally {
        if (latest.current === call) setLoading(false)
      }
      // The screen has asked for something else meanwhile. This answer would replace the right one.
      if (!sameParts(latest.current.parts, parts)) return new Promise<T>(() => {})
      return call.values as T
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new round is what makes fetchAll change
    [check, round, t]
  )

  return { fetchAll, loading }
}
