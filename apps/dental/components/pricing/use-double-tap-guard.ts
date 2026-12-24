import { useEffect, useRef, type MouseEvent } from 'react'

/** Nobody reads something new and answers it in less */
const DOUBLE_TAP_MS = 500

/**
 * A button may appear right where another one was tapped, and a double tap would press both.
 * Goes in `onClickCapture` of what contains the new button, and starts to count again when `shown` changes.
 */
export function useDoubleTapGuard(shown?: string | number) {
  const shownAt = useRef(0)
  useEffect(() => {
    shownAt.current = Date.now()
  }, [shown])

  return (event: MouseEvent) => {
    // A key press has no detail, and it cannot reach the new button by accident
    if (event.detail === 0 || Date.now() - shownAt.current >= DOUBLE_TAP_MS) return
    event.preventDefault()
    event.stopPropagation()
  }
}
