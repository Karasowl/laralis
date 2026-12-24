'use client'

import { useTranslations } from 'next-intl'
import { FIT_SCREEN, useLastShown, useWindowFocus } from '@/app/treatments/components/window-helpers'
import { FormModal } from '@/components/ui/form-modal'
import type { ListedPatient } from '@/hooks/use-patients'
import { PatientDetails } from './PatientDetails'

interface DetailsWindowProps {
  /** Null while it is closed */
  patient: ListedPatient | null
  onClose: () => void
}

export function DetailsWindow({ patient, onClose }: DetailsWindowProps) {
  const t = useTranslations('patients')
  const shown = useLastShown(patient)
  useWindowFocus(patient !== null)

  return (
    <FormModal
      open={patient !== null}
      onOpenChange={(open) => !open && onClose()}
      title={t('patient_details')}
      showFooter={false}
      maxWidth="lg"
      className={FIT_SCREEN}
    >
      {shown && <PatientDetails patient={shown} />}
    </FormModal>
  )
}
