import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import { getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment'
import { saysMoney, withMoneyOfNow } from '../change-questions'
import type { TreatmentChanges } from '../treatment-form-values'
import { useChangeQuestions } from './use-change-questions'

interface StatusChangeOptions {
  /** The ones on screen, where what changes in another tab shows up */
  treatments: Treatment[]
  canCharge: boolean
  onUpdate: (id: string, changes: TreatmentChanges) => Promise<SaveResult>
}

/** Changes the state from the menu of the list */
export function useStatusChange({ treatments, canCharge, onUpdate }: StatusChangeOptions) {
  const { start, ...questions } = useChangeQuestions({
    canCharge,
    latest: ({ id }) => treatments.find((treatment) => treatment.id === id) as Treatment,
    renew: ({ treatment, changes }, current) => ({ treatment: withMoneyOfNow(treatment, current), changes }),
    save: ({ treatment, changes }) => {
      const onScreen = { price_cents: treatment.price_cents, balance_cents: getTreatmentOutstandingBalanceCents(treatment) }
      // In case somebody charged meanwhile
      return onUpdate(treatment.id, saysMoney(changes) ? { ...changes, expected_money: [onScreen] } : changes)
    },
  })
  const changeStatus = (treatment: Treatment, status: Treatment['status']) => start({ treatment, changes: { status } })
  return { ...questions, changeStatus }
}
