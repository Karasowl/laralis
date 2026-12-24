'use client'

import { useCallback, useSyncExternalStore } from 'react'

const noSubscription = () => () => {}

/** False in the first HTML and while the page wakes up, true from then on, also right after moving to another page. */
export function useMounted() {
  return useSyncExternalStore(noSubscription, () => true, () => false)
}

const COLLAPSED_KEY = 'sidebar-collapsed'
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === 'true'
  } catch {
    return false
  }
}

/** Every page has its own frame, so the choice is read before painting instead of after, and the menu does not jump. */
export function useSidebarCollapsed() {
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false)

  const setCollapsed = useCallback((next: boolean) => {
    try {
      localStorage.setItem(COLLAPSED_KEY, String(next))
    } catch {}
    listeners.forEach((listener) => listener())
  }, [])

  return [collapsed, setCollapsed] as const
}
