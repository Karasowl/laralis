'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { XCircle } from 'lucide-react'
import { useLastShown, useReturnFocus } from '@/app/treatments/components/window-helpers'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { personName } from '@/lib/patients/patient-options'
import type { Prescription } from '@/lib/types'

interface CancelPrescriptionDialogProps {
  /** The one to cancel, or null while it is closed */
  prescription: Prescription | null
  onClose: () => void
  /** Says whether it was cancelled */
  onCancel: (id: string) => Promise<boolean>
}

export function CancelPrescriptionDialog({ prescription, onClose, onCancel }: CancelPrescriptionDialogProps) {
  const t = useTranslations('prescriptions')
  const tCommon = useTranslations('common')
  const shown = useLastShown(prescription)
  useReturnFocus(prescription !== null)
  const [isCancelling, setIsCancelling] = useState(false)
  // The dialog asks to close in the same touch that confirms, before the state above changes
  const isBusy = useRef(false)

  const confirm = async () => {
    if (!prescription || isBusy.current) return
    isBusy.current = true
    setIsCancelling(true)
    const cancelled = await onCancel(prescription.id)
    isBusy.current = false
    setIsCancelling(false)
    if (cancelled) onClose()
  }

  return (
    <ConfirmDialog
      open={prescription !== null}
      onOpenChange={(open) => !open && !isBusy.current && onClose()}
      title={t('confirm.cancel_title', { number: shown?.prescription_number ?? '' })}
      description={t('confirm.cancel_description', { patient: personName(shown?.patient) || tCommon('notAvailable') })}
      onConfirm={confirm}
      confirmText={t('actions.cancel')}
      cancelText={t('confirm.keep')}
      variant="destructive"
      icon={<XCircle className="h-5 w-5 text-destructive" />}
      loading={isCancelling}
    />
  )
}
