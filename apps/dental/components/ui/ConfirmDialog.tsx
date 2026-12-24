'use client'

import { ReactNode, useRef } from 'react'
import { useTranslations } from 'next-intl'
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
import { AlertTriangle, Info, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  onConfirm: () => void | Promise<void>
  onCancel?: () => void
  confirmText?: string
  cancelText?: string
  variant?: 'default' | 'destructive' | 'warning'
  icon?: ReactNode
  loading?: boolean
  /** Keeps the confirm button off, for example until the person types a word. */
  confirmDisabled?: boolean
}

const variantConfig = {
  default: {
    icon: <Info className="h-5 w-5 text-primary" />,
    buttonClass: '',
    iconBg: 'bg-primary/10',
  },
  destructive: {
    icon: <Trash2 className="h-5 w-5 text-destructive" />,
    buttonClass: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
    iconBg: 'bg-destructive/10',
  },
  warning: {
    icon: <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-500" />,
    buttonClass: 'bg-amber-500 text-amber-950 hover:bg-amber-400',
    iconBg: 'bg-amber-500/10',
  },
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  onCancel,
  confirmText,
  cancelText,
  variant = 'default',
  icon,
  loading = false,
  confirmDisabled = false,
}: ConfirmDialogProps) {
  const t = useTranslations('common')
  const config = variantConfig[variant]
  const displayIcon = icon || config.icon
  // The dialog takes a moment to fade out. A second tap in that time must not confirm twice.
  const confirming = useRef(false)

  const handleConfirm = async () => {
    if (confirming.current || confirmDisabled) return
    confirming.current = true
    try {
      await onConfirm()
      // Don't close here - let the parent component handle it
      // This prevents double closing which can cause issues on mobile
    } catch (error) {
      console.error('Error in confirm action:', error)
      // Still don't close on error - let parent handle it
    } finally {
      setTimeout(() => { confirming.current = false }, 300)
    }
  }

  const handleCancel = () => {
    onCancel?.()
    onOpenChange(false)
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        className="max-w-md"
        {...(description ? {} : { 'aria-describedby': undefined })}
      >
        <AlertDialogHeader>
          <div className="flex items-start gap-4">
            <div className={cn('rounded-lg p-2', config.iconBg)}>
              {displayIcon}
            </div>
            {/* A long name without spaces takes more lines instead of leaving the window */}
            <div className="min-w-0 flex-1 text-left [overflow-wrap:anywhere]">
              <AlertDialogTitle className="text-lg">
                {title}
              </AlertDialogTitle>
              {description && (
                <AlertDialogDescription className="mt-2" asChild>
                  <div>{description}</div>
                </AlertDialogDescription>
              )}
            </div>
          </div>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-6">
          <AlertDialogCancel
            onClick={handleCancel}
            disabled={loading}
          >
            {cancelText || t('cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={handleConfirm}
            className={cn(config.buttonClass)}
            disabled={loading || confirmDisabled}
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                {t('processing')}
              </span>
            ) : (
              confirmText || t('confirm')
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
