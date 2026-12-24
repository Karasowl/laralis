'use client'

import { useRef, type ComponentProps } from 'react'
import { LoadFailedLine } from '@/components/pricing/LoadFailedLine'
import { SelectField } from '@/components/ui/form-field'

interface RemoteSelectFieldProps extends ComponentProps<typeof SelectField> {
  /** Only when its options could not be read, because an empty list looks like the clinic has none */
  onRetry?: () => void
  /** What could not be read, already translated */
  failedTitle: string
}

/** A list with options of the server, that says when they did not arrive. */
export function RemoteSelectField({ onRetry, failedTitle, ...field }: RemoteSelectFieldProps) {
  const box = useRef<HTMLDivElement>(null)

  // The button goes away with the notice, and the keyboard would go back to the start of the window
  const retry = () => {
    box.current?.querySelector<HTMLElement>('[role=combobox]')?.focus()
    onRetry?.()
  }

  return (
    <div ref={box} className="space-y-2">
      <SelectField {...field} />
      {onRetry && <LoadFailedLine title={failedTitle} onRetry={retry} />}
    </div>
  )
}
