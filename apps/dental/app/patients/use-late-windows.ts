'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

/** Before this it is not a wait, and saying it would only blink */
const SHORT_WAIT_MS = 300

export interface WindowsState {
  isListShown: boolean
  /** Somebody touched what opens one of them */
  isAsked: boolean
  /** The one that was asked for is not coming */
  onFail: () => void
}

/**
 * The windows that a list opens. Their code comes once the list is on screen, so nobody waits for it to
 * see the list, or before if somebody asks for one. `download` imports them by hand: with `next/dynamic`,
 * one that fails to load without internet would take the whole app down.
 */
export function useLateWindows<Windows>(
  download: () => Promise<Windows>,
  { isListShown, isAsked, onFail }: WindowsState
): Windows | null {
  const t = useTranslations('common')
  const [windows, setWindows] = useState<Windows | null>(null)
  const isNeeded = windows === null && (isListShown || isAsked)

  useEffect(() => {
    if (!isNeeded) return
    let isWaiting = true
    let notice: string | number | undefined
    const longWait = isAsked ? setTimeout(() => { notice = toast.loading(t('loading')) }, SHORT_WAIT_MS) : undefined

    download().then(
      (arrived) => { if (isWaiting) setWindows(() => arrived) },
      () => {
        if (!isWaiting || !isAsked) return
        toast.error(t('couldNotLoad'))
        onFail()
      }
    )

    return () => {
      isWaiting = false
      clearTimeout(longWait)
      if (notice !== undefined) toast.dismiss(notice)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNeeded, isAsked])

  return windows
}
