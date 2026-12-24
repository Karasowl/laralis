'use client'

import * as React from 'react'

const CLOSE_AFTER_PX = 90

interface SheetHandleProps {
  sheetRef: React.RefObject<HTMLElement>
  onClose: () => void
}

/** The bar on top of the windows on a phone. Dragging it down closes the window, as it suggests. */
export function SheetHandle({ sheetRef, onClose }: SheetHandleProps) {
  const startY = React.useRef<number | null>(null)

  const move = (distance: number, animated: boolean) => {
    const sheet = sheetRef.current
    if (!sheet) return
    sheet.style.transition = animated ? 'transform 200ms ease-out' : 'none'
    sheet.style.transform = distance > 0 ? `translateY(${distance}px)` : ''
  }

  const distanceOf = (event: React.PointerEvent) => event.clientY - (startY.current ?? event.clientY)

  return (
    <div
      aria-hidden="true"
      className="flex h-6 w-full flex-shrink-0 cursor-grab touch-none items-center justify-center sm:hidden"
      onPointerDown={(event) => {
        startY.current = event.clientY
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (startY.current !== null) move(distanceOf(event), false)
      }}
      onPointerUp={(event) => {
        const distance = distanceOf(event)
        startY.current = null
        if (distance > CLOSE_AFTER_PX) onClose()
        // Also when it closes: a window with unsaved changes asks first and has to go back to its place.
        move(0, true)
      }}
      onPointerCancel={() => {
        startY.current = null
        move(0, true)
      }}
    >
      <div className="h-1 w-12 rounded-full bg-muted-foreground/30" />
    </div>
  )
}
