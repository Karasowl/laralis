'use client'

import type { MouseEvent } from 'react'
import { useTranslations } from 'next-intl'
import { ListNotUpdated } from '@/app/treatments/components/PickerField'
import { SelectWithCreate, type SelectOption } from '@/components/ui/select-with-create'

/** The patients to choose from, and how their list is doing */
export interface PatientList {
  options: SelectOption[]
  loading: boolean
  failed: boolean
  reload: () => void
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

  /** Somebody may have been registered from another computer, and the picker does not say when it opens */
  const readAgainOnOpen = ({ currentTarget, target }: MouseEvent<HTMLDivElement>) => {
    const closedPicker = (target as Element).closest('[aria-expanded="false"]')
    // What is touched in the list of options also comes through here, although it is painted somewhere else
    if (currentTarget.contains(closedPicker) && !patients.loading) patients.reload()
  }

  return (
    <div
      role="group"
      onClick={readAgainOnOpen}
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
          <ListNotUpdated message={t('prescriptions.errors.patients_not_loaded')} onRetry={patients.reload} />
        )}
      </div>
    </div>
  )
}
