'use client'

import { useEffect, useRef, type HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

/** An option disappears with its menu, so the one that stays is the button of the menu. */
function openerOf(focused: Element | null): HTMLElement | null {
  const menu = focused?.closest('[role="menu"]')
  return menu ? document.getElementById(menu.getAttribute('aria-labelledby') ?? '') : (focused as HTMLElement | null)
}

/** Takes the keyboard into the dialog, because the shared one leaves it on the page behind, and gives it back after. */
export function FocusedContent({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const box = useRef<HTMLDivElement>(null)
  /** The field where the person was when they went to another app or tab */
  const leftOn = useRef<EventTarget | null>(null)

  useEffect(() => {
    const opener = openerOf(document.activeElement)
    // The dialog only defends a focus that arrives once it is open, and the menu asks for it back when it closes
    const timer = setTimeout(() => box.current?.focus({ preventScroll: true }))
    return () => {
      clearTimeout(timer)
      opener?.focus({ preventScroll: true })
    }
  }, [])

  // Dark mode draws the edge of whatever has the focus, and this is not a control.
  // It also gives the fields an edge of nearly the color of the dialog, so here they take the one of the other lines.
  // The margin keeps in view what a field explains below it when the dialog scrolls to that field.
  return (
    <div
      ref={box}
      tabIndex={-1}
      className={cn('!outline-none dark:[--input:var(--border)] [&_input]:scroll-mb-12', className)}
      onBlurCapture={({ target }) => {
        leftOn.current = target === document.activeElement ? target : null
      }}
      onFocusCapture={(event) => {
        // A number field selects itself when it gets the keyboard. After coming back, the next key would erase it.
        if (event.target === leftOn.current) event.stopPropagation()
        leftOn.current = null
      }}
      {...rest}
    />
  )
}
