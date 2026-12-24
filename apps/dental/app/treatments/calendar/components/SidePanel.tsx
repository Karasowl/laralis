'use client'

import type { ReactNode } from 'react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { useBackButton } from '../../components/window-helpers'

interface SidePanelProps {
  title: string
  description: string
  /** Comes up from below on a phone, and in from the side on a wide screen */
  isPhone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus?: (event: Event) => void
  children: ReactNode
}

/** A list over the calendar: the appointments of a day, or the requests that wait for an answer */
export function SidePanel({ title, description, isPhone, open, onOpenChange, onCloseAutoFocus, children }: SidePanelProps) {
  useBackButton(open)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isPhone ? 'bottom' : 'right'}
        className={cn('flex flex-col gap-0', isPhone ? 'h-[70vh] rounded-t-2xl' : 'w-[400px] sm:w-[450px]')}
        {...(onCloseAutoFocus && { onCloseAutoFocus })}
      >
        <SheetHeader className="border-b pb-4 pr-6 text-left">
          <SheetTitle className="first-letter:uppercase">{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>

        <div className="-mx-2 min-h-0 flex-1 space-y-3 overflow-y-auto px-2 py-4">{children}</div>
      </SheetContent>
    </Sheet>
  )
}
