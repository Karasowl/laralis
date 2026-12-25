import { useState } from 'react'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import { findQuestion, moneyOnScreen, type Change, type PendingChange } from '../change-questions'
import type { TreatmentChanges } from '../treatment-form-values'

interface ChangeQuestionsOptions {
  canCharge: boolean
  /** Saves it, with what was answered already in its changes */
  save: (change: Change) => Promise<SaveResult>
  /** The same change over the money of now, which is not the one it was made with */
  renew: (change: Change, current: NonNullable<SaveResult['current']>) => Change
  /** The treatment as it is in the list by now, or nothing when it is not there */
  latest?: (treatment: Treatment) => Treatment | undefined
}

/**
 * Saves a change of a treatment, and first asks what somebody has to decide. The menu of the list and the
 * form share it. An answer of null says that a window is asking, and nothing has been saved yet.
 */
export function useChangeQuestions({ canCharge, save, renew, latest }: ChangeQuestionsOptions) {
  const [pending, setPending] = useState<PendingChange | null>(null)
  // Only the window that charges follows the list, and says so. The others ask about the money that they were opened with
  const asking = pending?.question === 'charge'
    ? { ...pending, treatment: latest?.(pending.treatment) ?? pending.treatment }
    : pending

  const ask = (change: Change, refused?: SaveResult): PendingChange | null => {
    const question = refused?.code === 'credit_used' ? 'credit_used' : findQuestion(change, canCharge)
    // The same until it is saved, so trying again after losing the connection does not move the money twice
    const changes = { ...change.changes, request_id: crypto.randomUUID?.() }
    return question ? { ...change, changes, question, credit: refused?.credit } : null
  }

  const send = async (change: Change, answers: TreatmentChanges = {}): Promise<SaveResult | null> => {
    const answered = { ...change, changes: { ...change.changes, ...answers } }
    const result = await save(answered)
    if (result.code === 'price_required') {
      setPending({ ...answered, question: 'courtesy' })
      return null
    }
    if (result.current) setPending(ask({ ...renew(change, result.current), isDayRight: change.isDayRight }, result))
    return result
  }

  const start = async (change: Change): Promise<SaveResult | null> => {
    const question = ask(change)
    if (!question) return send(change)
    setPending(question)
    return null
  }

  const answer = async (answers: TreatmentChanges): Promise<SaveResult | null> => {
    if (!asking) return { ok: true }
    const { question, treatment, changes, isDayRight } = asking
    // After each of these there can be another one
    if (question === 'future') return start({ treatment, changes, isDayRight: true })
    if (question === 'credit_used') return start({ treatment, changes: { ...changes, ...answers }, isDayRight })
    // It is about the money that the window shows. A first try whose answer got lost may have saved another one
    return send(asking, { ...answers, expected_money: [moneyOnScreen(treatment)] })
  }

  return { asking, start, answer, stopAsking: () => setPending(null) }
}
