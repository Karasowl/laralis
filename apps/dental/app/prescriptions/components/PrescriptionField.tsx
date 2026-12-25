'use client'

import type { UseFormRegisterReturn } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

interface PrescriptionFieldProps {
  label: string
  registration: UseFormRegisterReturn
  error?: string
  /** Something to look at again, which can be saved all the same */
  warning?: string
  hint?: string
  placeholder?: string
  type?: 'text' | 'date'
  required?: boolean
  multiline?: boolean
  /** Smaller label, for the many fields of a medication */
  compact?: boolean
  className?: string
}

export function PrescriptionField({
  label,
  registration,
  error,
  warning,
  hint,
  placeholder,
  type = 'text',
  required = false,
  multiline = false,
  compact = false,
  className,
}: PrescriptionFieldProps) {
  const id = `prescription-${registration.name}`
  const help = error ?? warning ?? hint
  const helpColor = error ? 'text-destructive' : warning ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'
  const shared = {
    id,
    placeholder,
    'aria-required': required,
    'aria-invalid': Boolean(error),
    'aria-describedby': help ? `${id}-help` : undefined,
    ...registration,
  }

  return (
    <div className={cn(compact ? 'space-y-1' : 'space-y-2', className)}>
      <Label htmlFor={id} className={cn(compact && 'text-xs')}>
        {label}
        {required && <span className="ml-1 text-destructive" aria-hidden="true">*</span>}
      </Label>
      {multiline ? <Textarea rows={3} {...shared} /> : <Input type={type} {...shared} />}
      {help && (
        <p id={`${id}-help`} role={warning ? 'status' : undefined} className={cn(compact ? 'text-xs' : 'text-sm', helpColor)}>
          {help}
        </p>
      )}
    </div>
  )
}
