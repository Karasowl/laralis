import { sendChange } from '@/lib/patients/send-change'

export type RequestAction = 'confirm' | 'reject'

/** What a request has when there is nothing left to answer */
export interface RequestAnswer {
  /** The status that was saved, or 'gone' when the patient took it back by asking for another hour */
  status: string
  /** Given now, and not before by somebody else */
  isNew: boolean
}

/** `problem` is the text that says why it did not work */
export type AnswerResult = RequestAnswer | { problem: string }

const PROBLEMS: Record<string, string> = {
  appointment_conflict: 'treatments.calendar.requests.errors.taken',
  booking_time_passed: 'treatments.calendar.requests.errors.over',
  service_not_found: 'treatments.calendar.requests.errors.serviceGone',
  patient_choice_needed: 'treatments.calendar.requests.errors.choosePatient',
}

/** What the clinic decided about a request */
export interface Decision {
  action: RequestAction
  /** The record that somebody chose, or null for a new one. Without it the app has to know which one it is */
  patient_id?: string | null
}

/** Sends it. Sending it again never makes two appointments */
export async function sendAnswer(id: string, decision: Decision, clinicId: string | undefined): Promise<AnswerResult> {
  let response: Response
  try {
    response = await sendChange(`/api/bookings/${id}`, 'PATCH', { ...decision }, clinicId)
  } catch {
    return { problem: 'treatments.errors.connectionLost' }
  }
  if (response.ok) return { status: decision.action === 'confirm' ? 'confirmed' : 'rejected', isNew: true }

  const body = await response.json().catch(() => ({}))
  if (body.error === 'already_answered') return { status: body.booking_status, isNew: false }
  if (body.error in PROBLEMS) return { problem: PROBLEMS[body.error] }
  if (response.status === 404) return { status: 'gone', isNew: false }
  if (response.status === 401) return { problem: 'treatments.errors.sessionEnded' }
  return { problem: response.status === 403 ? 'connection.forbidden' : 'connection.server' }
}
