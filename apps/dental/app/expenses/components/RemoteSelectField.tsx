'use client'

import { useRef, type ComponentProps } from 'react'
import { LoadFailedLine } from '@/components/pricing/LoadFailedLine'
import { SelectField } from '@/components/ui/form-field'
import { cn } from '@/lib/utils'

interface RemoteSelectFieldProps extends ComponentProps<typeof SelectField> {
  /** Only when its options could not be read, because an empty list looks like the clinic has none */
  onRetry?: () => void
  /** What could not be read, already translated */
  failedTitle?: string
}

/** A list with names of the clinic, as long as somebody wrote them, that says when they did not arrive. */
export function RemoteSelectField({ onRetry, failedTitle, className, ...field }: RemoteSelectFieldProps) {
  const box = useRef<HTMLDivElement>(null)

  // The button goes away with the notice, and the keyboard would go back to the start of the window
  const retry = () => {
    box.current?.querySelector<HTMLElement>('[role=combobox]')?.focus()
    onRetry?.()
  }

  return (
    <div ref={box} className="space-y-2">
      <SelectField
        {...field}
        // A long name takes more lines instead of being cut, because two of them may only differ at the end
        className={cn(
          'h-auto min-h-11 gap-2 text-left [overflow-wrap:anywhere] [&>span]:line-clamp-none [&>svg]:shrink-0',
          className
        )}
      />
      {onRetry && failedTitle && <LoadFailedLine title={failedTitle} onRetry={retry} />}
    </div>
  )
}
