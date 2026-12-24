import { useEffect, useState, type MutableRefObject } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { PendingRequest } from '@/lib/calendar/pending-request'
import { useClinicId } from '@/lib/patients/use-clinic-id'
import { formatDay } from './calendar-dates'
import { sendAnswer, type Decision, type RequestAction, type RequestAnswer } from './request-answer'

interface RequestAnswerOptions {
  request: PendingRequest
  /**
   * On from the touch that answers until it fails or the window is gone. Meanwhile a second touch does
   * nothing and the window does not close, or nobody would see that it failed.
   */
  isLocked: MutableRefObject<boolean>
  /** Nobody else has its hour nor asks for it, so rejecting it leaves it free */
  freesHour: boolean
  /** There is nothing left to answer */
  onDone: (status: string) => void
}

/** Sends the answer to a request and says how it went */
export function useRequestAnswer({ request, isLocked, freesHour, onDone }: RequestAnswerOptions) {
  const announce = useAnnounce(request, freesHour)
  const clinicId = useClinicId()
  const [sending, setSending] = useState<RequestAction | null>(null)
  const [problem, setProblem] = useState('')
  useEffect(() => () => { isLocked.current = false }, [isLocked])

  const finish = (answer: RequestAnswer) => {
    isLocked.current = true
    announce(answer)
    onDone(answer.status)
  }

  /** Whether it has an answer now. When it does not, `problem` says why */
  const answer = async (decision: Decision): Promise<boolean> => {
    if (isLocked.current) return true
    isLocked.current = true
    setSending(decision.action)
    setProblem('')
    const result = await sendAnswer(request.id, decision, clinicId)
    setSending(null)
    if ('problem' in result) {
      isLocked.current = false
      setProblem(result.problem)
      return false
    }
    finish(result)
    return true
  }

  return { answer, finish, sending, problem }
}

function useAnnounce({ patient_name: name, requested_date, requested_time: time }: PendingRequest, freesHour: boolean) {
  const t = useTranslations('treatments.calendar.requests.result')
  const locale = useLocale()

  return ({ status, isNew }: RequestAnswer) => {
    if (status === 'confirmed' && isNew) {
      const date = formatDay(requested_date, locale, { day: 'numeric', month: 'long' })
      toast.success(t('confirmed'), { description: t('confirmedDetail', { name, date, time }) })
    } else if (status === 'rejected' && isNew) {
      toast.success(t('rejected'), freesHour ? { description: t('rejectedDetail') } : undefined)
    } else if (status === 'confirmed' || status === 'rejected') {
      toast.info(t(status === 'confirmed' ? 'alreadyConfirmed' : 'alreadyRejected'))
    } else {
      toast.info(t('gone'), { description: t('goneDetail') })
    }
  }
}
