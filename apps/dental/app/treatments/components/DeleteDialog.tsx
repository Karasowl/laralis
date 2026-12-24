'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useReturnFocus } from './window-helpers'

interface DeleteDialogProps {
  open: boolean
  title: string
  description: string
  onClose: () => void
  /** `code` is the reason of the server when it says no. Asking again would not change it */
  onDelete: () => Promise<{ ok: boolean; code?: string }>
}

export function DeleteDialog({ open, title, description, onClose, onDelete }: DeleteDialogProps) {
  const t = useTranslations('common')
  const [isDeleting, setIsDeleting] = useState(false)
  // The dialog asks to close in the same touch that confirms, before the state above changes
  const isBusy = useRef(false)
  useReturnFocus(open)

  const confirm = async () => {
    if (isBusy.current) return
    isBusy.current = true
    setIsDeleting(true)
    const { ok, code } = await onDelete()
    isBusy.current = false
    setIsDeleting(false)
    if (ok || code) onClose()
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => !next && !isBusy.current && onClose()}
      title={title}
      description={description}
      onConfirm={confirm}
      confirmText={t('delete')}
      cancelText={t('cancel')}
      variant="destructive"
      loading={isDeleting}
    />
  )
}
