'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { SaveResult } from '@/hooks/use-treatments'
import { centsToPesos, formatCurrency, pesosToCents } from '@/lib/money'
import { DollarSign, CreditCard, Loader2 } from 'lucide-react'
import { getPaidCents } from '@/app/api/treatments/treatment-row'
import { getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment'
import { hasWholeCents } from '../form-money'
import { keepNumber, useReturnFocus } from './window-helpers'

interface PaymentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  treatment: {
    id: string
    price_cents: number
    amount_paid_cents: number
    pending_balance_cents?: number | null
    service?: { name: string }
    patient?: { first_name: string; last_name: string }
  } | null
  onSubmit: (treatmentId: string, amountCents: number, balanceCents: number) => Promise<SaveResult>
  /** The treatment is being completed, and this completes it without charging it */
  onLeaveOwed?: () => Promise<SaveResult>
}

export function PaymentDialog({
  open,
  onOpenChange,
  treatment,
  onSubmit,
  onLeaveOwed,
}: PaymentDialogProps) {
  const t = useTranslations('treatments.payment')
  const tComplete = useTranslations('treatments.complete')
  const tErrors = useTranslations('treatments.errors')
  const [amount, setAmount] = useState('')
  const [saving, setSaving] = useState<'charge' | 'leave'>()
  const isSubmitting = saving !== undefined
  const [balanceChanged, setBalanceChanged] = useState(false)
  const leaveOpener = useReturnFocus(open)

  const isCompleting = onLeaveOwed !== undefined
  const treatmentId = treatment?.id
  const balanceCents = treatment ? getTreatmentOutstandingBalanceCents(treatment) : 0
  /** `ifSavedCents` is what would be owed if the payment that got no answer was saved */
  const shown = useRef<{ treatmentId?: string; balanceCents?: number; ifSavedCents?: number }>({})
  /** The amount is the one the window wrote, and nobody has touched it */
  const isSuggested = useRef(false)

  const suggestBalance = useCallback(() => {
    setAmount(String(centsToPesos(balanceCents)))
    isSuggested.current = true
  }, [balanceCents])

  const close = useCallback(() => {
    leaveOpener()
    onOpenChange(false)
  }, [leaveOpener, onOpenChange])

  // It opens with everything that is owed. When the balance changes with the window open, because
  // someone else charged, the person has to look at it again
  useEffect(() => {
    if (!open) shown.current = {}
    if (!open || isSubmitting) return
    const isOpening = shown.current.treatmentId !== treatmentId
    if (!isOpening && shown.current.balanceCents === balanceCents) return

    const wasSaved = !isOpening && shown.current.ifSavedCents === balanceCents
    shown.current = { treatmentId, balanceCents }
    if (wasSaved) {
      toast.success(isCompleting ? tComplete('charged') : t('paymentSuccess'))
      close()
      return
    }
    if (isOpening) suggestBalance()
    else setAmount('')
    setBalanceChanged(!isOpening)
  }, [open, treatmentId, balanceCents, isSubmitting, isCompleting, close, suggestBalance, t, tComplete])

  if (!treatment) return null

  const amountCents = pesosToCents(Number(amount) || 0)
  const problem = amountCents > balanceCents
    ? t('amountExceedsBalance')
    : !hasWholeCents(Number(amount)) && tErrors('tooManyDecimals')
  const isValid = amountCents > 0 && !problem

  const save = async (which: 'charge' | 'leave', send: () => Promise<SaveResult>) => {
    if (isSubmitting) return
    setSaving(which)
    const { ok, isFinal, isLost } = await send()
    shown.current.ifSavedCents = isLost && which === 'charge' ? balanceCents - amountCents : undefined
    setSaving(undefined)
    if (ok || isFinal) close()
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    // This window can be open on top of a form, and React would send that one too
    event.stopPropagation()
    if (isValid) void save('charge', () => onSubmit(treatment.id, amountCents, balanceCents))
  }

  const patientName = treatment.patient
    ? `${treatment.patient.first_name} ${treatment.patient.last_name ?? ''}`.trim()
    : ''

  return (
    <Dialog open={open} onOpenChange={(next) => !isSubmitting && onOpenChange(next)}>
      <DialogContent
        className="max-h-[95vh] overflow-y-auto sm:max-w-[480px]"
        // The shared window would give the cursor back to the button that charges, and `leaveOpener` avoids it
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            {onLeaveOwed ? tComplete('title') : t('registerPayment')}
          </DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            {[patientName, treatment.service?.name].filter(Boolean).join(', ')}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          // The Enter that opened the window, still pressed, would charge it
          onKeyDown={(event) => event.repeat && event.key === 'Enter' && event.preventDefault()}
          onWheel={keepNumber}
          noValidate
        >
          <div className="grid gap-4 py-4">
            {/* Current balance */}
            <div className="rounded-lg bg-muted p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground">
                  {t('remainingBalance')}
                </span>
                <span className="text-lg font-semibold text-orange-700 dark:text-orange-400">
                  {formatCurrency(balanceCents)}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground">
                <span>{`${t('total')}: ${formatCurrency(treatment.price_cents)}`}</span>
                <span>{`${t('paid')}: ${formatCurrency(getPaidCents(treatment))}`}</span>
              </div>
            </div>

            {/* Payment amount input */}
            <div className="grid gap-2">
              <Label htmlFor="payment-amount">{t('paymentAmount')}</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <DollarSign className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="payment-amount"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value)
                      isSuggested.current = false
                    }}
                    // What is typed after the first touch takes its place instead of going behind it. When the
                    // button of a mouse is let go, the browser would take the selection away
                    onMouseUp={(e) => isSuggested.current && e.preventDefault()}
                    onClick={(e) => {
                      if (isSuggested.current) e.currentTarget.select()
                      isSuggested.current = false
                    }}
                    // It opens selected, and the selected text of the app is almost white in the light theme
                    className="pl-9 selection:text-foreground"
                    placeholder={t('amountPlaceholder')}
                    aria-invalid={Boolean(problem)}
                    aria-describedby="payment-amount-error"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="px-4"
                  onClick={suggestBalance}
                  disabled={balanceCents <= 0}
                >
                  {t('payFull')}
                </Button>
              </div>
              <p id="payment-amount-error" aria-live="polite" className="text-sm text-destructive empty:hidden">
                {problem || (balanceChanged && tErrors('balanceChanged', { amount: formatCurrency(balanceCents) }))}
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant={onLeaveOwed ? 'ghost' : 'outline'}
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              {onLeaveOwed ? tComplete('back') : t('cancel')}
            </Button>
            {onLeaveOwed && (
              <Button
                type="button"
                variant="outline"
                onClick={() => save('leave', onLeaveOwed)}
                disabled={isSubmitting}
              >
                {saving === 'leave' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                <span>{tComplete('leaveOwed')}</span>
              </Button>
            )}
            <Button type="submit" disabled={!isValid || isSubmitting}>
              {saving === 'charge' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              <span>
                {saving === 'charge' ? t('saving') : onLeaveOwed ? tComplete('charge') : t('registerPayment')}
              </span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
