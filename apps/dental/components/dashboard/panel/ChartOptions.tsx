'use client'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface ChartOptionsProps<T extends string> {
  /** What the buttons choose, for who cannot see them together. */
  label: string
  options: Array<{ value: T; label: string }>
  value: T
  onChange: (value: T) => void
  /** Columns on narrow screens. */
  className: string
}

/** Buttons in the header of a chart that change what it draws. */
export function ChartOptions<T extends string>({ label, options, value, onChange, className }: ChartOptionsProps<T>) {
  return (
    <div className={cn('grid gap-1 lg:flex', className)} role="group" aria-label={label}>
      {options.map((option) => (
        <Button
          key={option.value}
          variant={option.value === value ? 'default' : 'outline'}
          size="sm"
          onClick={() => onChange(option.value)}
          aria-pressed={option.value === value}
          className={cn('h-11 px-1 text-xs sm:px-2 [@media(pointer:fine)]:h-8', option.value === value && 'font-semibold')}
        >
          {option.label}
        </Button>
      ))}
    </div>
  )
}
