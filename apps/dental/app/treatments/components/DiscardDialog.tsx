'use client'

import { useTranslations } from 'next-intl'
import { FormModal } from '@/components/ui/form-modal'
import { useWindowFocus } from './window-helpers'

interface DiscardDialogProps {
  open: boolean
  onKeepEditing: () => void
  onDiscard: () => void
}

/** Asked before closing a form with something written: one touch outside would throw it away */
export function DiscardDialog({ open, onKeepEditing, onDiscard }: DiscardDialogProps) {
  const t = useTranslations('treatments.discard')
  useWindowFocus(open)

  return (
    <FormModal
      open={open}
      onOpenChange={(next) => !next && onKeepEditing()}
      title={t('title')}
      onSubmit={onDiscard}
      cancelLabel={t('keepEditing')}
      submitLabel={t('confirm')}
      maxWidth="sm"
    >
      <p className="text-sm text-muted-foreground">{t('description')}</p>
    </FormModal>
  )
}
