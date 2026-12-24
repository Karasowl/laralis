'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** An option disappears with its menu, so the one that stays is the button of the menu. */
function openerOf(focused: Element | null): HTMLElement | null {
  const menu = focused?.closest('[role="menu"]')
  return menu ? document.getElementById(menu.getAttribute('aria-labelledby') ?? '') : (focused as HTMLElement | null)
}

interface FocusedContentProps {
  className?: string
  children: ReactNode
}

/** Takes the keyboard into the dialog, because the shared one leaves it on the page behind, and gives it back after. */
export function FocusedContent({ className, children }: FocusedContentProps) {
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const opener = openerOf(document.activeElement)
    // The dialog only defends a focus that arrives once it is open, and the menu asks for it back when it closes
    const timer = setTimeout(() => box.current?.focus({ preventScroll: true }))
    return () => {
      clearTimeout(timer)
      opener?.focus({ preventScroll: true })
    }
  }, [])

  // Dark mode draws the edge of whatever has the focus, and this is not a control
  return (
    <div ref={box} tabIndex={-1} className={cn('!outline-none', className)}>
      {children}
    </div>
  )
}
