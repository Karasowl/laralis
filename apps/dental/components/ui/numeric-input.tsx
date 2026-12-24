'use client'

import * as React from 'react'
import { Input } from '@/components/ui/input'

type Numeric = number | ''

/**
 * Going to another app takes the keyboard away from the window, not from the field. Without this, a number
 * half written such as "7." was selected again on the way back, and the next key erased it.
 */
export function useStayInField() {
  const stayed = React.useRef(false)
  return {
    onBlurCapture: (event: React.FocusEvent) => {
      stayed.current = event.target === document.activeElement
      if (stayed.current) event.stopPropagation()
    },
    onFocusCapture: (event: React.FocusEvent) => {
      if (stayed.current) event.stopPropagation()
      stayed.current = false
    },
  }
}

export interface NumericInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: Numeric
  onChange: (value: Numeric) => void
  min?: number
  max?: number
  step?: number | string
  selectOnFocus?: boolean
}

export function NumericInput({ value, onChange, min, max, step, selectOnFocus = true, ...rest }: NumericInputProps) {
  const stayInField = useStayInField()

  return (
    <Input
      {...stayInField}
      type="number"
      value={value === '' ? '' : value}
      min={min}
      max={max}
      step={step}
      onFocus={e => { if (selectOnFocus) try { e.currentTarget.select() } catch {} }}
      onChange={(e) => {
        const raw = e.target.value
        if (raw === '') { onChange(''); return }
        const n = Number(raw)
        if (Number.isNaN(n)) return
        let v = n
        if (typeof min === 'number') v = Math.max(min, v)
        if (typeof max === 'number') v = Math.min(max, v)
        onChange(v)
      }}
      {...rest}
    />
  )
}

