'use client'

import { ReactNode, useEffect, useMemo } from 'react'
import { SWRConfig, mutate, type SWRConfiguration } from 'swr'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { clinicToName, followOpenedClinic, storedClinicId } from '@/contexts/active-clinic'
import { noticeSignedOut } from '@/contexts/open-window'
import {
  ApiError,
  RECENT_MS,
  SESSION_URL,
  expireAnswers,
  setOfflineMessage,
  watchApiRequests,
  watchConnection,
} from '@/lib/api/browser'
import { changeFinished, changeStarted, refreshScreen } from '@/lib/api/browser-cache'
import { forgetLoadFailures, noticeConnection, noticeLoaded, noticeLoadFailure } from '@/lib/api/notices'

interface SwrProviderProps {
  children: ReactNode
}

// Here and not in an effect, so it is ready before the first screen asks for something.
if (typeof window !== 'undefined') {
  watchApiRequests({
    onChanging: changeStarted,
    onChanged: changeFinished,
    onSignedOut: () => {
      noticeSignedOut()
      expireAnswers()
      void mutate(SESSION_URL, null, { revalidate: false })
    },
    activeClinicId: storedClinicId,
    clinicToName,
    onPosted: followOpenedClinic,
  })
}

const MAX_RETRIES = 3

/** What could not be loaded comes by itself when the server is well again: after 5, 10 and 20 seconds. */
const retryLater: SWRConfiguration['onErrorRetry'] = (error, _key, _config, revalidate, { retryCount }) => {
  if (!(error instanceof ApiError && error.passing) || retryCount > MAX_RETRIES) return
  setTimeout(() => revalidate({ retryCount }), 5000 * 2 ** (retryCount - 1))
}

/** How every screen loads, remembers and refreshes what it shows of /api. */
export function SwrProvider({ children }: SwrProviderProps) {
  const t = useTranslations()
  const pathname = usePathname()

  useEffect(() => forgetLoadFailures, [pathname])
  useEffect(() => {
    setOfflineMessage(t('connection.offline'))
    return watchConnection((isWaiting) => noticeConnection(isWaiting, t))
  }, [t])
  useRefreshAfterReconnecting()

  const config = useMemo<SWRConfiguration>(
    () => ({
      revalidateOnFocus: true,
      focusThrottleInterval: 5000,
      dedupingInterval: RECENT_MS,
      // Both are done here for every hook, also for those that do not use SWR.
      revalidateOnReconnect: false,
      onErrorRetry: retryLater,
      // getJson returns the same object while the content is the same, so there is nothing to compare.
      compare: Object.is,
      onError: (error, url) => noticeLoadFailure(url, error, t),
      onSuccess: (_, url) => noticeLoaded(url),
    }),
    [t]
  )

  return <SWRConfig value={config}>{children}</SWRConfig>
}

/**
 * When the connection is back, what is on screen may be old. A window that is not in use waits until
 * it is, because the cookie of the active clinic belongs to the one in use.
 */
function useRefreshAfterReconnecting() {
  useEffect(() => {
    let isPending = false
    const refresh = () => {
      isPending = !document.hasFocus()
      if (!isPending) refreshScreen()
    }
    const onOnline = () => {
      expireAnswers()
      refresh()
    }
    const onFocus = () => {
      if (isPending) refresh()
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('focus', onFocus)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('focus', onFocus)
    }
  }, [])
}
