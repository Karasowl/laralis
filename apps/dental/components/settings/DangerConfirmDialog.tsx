'use client'

import { useEffect, useId, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, Loader2 } from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface DangerConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  /** What the person loses and what stays, in plain words. */
  children: ReactNode
  /** When present, the person has to write it before confirming. */
  phrase?: string
  confirmText: string
  /** The dialog stays open, without a way to repeat the action, until this ends. */
  onConfirm: () => Promise<unknown>
}

const normalize = (text: string) => text.trim().toLocaleLowerCase()

/** Confirmation for what deletes or replaces data. */
export function DangerConfirmDialog({
  open,
  onOpenChange,
  title,
  children,
  phrase,
  confirmText,
  onConfirm,
}: DangerConfirmDialogProps) {
  const t = useTranslations('settings.confirm')
  const tCommon = useTranslations('common')
  const inputId = useId()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = !phrase || normalize(typed) === normalize(phrase)

  useEffect(() => {
    if (open) setTyped('')
  }, [open])

  const confirm = async () => {
    if (!ready || busy) return
    setBusy(true)
    try {
      await onConfirm()
    } finally {
      setBusy(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <AlertDialogContent className="max-h-[90dvh] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg sm:max-w-md">
        <AlertDialogHeader className="text-left">
          <AlertDialogTitle className="flex items-start gap-2">
            <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-destructive" aria-hidden />
            <span className="min-w-0 break-words">{title}</span>
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 break-words">{children}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>

        {phrase && (
          <div className="space-y-2">
            <Label htmlFor={inputId} className="break-words">
              {t('typeToConfirm', { phrase })}
            </Label>
            <Input
              id={inputId}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && confirm()}
              autoComplete="off"
              autoCapitalize="off"
              disabled={busy}
              data-testid="danger-confirm-input"
            />
          </div>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{tCommon('cancel')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              event.preventDefault()
              void confirm()
            }}
            disabled={!ready || busy}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="danger-confirm-action"
          >
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            <span>{busy ? t('working') : confirmText}</span>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
