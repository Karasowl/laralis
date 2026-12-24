import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { usePanelAccess } from './use-panel-access'

/** Where somebody who cannot see the money works. */
const TREATMENTS = '/treatments'

/** Nobody presses the logo so many times on the way */
const MAX_JUMPS = 10

// It lasts as long as the page: signing in loads it again, the menu does not
let isAppOpen = false

/** Signing in opens the app on the panel. Who comes to it later picked it in the menu. */
function opensTheApp(): boolean {
  if (isAppOpen) return false
  const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  return visit !== undefined && visit.type !== 'reload' && new URL(visit.name).pathname === '/'
}

/**
 * Whether the panel is on screen. Who cannot see the money starts in the treatments instead of on a
 * notice that says no. Those who can only read its marketing tab still open it from the menu.
 */
export function usePanelEntry({
  access,
  loading,
  failed,
  noClinics,
}: Pick<ReturnType<typeof usePanelAccess>, 'access' | 'loading' | 'failed' | 'noClinics'>): boolean {
  const router = useRouter()
  const [isEntry] = useState(opensTheApp)
  useEffect(() => { isAppOpen = true }, [])

  // The first time, the panel waits to know who it is for. Changing the clinic does not take it away
  const [isKnown, setIsKnown] = useState(!loading)
  if (!loading && !isKnown) setIsKnown(true)

  const isReady = !loading && !failed && !noClinics
  const leaves = isReady && !access.reports && access.treatments && (isEntry || !access.panel)

  // On a slow connection, pressing Panel, the logo or Back before the jump ends cancels it and leaves
  // this same page open, so it jumps again. It waits for that press, which may go to another screen
  const [isLeaving, startLeaving] = useTransition()
  const jumps = useRef(0)
  useEffect(() => {
    if (!leaves || isLeaving) return
    jumps.current += 1
    // The router keeps an answer that came back here and would give it without end. A full load asks again
    if (jumps.current > MAX_JUMPS) window.location.replace(TREATMENTS)
    else startLeaving(() => router.replace(TREATMENTS))
  }, [leaves, isLeaving, router])

  return isKnown && !leaves
}
