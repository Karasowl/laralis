import { useEffect, useRef, useState } from 'react'

/**
 * True until the first load ends. The hooks of the panel turn `loading` on again
 * every five minutes, and that must not replace the numbers with a skeleton.
 */
export function useInitialLoading(loading: boolean): boolean {
  const [loaded, setLoaded] = useState(false)
  const wasLoading = useRef(false)

  useEffect(() => {
    if (loading) wasLoading.current = true
    else if (wasLoading.current) setLoaded(true)
  }, [loading])

  return !loaded
}
