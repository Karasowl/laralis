'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'

interface DeleteTreatmentDialogProps {
  treatment: Treatment | null
  onClose: () => void
  onDelete: (id: string) => Promise<SaveResult>
}

export function DeleteTreatmentDialog({ treatment, onClose, onDelete }: DeleteTreatmentDialogProps) {
  const t = useTranslations()
  const [isDeleting, setIsDeleting] = useState(false)
  // The dialog asks to close in the same touch that confirms, before the state above changes
  const isBusy = useRef(false)

  const confirm = async () => {
    if (!treatment || isBusy.current) return
    isBusy.current = true
    setIsDeleting(true)
    const { ok } = await onDelete(treatment.id)
    isBusy.current = false
    setIsDeleting(false)
    if (ok) onClose()
  }

  return (
    <ConfirmDialog
      open={treatment !== null}
      onOpenChange={(open) => !open && !isBusy.current && onClose()}
      title={t('treatments.deleteTreatment')}
      description={t('treatments.deleteDescription')}
      onConfirm={confirm}
      confirmText={t('common.delete')}
      cancelText={t('common.cancel')}
      variant="destructive"
      loading={isDeleting}
    />
  )
}
