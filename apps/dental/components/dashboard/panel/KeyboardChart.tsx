'use client'

import type { FocusEvent, MouseEvent, ReactElement } from 'react'
import { ResponsiveContainer } from 'recharts'

// A tap would focus the chart too, and that moves the bubble back to its first point
const leaveFocusToTheKeyboard = (event: MouseEvent) => event.preventDefault()

// The chart only knows how to hide its bubble when the mouse goes away
const hideBubble = (event: FocusEvent<HTMLDivElement>) => {
  const drawing = event.currentTarget.querySelector('.recharts-wrapper')
  drawing?.dispatchEvent(new window.MouseEvent('mouseout', { bubbles: true }))
}

/** For the charts with `accessibilityLayer`: the arrow keys go through them one point at a time. */
export function KeyboardChart({ children }: { children: ReactElement }) {
  return (
    // The bubble goes over the note that covers a chart without data
    <div
      className="h-full [&_.recharts-tooltip-wrapper]:z-10"
      onMouseDown={leaveFocusToTheKeyboard}
      onBlur={hideBubble}
    >
      <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
    </div>
  )
}
