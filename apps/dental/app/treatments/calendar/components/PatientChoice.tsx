'use client'

import { forwardRef, useId } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { TouchRadioGroup } from '@/components/ui/mobile-form-advanced'
import type { PatientOption } from '@/lib/calendar/pending-request'
import { formatDay } from '../calendar-dates'

/** The id of a record, null for a new one, and undefined until somebody chooses */
export type ChosenPatient = string | null | undefined

const NEW = 'new'

interface PatientChoiceProps {
  /** Who asked, as they wrote it */
  name: string
  patients: PatientOption[]
  value: ChosenPatient
  onChange: (value: string | null) => void
  /** They tried to confirm without choosing */
  isMissing: boolean
}

/** Which record the appointment goes to, when more than one answer is possible. The app suggests and a person chooses */
export const PatientChoice = forwardRef<HTMLFieldSetElement, PatientChoiceProps>(
  function PatientChoice({ name, patients, value, onChange, isMissing }, ref) {
    const t = useTranslations('treatments.calendar.requests.patient')
    const locale = useLocale()
    const descriptionId = useId()

    const describe = ({ phone, email, appointments, last_appointment }: PatientOption) => {
      const date = last_appointment && formatDay(last_appointment, locale, { day: 'numeric', month: 'long', year: 'numeric' })
      return [phone, email, t('history', { count: appointments, date: date ?? '' })].filter(Boolean).join('\n')
    }

    return (
      <fieldset ref={ref} aria-describedby={descriptionId} className="min-w-0 scroll-mt-4">
        <legend className="font-medium">{t('title')}</legend>
        <p id={descriptionId} className="mb-3 text-sm text-muted-foreground">{t('description', { count: patients.length })}</p>
        <div aria-live="polite">
          <TouchRadioGroup
            options={[
              ...patients.map((patient) => ({ value: patient.id, label: patient.name, description: describe(patient) })),
              { value: NEW, label: t('new'), description: t('newDetail', { name }) },
            ]}
            value={value === null ? NEW : value ?? ''}
            onChange={(next) => onChange(next === NEW ? null : next)}
            error={isMissing ? t('needed') : undefined}
            className="[&_p]:whitespace-pre-line [&_p]:[overflow-wrap:anywhere] [&_button>div>div:first-child]:shrink-0"
          />
        </div>
      </fieldset>
    )
  }
)
