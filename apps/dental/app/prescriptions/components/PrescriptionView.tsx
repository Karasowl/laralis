'use client'

import type { ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { shownStatus } from '@/app/api/prescriptions/prescription-rules'
import { FIT_SCREEN, useLastShown, useWindowFocus } from '@/app/treatments/components/window-helpers'
import { FormModal } from '@/components/ui/form-modal'
import { personName } from '@/lib/patients/patient-options'
import type { Prescription } from '@/lib/types'
import { canEditPrescription, formatDay, sortedMedications } from '../prescription-list'

interface PrescriptionViewProps {
  /** The one to read, or null while it is closed */
  prescription: Prescription | null
  onClose: () => void
  /** Missing when it is not allowed */
  onEdit?: (prescription: Prescription) => void
}

/**
 * Somebody else can correct it while it is being read. Each text is in one piece or in its own element,
 * or on a page translated by the browser the one of before would stay.
 */
export function PrescriptionView({ prescription, onClose, onEdit }: PrescriptionViewProps) {
  const t = useTranslations()
  const locale = useLocale()
  const shown = useLastShown(prescription)
  useWindowFocus(prescription !== null)
  if (!shown) return null

  const day = (value: string | undefined) => formatDay(value, locale) ?? t('common.notAvailable')

  return (
    <FormModal
      open={prescription !== null}
      onOpenChange={(open) => !open && onClose()}
      title={t('prescriptions.modal.view_title')}
      description={shown.prescription_number}
      showFooter={onEdit !== undefined && canEditPrescription(shown)}
      onSubmit={() => onEdit?.(shown)}
      cancelLabel={t('common.close')}
      submitLabel={t('common.edit')}
      maxWidth="lg"
      className={FIT_SCREEN}
    >
      <div className="space-y-4 [overflow-wrap:anywhere]">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Detail label={t('prescriptions.fields.patient')}>
            {personName(shown.patient) || t('common.notAvailable')}
          </Detail>
          <Detail label={t('prescriptions.fields.date')}>{day(shown.prescription_date)}</Detail>
          <Detail label={t('prescriptions.fields.prescriber')}>
            <span>{shown.prescriber_name}</span>
            {shown.prescriber_specialty && (
              <span className="block text-xs font-normal text-muted-foreground">{shown.prescriber_specialty}</span>
            )}
            {shown.prescriber_license && (
              <span className="block text-xs font-normal text-muted-foreground">
                {`${t('prescriptions.fields.license')}: ${shown.prescriber_license}`}
              </span>
            )}
          </Detail>
          <Detail label={t('prescriptions.fields.status')}>{t(`prescriptions.status.${shownStatus(shown)}`)}</Detail>
          {shown.valid_until && <Detail label={t('prescriptions.fields.valid_until')}>{day(shown.valid_until)}</Detail>}
        </div>

        {shown.diagnosis && <Detail label={t('prescriptions.fields.diagnosis')}>{shown.diagnosis}</Detail>}

        <div>
          <p className="mb-2 text-sm text-muted-foreground">{t('prescriptions.fields.medications')}</p>
          <div className="space-y-2">
            {sortedMedications(shown).map((item, index) => (
              <div key={item.id} className="rounded-lg bg-muted p-3">
                <p className="font-medium">
                  {`${index + 1}. ${[item.medication_name, item.medication_strength, item.medication_form].filter(Boolean).join(' ')}`}
                </p>
                <p className="text-sm">{[item.dosage, item.frequency, item.duration].filter(Boolean).join(' - ')}</p>
                {item.quantity && <p className="text-sm">{`${t('prescriptions.fields.quantity')}: ${item.quantity}`}</p>}
                {item.instructions && <p className="mt-1 text-sm italic text-muted-foreground">{item.instructions}</p>}
              </div>
            ))}
          </div>
        </div>

        {shown.notes && <Detail label={t('prescriptions.fields.notes')}>{shown.notes}</Detail>}
        {shown.pharmacy_notes && (
          <Detail label={t('prescriptions.fields.pharmacy_notes')}>{shown.pharmacy_notes}</Detail>
        )}
      </div>
    </FormModal>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="whitespace-pre-wrap font-medium">{children}</p>
    </div>
  )
}
