'use client'

import * as React from 'react'
import { Input, type InputProps } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

interface WizardFieldProps extends InputProps {
  label: string
  error?: string
}

/** Label, input and error of one field of the wizard. It works with register() of react-hook-form. */
export const WizardField = React.forwardRef<HTMLInputElement, WizardFieldProps>(
  ({ label, error, className, ...input }, ref) => {
    const id = React.useId()
    return (
      <div className="grid gap-2 content-start">
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          ref={ref}
          className={cn('border-border', error && 'border-destructive', className)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          {...input}
        />
        {error && <p id={`${id}-error`} className="text-sm text-destructive">{error}</p>}
      </div>
    )
  }
)
WizardField.displayName = 'WizardField'
