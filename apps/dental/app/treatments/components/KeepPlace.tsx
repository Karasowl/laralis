'use client'

import { useEffect, useRef } from 'react'

const PLACE = 'listPlace'
/** Long enough for a scroll to be over */
const SETTLED_MS = 150

/**
 * Going back to a list returns the person to the row they left from. The browser tries on its own
 * before the rows are there, and stays where the page ended at that moment. The place is kept in the
 * entry of the history, so the same list opened from the menu starts at the top.
 */
export function KeepPlace({ ready }: { ready: boolean }) {
  const arrived = useRef(false)

  useEffect(() => {
    if (!ready) return

    if (!arrived.current) {
      arrived.current = true
      const place = window.history.state?.[PLACE]
      if (typeof place === 'number') window.scrollTo({ top: place, behavior: 'instant' })
    }

    let timer: ReturnType<typeof setTimeout>
    const remember = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        window.history.replaceState({ ...window.history.state, [PLACE]: Math.round(window.scrollY) }, '')
      }, SETTLED_MS)
    }
    window.addEventListener('scroll', remember, { passive: true })
    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', remember)
    }
  }, [ready])

  return null
}
