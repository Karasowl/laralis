'use client'

import * as React from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

interface AffixedNumberProps {
  id: string
  label: string
  affix: '$' | '%'
  value: string
  onChange: (value: string) => void
  inputRef?: React.Ref<HTMLInputElement>
  /** It can be read but not changed. Unlike a disabled one it keeps the keyboard */
  readOnly?: boolean
  error?: string
  children: React.ReactNode
}

/** An amount or a percentage with its sign inside the field, and what explains it below. */
export function AffixedNumber({ id, label, affix, value, onChange, inputRef, readOnly, error, children }: AffixedNumberProps) {
  return (
    <div>
      <Label htmlFor={id} className="text-sm font-medium mb-2 block">{label}</Label>
      <div className="relative">
        <Input
          ref={inputRef}
          id={id}
          type="number"
          inputMode="decimal"
          step="any"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onFocus={(event) => event.target.select()}
          readOnly={readOnly}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-help`}
          className={cn('h-11', affix === '$' ? 'pl-8' : 'pr-8', readOnly && 'bg-muted text-muted-foreground', error && 'border-destructive')}
        />
        <span aria-hidden className={cn('absolute top-3 text-sm text-muted-foreground', affix === '$' ? 'left-3' : 'right-3')}>{affix}</span>
      </div>
      <div id={`${id}-help`} className="mt-1 space-y-1 text-xs text-muted-foreground">
        {error ? <p className="text-sm text-destructive">{error}</p> : children}
      </div>
    </div>
  )
}
