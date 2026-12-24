import type { ReactNode } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

interface BreakdownPopoverProps {
  title: string
  /** What the amount is, for a screen reader, when the title names another one */
  label?: string
  /** The amount of the button */
  amount: string
  align: 'start' | 'end'
  className?: string
  trigger: ReactNode
  children: ReactNode
}

/** An amount of the list that opens where it comes from. */
export function BreakdownPopover({ title, label = title, amount, align, className, trigger, children }: BreakdownPopoverProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${label}: ${amount}`}
          // The padding is there for the finger, the margin takes back the room it uses
          className={cn('flex cursor-pointer rounded-sm py-2 -my-2 transition-colors', className)}
        >
          {trigger}
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={title}
        // On a short screen it takes the room there is and scrolls
        className="max-h-[var(--radix-popover-content-available-height)] w-[calc(100vw-2rem)] max-w-sm overflow-y-auto p-3 sm:w-80 sm:p-4"
        side="bottom"
        align={align}
        collisionPadding={16}
      >
        <div className="space-y-2 sm:space-y-3 text-sm">
          <div className="font-semibold border-b pb-2 sm:text-base">{title}</div>
          <div className="space-y-2.5">{children}</div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

interface BreakdownLineProps {
  label: string
  value: string
  className?: string
  valueClassName?: string
}

export function BreakdownLine({ label, value, className, valueClassName }: BreakdownLineProps) {
  return (
    <div className={cn('flex justify-between gap-4', className)}>
      <span className="text-muted-foreground font-medium">{label}:</span>
      <span className={cn('font-semibold text-right', valueClassName)}>{value}</span>
    </div>
  )
}
