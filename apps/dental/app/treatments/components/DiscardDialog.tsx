'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { FormModal } from '@/components/ui/form-modal'
import { useWindowFocus } from './window-helpers'

interface FormWindow {
  isSaving: boolean
  /** Whether something was written since it opened */
  hasChanges: () => boolean
  onClose: () => void
}

/** Closes a form, and asks first when something is written: one touch outside would throw it away */
export function useCarefulClose({ isSaving, hasChanges, onClose }: FormWindow) {
  const [isAsking, setIsAsking] = useState(false)

  const requestClose = () => {
    // The answer is on its way. It would find another window open, and close that one
    if (isSaving) return
    // The shared window may have just asked the same, and its question is still on the screen
    const wasAsked = document.querySelector('[role="alertdialog"][data-state="open"]') !== null
    if (hasChanges() && !wasAsked) setIsAsking(true)
    else onClose()
  }

  const question = (
    <DiscardDialog
      open={isAsking}
      onKeepEditing={() => setIsAsking(false)}
      onDiscard={() => {
        setIsAsking(false)
        onClose()
      }}
    />
  )
  return { requestClose, question }
}

interface DiscardDialogProps {
  open: boolean
  onKeepEditing: () => void
  onDiscard: () => void
}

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
      maxWidth="md"
    >
      <p className="text-sm text-muted-foreground">{t('description')}</p>
    </FormModal>
  )
}
