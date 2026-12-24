'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { hasWholeCents } from '@/app/treatments/form-money'
import { useWindowFocus } from '@/app/treatments/components/window-helpers'
import { InputField } from '@/components/ui/form-field'
import { FormModal } from '@/components/ui/form-modal'
import { centsToPesos, formatCurrency, pesosToCents } from '@/lib/money'
import type { usePatientCredit } from '@/lib/patients/use-patient-credit'

interface GiveBackDialogProps {
  open: boolean
  onClose: () => void
  /** What the patient has in favor now */
  balanceCents: number
  onGiveBack: ReturnType<typeof usePatientCredit>['giveBack']
}

/** Leaves written that the patient got back all or a part of what they had in favor */
export function GiveBackDialog({ open, onClose, balanceCents, onGiveBack }: GiveBackDialogProps) {
  const t = useTranslations('patients.credit')
  const tErrors = useTranslations('treatments.errors')
  const [amount, setAmount] = useState('')
  /** They tried to save, so what is wrong is said */
  const [wasTried, setWasTried] = useState(false)
  /** The same until it is saved, so trying again after losing the connection does not give it back twice */
  const requestId = useRef<string>()
  /** The one that got no answer, and what the patient would have if it was saved */
  const lost = useRef<{ amountCents: number; leftCents: number }>()
  /** It was given back, and a second click still finds the window on its way out */
  const isDone = useRef(false)
  useWindowFocus(open)

  useEffect(() => {
    if (!open) return
    setAmount(String(centsToPesos(balanceCents)))
    setWasTried(false)
    requestId.current = crypto.randomUUID?.()
    lost.current = undefined
    isDone.current = false
    // What they typed stays when the credit changes with the window open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const finish = useCallback((cents: number) => {
    lost.current = undefined
    isDone.current = true
    toast.success(t('givenBack', { amount: formatCurrency(cents) }))
    onClose()
  }, [onClose, t])

  useEffect(() => {
    if (open && lost.current?.leftCents === balanceCents) finish(lost.current.amountCents)
  }, [open, balanceCents, finish])

  const amountCents = pesosToCents(Number(amount) || 0)
  const findProblem = () => {
    if (amountCents > balanceCents) return t('exceeds', { amount: formatCurrency(balanceCents) })
    if (!hasWholeCents(Number(amount))) return tErrors('tooManyDecimals')
    return wasTried && amountCents <= 0 ? t('amountRequired') : undefined
  }

  const submit = async () => {
    if (isDone.current) return
    setWasTried(true)
    if (amountCents <= 0 || findProblem()) return
    const { ok, isLost } = await onGiveBack(amountCents, balanceCents, requestId.current)
    if (ok) return finish(amountCents)
    lost.current = isLost ? { amountCents, leftCents: balanceCents - amountCents } : undefined
  }

  return (
    <FormModal
      open={open}
      onOpenChange={(next) => !next && onClose()}
      asksToDiscard={false}
      title={t('giveBackTitle')}
      onSubmit={submit}
      submitLabel={t('giveBack')}
      maxWidth="md"
    >
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{t('giveBackHelp', { amount: formatCurrency(balanceCents) })}</p>
        <InputField
          id="give-back-amount"
          type="number"
          inputMode="decimal"
          label={t('amount')}
          value={amount}
          onChange={(value: unknown) => setAmount(String(value))}
          error={findProblem()}
          required
        />
      </div>
    </FormModal>
  )
}
