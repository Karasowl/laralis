'use client'

import { useEffect, useRef } from 'react'

const PLACE = 'listPlace'
/** What the rows may take to be drawn once their data is there */
const DRAWN_MS = 1000

/**
 * Going back to a list returns the person to the row they left from. The browser tries on its own
 * before the rows are there, and stays where the page ended at that moment. The place is kept in the
 * entry of the history, so the same list opened from the menu starts at the top.
 */
export function KeepPlace({ ready }: { ready: boolean }) {
  const arrived = useRef(false)

  useEffect(() => {
    const remember = () =>
      window.history.replaceState({ ...window.history.state, [PLACE]: Math.round(window.scrollY) }, '')

    // Before the link that was clicked opens the other page
    window.addEventListener('click', remember, { capture: true })
    window.addEventListener('pagehide', remember)
    return () => {
      window.removeEventListener('click', remember, { capture: true })
      window.removeEventListener('pagehide', remember)
    }
  }, [])

  useEffect(() => {
    if (!ready || arrived.current) return

    const place = window.history.state?.[PLACE]
    const start = performance.now()
    let pageHeight = 0
    let frame = 0
    // On a phone the cards are drawn one step after the table, and until then the page is too short
    const goBack = () => {
      const { scrollHeight } = document.documentElement
      if (scrollHeight !== pageHeight) window.scrollTo({ top: place, behavior: 'instant' })
      pageHeight = scrollHeight
      arrived.current = window.scrollY >= place - 1 || performance.now() - start > DRAWN_MS
      if (!arrived.current) frame = requestAnimationFrame(goBack)
    }

    if (typeof place === 'number') goBack()
    else arrived.current = true
    return () => cancelAnimationFrame(frame)
  }, [ready])

  return null
}
