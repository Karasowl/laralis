'use client'

import { useRef, useState, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { usePanelCurrency } from './PanelCurrency'

interface HelpTipProps {
  /** What the button explains, read aloud by screen readers. */
  label: string
  children: ReactNode
  /** Visible part of the button. An info icon by default. */
  trigger?: ReactNode
  className?: string
}

/**
 * Help text that opens with a tap, the keyboard or the mouse over it. The
 * shared tooltip only answers to the mouse, so on a phone it never opened.
 */
export function HelpTip({ label, children, trigger, className }: HelpTipProps) {
  const [open, setOpen] = useState(false)
  const openedByMouse = useRef(false)

  const keepFocus = (event: Event) => {
    if (openedByMouse.current) event.preventDefault()
  }

  return (
    <Popover open={open} onOpenChange={(next) => { openedByMouse.current = false; setOpen(next) }}>
      <PopoverTrigger
        type="button"
        aria-label={label}
        className={cn(
          'relative inline-flex shrink-0 items-center rounded-full text-muted-foreground transition-colors hover:text-foreground',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          // The icon stays small, the area that answers to the finger is 44 px
          "after:absolute after:left-1/2 after:top-1/2 after:h-full after:min-h-11 after:w-full after:min-w-11 after:-translate-x-1/2 after:-translate-y-1/2",
          className
        )}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'mouse') return
          openedByMouse.current = true
          setOpen(true)
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse' && openedByMouse.current) setOpen(false)
        }}
        onClick={(event) => {
          // The mouse already opened it, its click must not close it
          if (openedByMouse.current) event.preventDefault()
        }}
      >
        {trigger ?? <Info className="h-4 w-4" aria-hidden="true" />}
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        sideOffset={8}
        collisionPadding={16}
        className="w-auto max-w-[min(20rem,calc(100vw-2rem))] p-3 text-left text-sm font-normal normal-case tracking-normal"
        aria-label={label}
        onOpenAutoFocus={keepFocus}
        onCloseAutoFocus={keepFocus}
      >
        {children}
      </PopoverContent>
    </Popover>
  )
}

export interface FormulaHelpData {
  formula: string
  values?: { label: string; amount: number; isCount?: boolean }[]
  explanation: string
}

/** Body of a HelpTip that explains where a number comes from. */
export function FormulaHelp({ formula, values = [], explanation }: FormulaHelpData) {
  const { format } = usePanelCurrency()

  return (
    <div className="space-y-2 text-xs text-muted-foreground">
      <p className="rounded bg-muted px-1.5 py-0.5 font-mono">{formula}</p>
      {values.length > 0 && (
        <dl className="space-y-1 border-t pt-2">
          {values.map((value) => (
            <div key={value.label} className="flex justify-between gap-4">
              <dt>{value.label}</dt>
              <dd className="font-medium tabular-nums text-foreground">
                {value.isCount ? value.amount : format(value.amount)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="border-t pt-2">{explanation}</p>
    </div>
  )
}
