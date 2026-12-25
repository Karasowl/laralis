'use client'

import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { CalendarX, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import {
  MobileModal,
  MobileModalBody,
  MobileModalContent,
  MobileModalDescription,
  MobileModalFooter,
  MobileModalHeader,
  MobileModalTitle,
} from '@/components/ui/mobile-modal'
import { getClinicToday } from '@/lib/calendar/clinic-time'
import { isOnlineRequest } from '@/lib/calendar/conflict-detection'
import type { PendingRequest } from '@/lib/calendar/pending-request'
import { useAllowed } from '@/lib/patients/use-allowed'
import { formatLongDay } from '../calendar-dates'
import { useRequestAnswer } from '../use-request-answer'
import { useRequestCheck } from '../use-request-check'
import { useLastShown } from '../../components/window-helpers'
import { PatientChoice, type ChosenPatient } from './PatientChoice'
import { RequestDetails } from './RequestDetails'
import { RequestWarnings, Warning } from './RequestWarnings'

interface RequestWindowProps {
  /** Null when it is closed */
  request: PendingRequest | null
  today: string
  onClose: () => void
  /** Nobody has to answer it any more, whoever did it. `status` is what it has now */
  onDone: (id: string, status: string) => void
  onCloseAutoFocus: (event: Event) => void
}

/** A request from the public page: who asked for what, and the two answers it can have */
export function RequestWindow({ request, onClose, onCloseAutoFocus, ...rest }: RequestWindowProps) {
  const shown = useLastShown(request)
  const isLocked = useRef(false)

  return (
    <MobileModal open={request !== null} onOpenChange={(open) => !open && !isLocked.current && onClose()}>
      <MobileModalContent onCloseAutoFocus={onCloseAutoFocus}>
        {shown && <RequestToAnswer key={shown.id} request={shown} isLocked={isLocked} {...rest} />}
      </MobileModalContent>
    </MobileModal>
  )
}

interface RequestToAnswerProps extends Pick<RequestWindowProps, 'today' | 'onDone'> {
  request: PendingRequest
  isLocked: MutableRefObject<boolean>
}

function RequestToAnswer({ request, today, isLocked, onDone }: RequestToAnswerProps) {
  const t = useTranslations()
  const tr = useTranslations('treatments.calendar.requests')
  const locale = useLocale()
  const isAllowed = useAllowed()
  const canAnswer = isAllowed('treatments.create')
  const canSeeContact = isAllowed('patients.view')
  const hasContact = Boolean(request.patient_phone || request.patient_email)
  const { check, failed, isRetrying, retry } = useRequestCheck(canAnswer && !request.is_over ? request.id : null)
  const freesHour = check?.conflicts.length === 0
  const { answer, finish, sending, problem } = useRequestAnswer({
    request,
    isLocked,
    freesHour,
    onDone: (status) => onDone(request.id, status),
  })
  const [isRejecting, setIsRejecting] = useState(false)
  const isTaken = check?.conflicts.some(({ appointmentId }) => !isOnlineRequest(appointmentId)) ?? false
  const canConfirm = !sending && !isTaken && (check !== null || failed)

  const patientChoice = useRef<HTMLFieldSetElement>(null)
  const [chosen, setChosen] = useState<ChosenPatient>()
  const [isChoiceMissing, setIsChoiceMissing] = useState(false)
  const patients = isTaken ? [] : check?.patients ?? []
  // The one they chose may not be there any more
  const patientId = patients.length > 0 && (chosen === null || patients.some(({ id }) => id === chosen)) ? chosen : undefined

  // Somebody else answered it while it was on screen
  const answeredStatus = check && check.status !== 'pending' ? check.status : null
  useEffect(() => {
    if (answeredStatus && !isLocked.current) finish({ status: answeredStatus, isNew: false })
    // Only when that answer arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answeredStatus])

  const confirm = async () => {
    if (!canConfirm) return
    if (patients.length > 0 && patientId === undefined) {
      setIsChoiceMissing(true)
      patientChoice.current?.scrollIntoView?.({ block: 'start' })
      patientChoice.current?.querySelector('button')?.focus({ preventScroll: true })
      return
    }
    // When it does not work, the reason may be in who has that hour now, or in the records
    if (!(await answer({ action: 'confirm', patient_id: patientId }))) void retry()
  }

  const reject = async () => {
    await answer({ action: 'reject' })
    setIsRejecting(false)
  }

  return (
    <>
      <MobileModalHeader>
        <MobileModalTitle className="leading-snug [overflow-wrap:anywhere]">{request.patient_name}</MobileModalTitle>
        <MobileModalDescription>
          {request.created_at
            ? tr('askedOn', { date: formatLongDay(getClinicToday(new Date(request.created_at)), locale, today) })
            : t('treatments.calendar.status.request')}
        </MobileModalDescription>
      </MobileModalHeader>

      <MobileModalBody className="space-y-4">
        <RequestDetails request={request} today={today} canSeeContact={canSeeContact} />
        <div aria-live="polite" className="space-y-3">
          {request.is_over ? (
            <Warning><p>{tr('check.over')}</p></Warning>
          ) : canAnswer && (
            <RequestWarnings check={check} failed={failed} isRetrying={isRetrying} onRetry={() => void retry()} />
          )}
        </div>
        {patients.length > 0 && (
          <PatientChoice
            ref={patientChoice}
            name={request.patient_name}
            patients={patients}
            value={patientId}
            onChange={setChosen}
            isMissing={isChoiceMissing && patientId === undefined}
          />
        )}
        {!canAnswer && <p className="text-sm text-muted-foreground">{tr('cannotAnswer')}</p>}
        {canAnswer && (hasContact || !canSeeContact) && (
          <p className="text-sm text-muted-foreground">{tr('noMessage')}</p>
        )}
      </MobileModalBody>

      {canAnswer && (
        <div className="flex-shrink-0 border-t">
          {problem && <p role="alert" className="px-6 pt-4 text-sm text-destructive">{t(problem)}</p>}
          <MobileModalFooter>
            <Button variant="outline" aria-disabled={sending !== null} onClick={() => !sending && setIsRejecting(true)}>
              {tr('reject')}
            </Button>
            {!request.is_over && (
              <Button
                aria-disabled={!canConfirm}
                className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                onClick={() => void confirm()}
              >
                {sending === 'confirm' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                <span>{t('common.confirm')}</span>
              </Button>
            )}
          </MobileModalFooter>
        </div>
      )}

      <ConfirmDialog
        open={isRejecting}
        // It asks to close in the same touch that rejects, before `sending` changes
        onOpenChange={(open) => !isLocked.current && setIsRejecting(open)}
        title={tr('rejectTitle', { name: request.patient_name })}
        description={tr(request.is_over ? 'rejectPastDescription' : freesHour ? 'rejectDescription' : 'rejectTakenDescription')}
        onConfirm={reject}
        confirmText={tr('reject')}
        variant="destructive"
        icon={<CalendarX className="h-5 w-5 text-destructive" />}
        loading={sending === 'reject'}
      />
    </>
  )
}
