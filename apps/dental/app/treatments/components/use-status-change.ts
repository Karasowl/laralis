import { useCallback, useState } from 'react'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import { getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment'
import { findQuestion, withMoneyOfNow, type PendingChange } from '../change-questions'
import type { TreatmentChanges } from '../treatment-form-values'

interface StatusChangeOptions {
  /** The ones on screen, where what changes in another tab shows up */
  treatments: Treatment[]
  canCharge: boolean
  onUpdate: (id: string, changes: TreatmentChanges) => Promise<SaveResult>
}

/** Changes the state from the menu of the list, and first asks what somebody has to decide */
export function useStatusChange({ treatments, canCharge, onUpdate }: StatusChangeOptions) {
  const [target, setTarget] = useState<PendingChange | null>(null)
  const asking = target && {
    ...target,
    treatment: treatments.find(({ id }) => id === target.treatment.id) ?? target.treatment,
  }

  const changeStatus = useCallback(async (treatment: Treatment, status: Treatment['status']) => {
    const question = findQuestion(treatment, { status }, { canCharge })
    if (question) setTarget({ treatment, changes: { status }, question })
    else await onUpdate(treatment.id, { status })
  }, [canCharge, onUpdate])

  const answer = async (answers: TreatmentChanges): Promise<SaveResult> => {
    if (!asking) return { ok: true }
    const { treatment, changes } = asking
    const onScreen = {
      price_cents: treatment.price_cents,
      balance_cents: getTreatmentOutstandingBalanceCents(treatment),
    }
    const result = await onUpdate(treatment.id, {
      ...changes,
      ...answers,
      // In case somebody charged meanwhile
      ...(answers.pending_balance_cents !== undefined && { expected_money: [onScreen] }),
    })
    const { current } = result
    if (current) setTarget((now) => now && { ...now, treatment: withMoneyOfNow(now.treatment, current) })
    return result
  }

  return { changeStatus, asking, answer, stopAsking: () => setTarget(null) }
}
