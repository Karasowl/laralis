'use client'

import { useLocale, useTranslations } from 'next-intl'
import { FormModal } from '@/components/ui/form-modal'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import { creditTaken, isCancelledStatus } from '@/lib/calc/treatment-money'
import { formatDate } from '@/lib/format'
import { formatCurrency } from '@/lib/money'
import { planChange, withChanges, type PendingChange } from '../change-questions'
import type { TreatmentChanges } from '../treatment-form-values'
import { MoneyDialog } from './MoneyDialog'
import { PaymentDialog } from './PaymentDialog'
import { useHurry, useLastShown, useWindowFocus } from './window-helpers'

interface ChangeWindowsProps {
  /** The change that waits for an answer, or null while there is none */
  asking: PendingChange | null
  onClose: () => void
  /** Saves the change with what was answered. Null when there is something else to ask */
  onAnswer: (answer: TreatmentChanges) => Promise<SaveResult | null>
  /** The form asks, and not the menu of the list */
  isOverForm?: boolean
}

const nameOf = ({ patient, service }: Treatment) =>
  [patient && `${patient.first_name} ${patient.last_name ?? ''}`.trim(), service?.name].filter(Boolean).join(', ')

/** What has to be answered before a change is saved. The menu of the list and the form ask the same */
export function ChangeWindows({ asking, onClose, onAnswer, isOverForm }: ChangeWindowsProps) {
  const shown = useLastShown(asking)
  const plan = shown && planChange(shown)
  const isCancelling = isCancelledStatus(shown?.changes.status)

  const { isTooSoon, isTouchedTooSoon } = useHurry(asking?.question)

  const close = () => {
    if (!isTouchedTooSoon()) onClose()
  }
  /** The window stays open while it can be tried again */
  const answer = async (answers: TreatmentChanges): Promise<SaveResult> => {
    const result = isTooSoon() ? null : await onAnswer(answers)
    if (result?.ok || result?.isFinal) onClose()
    return result ?? { ok: false }
  }

  return (
    <>
      <PaymentDialog
        open={asking?.question === 'charge'}
        onOpenChange={(open) => !open && close()}
        treatment={shown && withChanges(shown)}
        onSubmit={(_id, { amountCents, creditCents, balanceCents }) => answer({
          pending_balance_cents: balanceCents - amountCents - creditCents,
          ...(creditCents > 0 && { credit_cents: creditCents }),
        })}
        onLeaveOwed={() => answer({})}
        creditTakenCents={plan && 'credits' in plan ? creditTaken(plan.credits, 'reactivated') : 0}
        isOverForm={isOverForm}
      />
      <MoneyDialog
        open={asking?.question === 'money'}
        onClose={close}
        name={shown ? nameOf(shown.treatment) : ''}
        cents={plan && 'unansweredCents' in plan ? plan.unansweredCents : 0}
        newPriceCents={isCancelling ? undefined : shown?.changes.price_cents}
        isRefund={isCancelling && shown?.treatment.status === 'completed'}
        onAnswer={answer}
      />
      <ConfirmChange asking={asking} shown={shown} onClose={close} onAnswer={answer} />
    </>
  )
}

interface ConfirmChangeProps extends Pick<ChangeWindowsProps, 'asking' | 'onClose'> {
  /** The last one that was asked, while its window goes away */
  shown: PendingChange | null
  onAnswer: (answer: TreatmentChanges) => Promise<unknown>
}

/** The ones that are answered by going ahead or by going back */
const CONFIRMED = ['future', 'courtesy', 'credit_used'] as const

function ConfirmChange({ asking, shown, onClose, onAnswer }: ConfirmChangeProps) {
  const t = useTranslations('treatments')
  const locale = useLocale()
  const { treatment, changes, credit } = shown ?? {}

  const texts = {
    future: {
      title: t('complete.futureTitle'),
      description: t('complete.futureDescription', {
        date: formatDate(changes?.treatment_date ?? treatment?.treatment_date ?? '', locale === 'es' ? 'es' : 'en'),
      }),
      confirm: t('complete.saveAnyway'),
      answer: {},
    },
    courtesy: {
      title: t('complete.courtesyTitle'),
      description: t('complete.courtesyDescription', { amount: formatCurrency(0) }),
      confirm: t('complete.isCourtesy'),
      answer: { is_courtesy: true },
    },
    // Opening it again would bring back what it left in favor of the patient
    credit_used: {
      title: t('money.usedTitle'),
      description: t('money.usedDescription', {
        left: formatCurrency(credit?.leftCents ?? 0),
        available: formatCurrency(credit?.availableCents ?? 0),
      }),
      confirm: t('money.openAnyway'),
      answer: { without_credit: true },
    },
  }
  const question = CONFIRMED.find((name) => name === asking?.question) ?? null
  const { title, description, confirm, answer } = texts[useLastShown(question) ?? 'future']
  useWindowFocus(question !== null)

  return (
    <FormModal
      open={question !== null}
      onOpenChange={(next) => !next && onClose()}
      title={title}
      description={treatment && nameOf(treatment)}
      onSubmit={async () => void await onAnswer(answer)}
      cancelLabel={t('money.back')}
      submitLabel={confirm}
      maxWidth="md"
    >
      <p className="text-sm text-muted-foreground">{description}</p>
    </FormModal>
  )
}
