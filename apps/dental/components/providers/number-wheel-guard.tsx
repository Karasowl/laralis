'use client'

import { useEffect } from 'react'

function ignoreWheel({ target }: WheelEvent) {
  if (!(target instanceof HTMLInputElement) || target.type !== 'number') return
  if (target.readOnly || document.activeElement !== target) return
  // A read-only field ignores the wheel, and the page goes on moving
  target.readOnly = true
  requestAnimationFrame(() => {
    target.readOnly = false
  })
}

/**
 * Moving the page with the mouse wheel over a number changed it: a price of 100.00 became 99.99 and
 * nobody noticed. It lives in one place because not every price field uses the shared input.
 */
export function NumberWheelGuard() {
  useEffect(() => {
    document.addEventListener('wheel', ignoreWheel, { passive: true, capture: true })
    return () => document.removeEventListener('wheel', ignoreWheel, { capture: true })
  }, [])

  return null
}
