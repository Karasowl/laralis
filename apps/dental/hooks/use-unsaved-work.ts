import { useEffect, useRef } from 'react'

const checks = new Set<() => boolean>()

/**
 * A screen, or a window that stays closed without forgetting, says that it holds something the person wrote
 * and has not saved. The header asks before changing the clinic, because the whole page loads again.
 */
export function useUnsavedWork(isUnsaved: boolean) {
  const latest = useRef(isUnsaved)
  latest.current = isUnsaved

  useEffect(() => {
    const check = () => latest.current
    checks.add(check)
    return () => {
      checks.delete(check)
    }
  }, [])
}

export const hasUnsavedWork = () => Array.from(checks).some((check) => check())
