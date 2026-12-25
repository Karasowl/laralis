'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { FormSection } from '@/components/ui/form-field'
import type { ListedPatient } from '@/hooks/use-patients'
import { formatCurrency } from '@/lib/money'
import { usePatientCredit } from '@/lib/patients/use-patient-credit'
import { cn } from '@/lib/utils'
import { usePatientDate } from '../use-patient-date'
import { PatientCredit } from './PatientCredit'
import { PatientOriginBadge } from './PatientOriginBadge'

export function PatientDetails({ patient }: { patient: ListedPatient }) {
  const t = useTranslations()
  const formatDay = usePatientDate()
  const { activity } = patient
  const credit = usePatientCredit(activity === undefined ? null : patient.id)
  const { balance_cents: owedCents = 0, booked_cents: bookedCents = 0 } = activity ?? {}
  // Three figures fit in a row next to each other. Four would cut the amounts, so they go two by two
  const areFour = (owedCents > 0) !== (bookedCents > 0)
  const birthDate = formatDay(patient.birth_date)
  const firstVisit = formatDay(patient.first_visit_date)
  const place = [patient.city, patient.postal_code].filter(Boolean).join(' ')

  return (
    <div className="space-y-6">
      <div className="rounded-lg bg-muted p-4 [overflow-wrap:anywhere]">
        <h3 className="text-xl font-semibold">{`${patient.first_name} ${patient.last_name ?? ''}`.trim()}</h3>
        {patient.email && <p className="text-muted-foreground">{patient.email}</p>}
      </div>

      {activity !== undefined && (
        <div
          className={cn(
            'flex flex-wrap gap-4 [&>*]:grow [&>*]:basis-[calc(50%-1rem)]',
            !areFour && 'sm:[&>*]:basis-[calc(33%-1rem)]'
          )}
        >
          <Figure label={t('treatments.title')}>{activity?.treatments ?? 0}</Figure>
          <Figure label={t('patients.activity.spent')}>{formatCurrency(activity?.spent_cents ?? 0)}</Figure>
          <Figure label={t('patients.activity.paid')}>{formatCurrency(activity?.paid_cents ?? 0)}</Figure>
          {owedCents > 0 && (
            <Figure
              label={t('patients.activity.owes')}
              className="border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300"
            >
              {formatCurrency(owedCents)}
            </Figure>
          )}
          {bookedCents > 0 && (
            <Figure label={t('patients.activity.booked')}>{formatCurrency(bookedCents)}</Figure>
          )}
        </div>
      )}

      {activity !== undefined && <PatientCredit credit={credit} />}

      <div className="flex justify-end">
        <Button variant="outline" asChild>
          <Link href={`/treatments?patient_id=${patient.id}`}>{t('treatments.viewTreatments')}</Link>
        </Button>
      </div>

      {(patient.phone || patient.email || patient.address || place) && (
        <FormSection title={t('contact_information')}>
          <div className="grid gap-4 sm:grid-cols-2">
            {patient.phone && <Detail label={t('fields.phone')}>{patient.phone}</Detail>}
            {patient.email && <Detail label={t('fields.email')}>{patient.email}</Detail>}
            {(patient.address || place) && (
              <Detail label={t('fields.address')} className="sm:col-span-2">
                {patient.address && <span className="block">{patient.address}</span>}
                {place && <span className="block">{place}</span>}
              </Detail>
            )}
          </div>
        </FormSection>
      )}

      {(birthDate || firstVisit) && (
        <FormSection title={t('important_dates')}>
          <div className="grid gap-4 sm:grid-cols-2">
            {birthDate && <Detail label={t('fields.birth_date')}>{birthDate}</Detail>}
            {firstVisit && <Detail label={t('fields.first_visit_date')}>{firstVisit}</Detail>}
          </div>
        </FormSection>
      )}

      <FormSection title={t('patients.origin')}>
        <PatientOriginBadge patient={patient} />
      </FormSection>

      {patient.notes && (
        <FormSection title={t('fields.notes')}>
          <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{patient.notes}</p>
        </FormSection>
      )}
    </div>
  )
}

function Figure({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn('rounded-md bg-muted/40 p-3 text-center', className)}>
      <div className="text-xs opacity-80">{label}</div>
      <div className="text-lg font-semibold [overflow-wrap:anywhere]">{children}</div>
    </div>
  )
}

function Detail({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn('min-w-0 [overflow-wrap:anywhere]', className)}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="font-medium">{children}</p>
    </div>
  )
}
