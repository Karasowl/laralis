'use client'

import { useTranslations } from 'next-intl'
import { FormModal } from '@/components/ui/form-modal'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import { creditTaken, isCancelledStatus } from '@/lib/calc/treatment-money'
import { formatCurrency } from '@/lib/money'
import { planChange, withChanges, type PendingChange } from '../change-questions'
import type { TreatmentChanges } from '../treatment-form-values'
import { MoneyDialog } from './MoneyDialog'
import { PaymentDialog } from './PaymentDialog'
import { useLastShown, useWindowFocus } from './window-helpers'

interface ChangeWindowsProps {
  /** The change that waits for an answer, or null while there is none */
  asking: PendingChange | null
  onClose: () => void
  /** Saves the change with what was answered. Null when there is something else to ask */
  onAnswer: (answer: TreatmentChanges) => Promise<SaveResult | null>
}

const nameOf = ({ patient, service }: Treatment) =>
  [patient && `${patient.first_name} ${patient.last_name ?? ''}`.trim(), service?.name].filter(Boolean).join(', ')

/** What has to be answered before a change is saved. The menu of the list and the form ask the same */
export function ChangeWindows({ asking, onClose, onAnswer }: ChangeWindowsProps) {
  const shown = useLastShown(asking)
  const plan = shown && planChange(shown)
  const isCancelling = isCancelledStatus(shown?.changes.status)

  /** The window stays open while it can be tried again */
  const answer = async (answers: TreatmentChanges) => {
    const result = await onAnswer(answers)
    if (result?.ok || result?.isFinal) onClose()
  }

  return (
    <>
      <PaymentDialog
        open={asking?.question === 'charge'}
        onOpenChange={(open) => !open && onClose()}
        treatment={shown && withChanges(shown)}
        onSubmit={async (_id, { amountCents, creditCents, balanceCents }) => (await onAnswer({
          pending_balance_cents: balanceCents - amountCents - creditCents,
          ...(creditCents > 0 && { credit_cents: creditCents }),
        })) ?? { ok: false }}
        onLeaveOwed={async () => (await onAnswer({})) ?? { ok: false }}
        creditTakenCents={plan && 'credits' in plan ? creditTaken(plan.credits, 'reactivated') : 0}
      />
      <MoneyDialog
        open={asking?.question === 'money'}
        onClose={onClose}
        name={shown ? nameOf(shown.treatment) : ''}
        cents={plan && 'unansweredCents' in plan ? plan.unansweredCents : 0}
        newPriceCents={isCancelling ? undefined : shown?.changes.price_cents}
        isRefund={isCancelling && shown?.treatment.status === 'completed'}
        onAnswer={answer}
      />
      <CreditUsedDialog
        open={asking?.question === 'credit_used'}
        onClose={onClose}
        credit={shown?.credit}
        onConfirm={() => answer({ without_credit: true })}
      />
    </>
  )
}

interface CreditUsedDialogProps {
  open: boolean
  onClose: () => void
  credit: SaveResult['credit']
  onConfirm: () => Promise<void>
}

/** Opening it again would bring back what it left in favor of the patient, but it was already used */
function CreditUsedDialog({ open, onClose, credit, onConfirm }: CreditUsedDialogProps) {
  const t = useTranslations('treatments.money')
  useWindowFocus(open)
  const { leftCents = 0, availableCents = 0 } = credit ?? {}

  return (
    <FormModal
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t('usedTitle')}
      onSubmit={onConfirm}
      cancelLabel={t('back')}
      submitLabel={t('openAnyway')}
      maxWidth="md"
    >
      <p className="text-sm text-muted-foreground">
        {t('usedDescription', { left: formatCurrency(leftCents), available: formatCurrency(availableCents) })}
      </p>
    </FormModal>
  )
}
