import { useEffect, useRef } from 'react'

/** Lets an answer that arrives late know whether the screen or the window that asked for it is still open. */
export function useOnScreen() {
  const onScreen = useRef(true)

  useEffect(() => {
    onScreen.current = true
    return () => {
      onScreen.current = false
    }
  }, [])

  return onScreen
}
