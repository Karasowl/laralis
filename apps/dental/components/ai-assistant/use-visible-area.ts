'use client'

import { useEffect, useState, type CSSProperties } from 'react'

/** Below this height there is only room for the conversation and one line to write */
const COMPACT_HEIGHT = 520
/** Below this height the large microphone leaves no room for the answers */
const SHORT_HEIGHT = 700

/**
 * The part of the window that can be seen. On phones the keyboard covers the page without making
 * it smaller, so a window pinned to the bottom would hide behind it.
 */
export function useVisibleArea(): { style: CSSProperties; compact: boolean; short: boolean } {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null)

  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => {
      // Zooming in also makes it smaller, and there the window must stay as it is
      if (viewport.scale > 1.01) return
      setArea({ top: Math.max(0, viewport.offsetTop), height: viewport.height })
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [])

  return {
    style: {
      '--area-top': area ? `${area.top}px` : '0px',
      '--area-height': area ? `${area.height}px` : '100dvh',
    } as CSSProperties,
    compact: area !== null && area.height < COMPACT_HEIGHT,
    short: area !== null && area.height < SHORT_HEIGHT,
  }
}
