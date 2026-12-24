'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useReturnFocus } from '@/app/treatments/components/window-helpers'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Loader2 } from 'lucide-react'

interface RefundDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  description?: string
  /** Answers whether it is over. The dialog stays open, with the reason typed, when it can be tried again */
  onConfirm: (reason: string) => Promise<boolean>
}

export function RefundDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
}: RefundDialogProps) {
  const t = useTranslations('treatments.refund')
  const tCommon = useTranslations('common')
  const [reason, setReason] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  useReturnFocus(open)

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) setReason('')
    onOpenChange(newOpen)
  }

  const handleConfirm = async () => {
    setIsSubmitting(true)
    const isOver = await onConfirm(reason.trim())
    setIsSubmitting(false)
    if (isOver) handleOpenChange(false)
  }

  return (
    // Escape while it is being saved would throw the reason away before knowing if it was
    <AlertDialog open={open} onOpenChange={(next) => !isSubmitting && handleOpenChange(next)}>
      <AlertDialogContent className="max-h-[95vh] max-w-md overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{title || t('title')}</AlertDialogTitle>
          <AlertDialogDescription className="text-sm">
            {description || t('confirmDescription')}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-2 py-2">
          <Label htmlFor="refund-reason" className="text-sm font-medium">
            {t('reason')} <span className="text-destructive">*</span>
          </Label>
          <Textarea
            id="refund-reason"
            placeholder={t('reasonPlaceholder')}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="min-h-[100px] resize-none"
            disabled={isSubmitting}
          />
        </div>

        <AlertDialogFooter className="gap-2 sm:gap-0">
          <AlertDialogCancel disabled={isSubmitting}>
            {tCommon('cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault()
              handleConfirm()
            }}
            disabled={isSubmitting || !reason.trim()}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {tCommon('saving')}
              </>
            ) : (
              t('button')
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
