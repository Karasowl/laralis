'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { FormModal } from '@/components/ui/form-modal'
import { TextareaField } from '@/components/ui/form-field'
import { TouchRadioGroup } from '@/components/ui/mobile-form-advanced'
import { formatCurrency } from '@/lib/money'
import type { TreatmentChanges } from '../treatment-form-values'
import { useWindowFocus } from './window-helpers'

type Answer = NonNullable<TreatmentChanges['money_answer']>

interface MoneyDialogProps {
  open: boolean
  onClose: () => void
  /** The patient and the service, because the window covers them */
  name: string
  /** What the patient paid and has no place in the treatment anymore */
  cents: number
  /** The price that is below what was paid. Nothing when it is being cancelled */
  newPriceCents?: number
  /** One that is done is not cancelled when its money was given back: it is refunded */
  isRefund: boolean
  onAnswer: (answer: Pick<TreatmentChanges, 'money_answer' | 'refund_reason'>) => Promise<unknown>
}

/** Asks what happened with money that the patient paid. Nothing is chosen for them, because both move money */
export function MoneyDialog({ open, onClose, name, cents, newPriceCents, isRefund, onAnswer }: MoneyDialogProps) {
  const t = useTranslations('treatments.money')
  const tRefund = useTranslations('treatments.refund')
  const tCommon = useTranslations('common')
  const [answer, setAnswer] = useState<Answer>()
  const [reason, setReason] = useState('')
  /** They tried to save without saying everything */
  const [isIncomplete, setIsIncomplete] = useState(false)
  useWindowFocus(open)

  useEffect(() => {
    if (!open) return
    setAnswer(undefined)
    setReason('')
    setIsIncomplete(false)
  }, [open])

  const isReturned = answer === 'returned'
  const needsReason = isReturned && !reason.trim()

  const amount = formatCurrency(cents)
  const explanation = newPriceCents === undefined
    ? t('paid', { amount })
    : t('priceLowered', { price: formatCurrency(newPriceCents), paid: formatCurrency(newPriceCents + cents), amount })
  const submitLabel = newPriceCents === undefined ? t('cancel') : tCommon('save')

  const submit = async () => {
    setIsIncomplete(!answer || needsReason)
    if (!answer || needsReason) return
    await onAnswer({ money_answer: answer, ...(isReturned && { refund_reason: reason.trim() }) })
  }

  return (
    <FormModal
      open={open}
      onOpenChange={(next) => !next && onClose()}
      asksToDiscard={false}
      title={t('title')}
      description={name}
      onSubmit={submit}
      cancelLabel={t('back')}
      submitLabel={isReturned && isRefund ? tRefund('button') : submitLabel}
      maxWidth="md"
    >
      <div className="space-y-4">
        <p className="text-sm">{explanation}</p>
        <TouchRadioGroup
          value={answer ?? ''}
          onChange={(value) => setAnswer(value as Answer)}
          // Next to a text of several lines its circles are squeezed
          className="[&_.rounded-full]:shrink-0"
          error={isIncomplete && !answer ? t('choose') : undefined}
          options={[
            { value: 'credit', label: t('credit'), description: t('creditHelp') },
            { value: 'returned', label: t('returned'), description: t(isRefund ? 'returnedDoneHelp' : 'returnedHelp') },
          ]}
        />
        {isReturned && (
          <TextareaField
            id="money-reason"
            label={tRefund('reason')}
            required
            value={reason}
            onChange={(event) => setReason(typeof event === 'string' ? event : event.target.value)}
            placeholder={tRefund('reasonPlaceholder')}
            error={isIncomplete && needsReason ? tRefund('reasonRequired') : undefined}
            rows={3}
          />
        )}
      </div>
    </FormModal>
  )
}
