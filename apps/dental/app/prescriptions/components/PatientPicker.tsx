'use client'

import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { SelectWithCreate, type SelectOption } from '@/components/ui/select-with-create'

/** The patients to choose from, and how their list is doing */
export interface PatientList {
  options: SelectOption[]
  loading: boolean
  failed: boolean
  onRetry: () => void
}

interface PatientPickerProps {
  id: string
  label: string
  patients: PatientList
  value: string
  onChange: (value: string) => void
  /** Goes before the patients, for a filter that can be left open */
  firstOption?: SelectOption
  error?: string
  required?: boolean
}

/** The picker has no label of its own, so the label names the group it lives in */
export function PatientPicker({
  id,
  label,
  patients,
  value,
  onChange,
  firstOption,
  error,
  required = false,
}: PatientPickerProps) {
  const t = useTranslations()
  const isWaiting = patients.loading && patients.options.length === 0

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-help`}
      data-invalid={error ? true : undefined}
      className="space-y-2"
    >
      <span id={`${id}-label`} className="text-sm font-medium leading-none">
        {label}
        {required && <span className="ml-1 text-destructive" aria-hidden="true">*</span>}
      </span>
      <SelectWithCreate
        value={value}
        onValueChange={onChange}
        options={firstOption ? [firstOption, ...patients.options] : patients.options}
        placeholder={isWaiting ? t('common.loading') : undefined}
        disabled={isWaiting}
        // A long name takes two lines instead of leaving the screen
        className="h-auto min-h-[44px] whitespace-normal px-3 text-left"
      />
      <div id={`${id}-help`} className="text-sm empty:hidden">
        {error && <p className="text-destructive">{error}</p>}
        {patients.failed && (
          <p role="alert" className="flex flex-wrap items-center gap-x-2 text-destructive">
            {t('prescriptions.errors.patients_not_loaded')}
            <Button type="button" variant="link" className="h-11 px-0" onClick={patients.onRetry}>
              {t('prescriptions.actions.retry')}
            </Button>
          </p>
        )}
      </div>
    </div>
  )
}
