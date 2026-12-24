import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import type { SelectOption } from '@/components/ui/select-with-create'
import { rememberWindow } from './window-helpers'

/** Taller than the shared default on the phone, where a finger needs 44 px */
export const FIELD_HEIGHT = 'h-11 sm:h-12'

/** A long name takes two lines instead of leaving the screen */
export const PICKER_CLASS = 'mt-1 h-auto min-h-[44px] whitespace-normal text-left sm:min-h-[48px]'

interface PickerFieldProps {
  id: string
  label: string
  required?: boolean
  error?: string
  children: ReactNode
}

/** The picker has no label of its own, so the label names the group it lives in */
export function PickerField({ id, label, required, error, children }: PickerFieldProps) {
  return (
    <div
      id={id}
      role="group"
      aria-labelledby={`${id}-label`}
      onFocusCapture={rememberWindow}
      onClickCapture={rememberWindow}
    >
      <p id={`${id}-label`} className="text-xs font-medium sm:text-sm">
        {label}
        {required && <span className="ml-1 text-destructive">*</span>}
      </p>
      {children}
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </div>
  )
}

/** Without it an empty list looks like there is nobody, and an old one like it has everybody */
export function ListNotUpdated({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useTranslations()

  return (
    <p role="alert" className="flex flex-wrap items-center gap-x-2 text-sm text-destructive">
      {message}
      <Button type="button" variant="link" className="h-11 px-0" onClick={onRetry}>
        {t('treatments.retry')}
      </Button>
    </p>
  )
}

/** The one already chosen is always in the list, even if it is no longer offered or the rest is on its way */
export function withCurrentOption(options: SelectOption[], current: SelectOption | undefined | null): SelectOption[] {
  return current && !options.some((option) => option.value === current.value) ? [current, ...options] : options
}

/** Takes the person to a field, once the messages that move everything below them are painted */
export function focusField(id: string) {
  requestAnimationFrame(() => {
    const element = document.getElementById(id)
    const control = element?.matches('div') ? element.querySelector('button') : element
    element?.scrollIntoView({ block: 'center' })
    control?.focus({ preventScroll: true })
  })
}
