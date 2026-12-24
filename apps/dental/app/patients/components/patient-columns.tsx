'use client'

import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { CreditCard, Eye, FileText } from 'lucide-react'
import { ActionDropdown, createDeleteAction, createEditAction } from '@/components/ui/ActionDropdown'
import { Badge } from '@/components/ui/badge'
import type { Column } from '@/components/ui/DataTable'
import type { ListedPatient } from '@/hooks/use-patients'
import { formatCurrency } from '@/lib/money'
import { usePatientDate } from '../use-patient-date'
import { ContactLinks } from './ContactLinks'
import { PatientOriginBadge } from './PatientOriginBadge'

/** Each one is missing when this person may not do it */
interface PatientActions {
  onView: (patient: ListedPatient) => void
  onViewTreatments?: (patient: ListedPatient) => void
  onEdit?: (patient: ListedPatient) => void
  onDelete?: (patient: ListedPatient) => void
}

/** Less side space than the shared table, so a laptop shows every column at once */
const CELL = 'lg:px-3'

export function usePatientColumns({ onView, onViewTreatments, onEdit, onDelete }: PatientActions) {
  const t = useTranslations()
  const formatDay = usePatientDate()

  return useMemo(() => {
    const name: Column<ListedPatient> = {
      key: 'name',
      label: t('fields.name'),
      className: CELL,
      render: (_value, patient) => (
        <div className="[overflow-wrap:anywhere] md:min-w-[120px]">
          <span className="mr-2 font-medium lg:text-base">
            {`${patient.first_name} ${patient.last_name ?? ''}`.trim()}
          </span>
          <DebtBadge patient={patient} />
          {patient.email && (
            <p className="hidden text-xs text-muted-foreground xl:block">{patient.email}</p>
          )}
        </div>
      ),
    }

    const contact: Column<ListedPatient> = {
      key: 'contact',
      label: t('fields.contact'),
      className: CELL,
      render: (_value, patient) => <ContactLinks patient={patient} />,
    }

    // Nothing at all for who may not see treatments: a zero would say that there are none
    const treatments: Column<ListedPatient> = {
      key: 'treatments',
      label: t('treatments.title'),
      className: `${CELL} hidden lg:table-cell`,
      render: (_value, { activity }) => activity === undefined ? null : (activity?.treatments ?? 0),
    }

    const spent: Column<ListedPatient> = {
      key: 'spent',
      label: t('patients.activity.spent'),
      className: `${CELL} text-right`,
      render: (_value, { activity }) => activity === undefined ? null : (
        <span className="whitespace-nowrap">{formatCurrency(activity?.spent_cents ?? 0)}</span>
      ),
    }

    const dates: Column<ListedPatient> = {
      key: 'dates',
      label: t('fields.dates'),
      className: `${CELL} hidden xl:table-cell`,
      render: (_value, patient) => (
        <div className="space-y-1 whitespace-nowrap text-xs">
          {([
            ['fields.first_visit', formatDay(patient.first_visit_date, 'short')],
            ['fields.birth_date', formatDay(patient.birth_date, 'short')],
          ] as const).map(([label, day]) => day && (
            <p key={label}>
              <span className="text-muted-foreground">{t(label)}:</span> <span>{day}</span>
            </p>
          ))}
        </div>
      ),
    }

    const origin: Column<ListedPatient> = {
      key: 'origin',
      label: t('fields.source'),
      className: `${CELL} hidden lg:table-cell`,
      render: (_value, patient) => <PatientOriginBadge patient={patient} />,
    }

    const actions: Column<ListedPatient> = {
      key: 'actions',
      label: t('common.actions'),
      className: `${CELL} text-right`,
      render: (_value, patient) => (
        <div className="flex justify-end">
          <ActionDropdown
            triggerLabel={t('common.actions')}
            actions={[
              { label: t('patients.patient_details'), icon: <Eye className="h-4 w-4" />, onClick: () => onView(patient) },
              ...(onViewTreatments ? [{
                label: t('patients.treatment_history'),
                icon: <FileText className="h-4 w-4" />,
                onClick: () => onViewTreatments(patient),
              }] : []),
              ...(onEdit ? [createEditAction(() => onEdit(patient), t('common.edit'))] : []),
              ...(onDelete ? [createDeleteAction(() => onDelete(patient), t('common.delete'))] : []),
            ]}
          />
        </div>
      ),
    }

    const phone: Column<ListedPatient> = {
      key: 'phone',
      label: t('fields.phone'),
      render: (_value, patient) => patient.phone ? (
        <div className="flex items-center justify-end gap-1">
          <span className="[overflow-wrap:anywhere]">{patient.phone}</span>
          <ContactLinks patient={patient} />
        </div>
      ) : (
        <span className="text-muted-foreground">{t('patients.no_phone')}</span>
      ),
    }

    const activity: Column<ListedPatient> = {
      key: 'activity',
      label: t('patients.fields.activity'),
      render: (_value, { activity }) => activity === undefined ? null : (
        <div className="flex flex-wrap items-center justify-end gap-x-3">
          <span className="text-muted-foreground">
            {`${activity?.treatments ?? 0} ${t('patients.activity.treatments')}`}
          </span>
          <span className="font-medium">{formatCurrency(activity?.spent_cents ?? 0)}</span>
        </div>
      ),
    }

    return {
      columns: [name, contact, treatments, spent, dates, origin, actions],
      mobileColumns: [name, phone, origin, activity, actions],
    }
  }, [formatDay, onDelete, onEdit, onView, onViewTreatments, t])
}

function DebtBadge({ patient }: { patient: ListedPatient }) {
  const t = useTranslations('treatments')
  const balanceCents = patient.activity?.balance_cents ?? 0
  if (balanceCents <= 0) return null

  return (
    <Badge variant="warning" className="gap-1 whitespace-nowrap px-1.5 py-0.5 text-xs">
      <CreditCard className="h-3 w-3" />
      <span className="sr-only">{t('pendingBalance.label')}: </span>
      <span>{formatCurrency(balanceCents)}</span>
    </Badge>
  )
}
