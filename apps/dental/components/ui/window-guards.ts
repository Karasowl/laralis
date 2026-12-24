'use client'

import * as React from 'react'

/** The menu that opened the window is about to disappear, so its button is what must get the focus back. */
function currentOpener() {
  const active = document.activeElement as HTMLElement | null
  const menuButtonId = active?.closest('[role="menu"]')?.getAttribute('aria-labelledby')
  return (menuButtonId && document.getElementById(menuButtonId)) || active
}

/**
 * Gives the focus back to what opened the window, without moving the page.
 * Radix only does it for windows that have their own Trigger, and most of ours are opened from state.
 */
export function useReturnFocus() {
  const opener = React.useRef<HTMLElement | null>(null)

  const rememberOpener = React.useCallback(() => {
    opener.current = currentOpener()
  }, [])

  const returnFocus = React.useCallback((event: Event) => {
    event.preventDefault()
    if (opener.current?.isConnected) opener.current.focus({ preventScroll: true })
  }, [])

  return { rememberOpener, returnFocus }
}

/** Knows if the person typed something inside a window. Portals opened from it do not count. */
export function useTypedInside<T extends HTMLElement>() {
  const typed = React.useRef(false)

  const onInput = React.useCallback((event: React.FormEvent<T>) => {
    if (event.currentTarget.contains(event.target as Node)) typed.current = true
  }, [])

  return { typed, onInput }
}

type OutsideEvent = CustomEvent<{ originalEvent: Event }>

/**
 * A tap outside does not close the window right after it opens, nor when there is something typed in it.
 * Other layers of the app (menus, nested windows) are never "outside".
 */
export function useOutsideGuard(typed: React.MutableRefObject<boolean>) {
  const openedAt = React.useRef(0)
  React.useEffect(() => {
    openedAt.current = Date.now()
  }, [])

  return React.useCallback((event: OutsideEvent) => {
    const target = (event.detail.originalEvent.target ?? event.target) as HTMLElement | null
    if (target?.closest?.('[data-allow-interact-outside]')) return
    if (typed.current || Date.now() - openedAt.current < 250) event.preventDefault()
  }, [typed])
}
