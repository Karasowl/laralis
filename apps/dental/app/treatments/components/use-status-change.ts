import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import { withMoneyOfNow } from '../change-questions'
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
    latest: ({ id }) => treatments.find((treatment) => treatment.id === id),
    renew: ({ treatment, changes }, current) => ({ treatment: withMoneyOfNow(treatment, current), changes }),
    save: ({ treatment, changes }) => onUpdate(treatment.id, changes),
  })
  const changeStatus = (treatment: Treatment, status: Treatment['status']) => start({ treatment, changes: { status } })
  return { ...questions, changeStatus }
}
