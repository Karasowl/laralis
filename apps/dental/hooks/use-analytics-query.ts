'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useToast } from '@/hooks/use-toast'

const REFRESH_INTERVAL_MS = 5 * 60 * 1000

/**
 * Refreshes the numbers every five minutes while the page is visible. Every card of the
 * dashboard uses it, because refreshing only some of them leaves two different incomes
 * of the same month on the screen.
 */
export function useBackgroundRefresh(refresh: () => unknown, enabled: boolean) {
  const latest = useRef(refresh)
  latest.current = refresh

  useEffect(() => {
    if (!enabled) return
    const interval = setInterval(() => {
      if (document.visibilityState !== 'hidden') latest.current()
    }, REFRESH_INTERVAL_MS)
    return () => clearInterval(interval)
  }, [enabled])
}

interface QueryState<T> {
  data: T | null
  loading: boolean
  error: string | null
}

/**
 * Reads the numbers of an analytics route. Only the last request may write: a slow
 * answer of the previous dates must not replace the numbers of the selected ones.
 */
export function useAnalyticsQuery<T>(endpoint: string | null, autoFetch = true) {
  const [state, setState] = useState<QueryState<T>>({ data: null, loading: false, error: null })
  const lastRequest = useRef(0)
  // A refresh must not replace the answer that the person is waiting for
  const waiting = useRef(false)
  const { toast } = useToast()
  const t = useTranslations('common')
  const notify = useRef<(message: string) => void>(() => {})
  notify.current = message => toast({ title: t('error'), description: message, variant: 'destructive' })

  const load = useCallback(async ({ background = false } = {}) => {
    if (background && waiting.current) return
    const request = ++lastRequest.current
    waiting.current = !background && Boolean(endpoint)
    if (!endpoint) {
      setState({ data: null, loading: false, error: null })
      return
    }
    if (!background) setState(prev => ({ ...prev, loading: true, error: null }))

    try {
      const response = await fetch(endpoint, { credentials: 'include' })
      const payload = await response.json().catch(() => null)
      if (request !== lastRequest.current) return
      if (!response.ok) throw new Error(payload?.error || payload?.message || `HTTP ${response.status}`)
      waiting.current = false
      setState({ data: payload as T, loading: false, error: null })
    } catch (error) {
      // When a refresh fails, what is on screen is still true
      if (request !== lastRequest.current || background) return
      waiting.current = false
      const message = error instanceof Error ? error.message : 'Unknown error'
      setState({ data: null, loading: false, error: message })
      notify.current(message)
    }
  }, [endpoint])

  useEffect(() => {
    if (autoFetch) void load()
  }, [autoFetch, load])

  useBackgroundRefresh(() => load({ background: true }), autoFetch && Boolean(endpoint))

  return { ...state, refetch: load }
}
