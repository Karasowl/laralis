'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ChevronLeft } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { sendBooking, type BookingError } from '../booking-api'
import { createBookingFormSchema, type BookingFormValues } from '../booking-form'
import { startFormRequest } from '../booking-form-request'
import { getContact, saveReceipt } from '../booking-receipt'
import type { PublicClinic, PublicService } from '../types'
import { useBookingStep } from '../use-booking-step'
import type { SentBooking } from '../use-sent-booking'
import { BookingProgress, STEP_TITLES } from './BookingProgress'
import { DateTimeStep } from './DateTimeStep'
import { DetailsStep } from './DetailsStep'
import { Notice } from './Notice'
import { ServiceStep } from './ServiceStep'

interface BookingFlowProps {
  clinic: PublicClinic
  /** It takes the place of the confirmation of another one */
  startsAtTitle: boolean
  onSent: (booking: SentBooking) => void
}

/** Everything that was chosen and written lives here, so no step can lose it */
export function BookingFlow({ clinic, startsAtTitle, onSent }: BookingFlowProps) {
  const t = useTranslations()
  const config = clinic.booking_config

  const [service, setService] = useState<PublicService | null>(null)
  const [date, setDate] = useState<string | null>(null)
  const [time, setTime] = useState<string | null>(null)
  const [error, setError] = useState<BookingError | null>(null)
  const [sending, setSending] = useState(false)
  const inFlight = useRef(false)
  const [formRequest] = useState(() => startFormRequest(clinic.id))

  const { step, goTo, goBackFrom } = useBookingStep(!service ? 'service' : date && time ? 'info' : 'datetime')
  const heading = useStepFocus(step, startsAtTitle)

  const schema = useMemo(() => createBookingFormSchema(config), [config])
  const form = useForm<BookingFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', phone: '', notes: '' },
  })

  const selectService = (next: PublicService) => {
    // Another service may last longer, so the times have to be asked again
    if (next.id !== service?.id) {
      setDate(null)
      setTime(null)
    }
    setError(null)
    setService(next)
    goTo('datetime')
  }

  const selectDate = (next: string) => {
    setError(null)
    setDate(next)
    setTime(null)
  }

  const selectTime = (next: string) => {
    setError(null)
    setTime(next)
    goTo('info')
  }

  const send = async (values: BookingFormValues) => {
    // The button turns off one moment after the touch, and a second touch fits in there
    if (inFlight.current || !service || !date || !time) return
    inFlight.current = true
    setSending(true)
    setError(null)

    const result = await sendBooking({
      request_id: formRequest.id,
      attempt: formRequest.nextTry(),
      clinic_id: clinic.id,
      service_id: service.id,
      patient_name: values.name,
      patient_email: values.email || null,
      patient_phone: values.phone || null,
      patient_notes: values.notes || null,
      requested_date: date,
      requested_time: time,
    })

    inFlight.current = false
    setSending(false)
    if ('id' in result) {
      formRequest.finish()
      const receipt = {
        service: service.name,
        date,
        time,
        contact: getContact(values),
        clinicName: clinic.name,
        clinicAddress: clinic.address,
        clinicPhone: clinic.phone,
        clinicMessage: config.confirmation_message ?? null,
      }
      saveReceipt(result.id, receipt)
      onSent({ id: result.id, receipt })
      return
    }

    setError(result.error)
    if (result.error.needsAnotherTime) {
      setTime(null)
      goBackFrom('info')
    }
  }

  return (
    <>
      <BookingProgress step={step} />

      <div className="mb-4 flex items-center gap-2">
        {step !== 'service' && (
          <Button type="button" variant="ghost" className="-ml-2 shrink-0 px-2" onClick={() => goBackFrom(step)}>
            <ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />
            {t('booking.actions.back')}
          </Button>
        )}
        <h2 ref={heading} tabIndex={-1} className="min-w-0 text-lg font-medium outline-none">{t(STEP_TITLES[step])}</h2>
      </div>

      {step === 'datetime' && error?.needsAnotherTime && <Notice className="mb-4">{t(error.message)}</Notice>}

      {step === 'service' && <ServiceStep services={clinic.services} selectedId={service?.id} onSelect={selectService} />}

      {step === 'datetime' && service && (
        <DateTimeStep
          clinic={clinic}
          service={service}
          requestId={formRequest.id}
          date={date}
          time={time}
          onDate={selectDate}
          onTime={selectTime}
        />
      )}

      {step === 'info' && service && date && time && (
        <DetailsStep
          form={form}
          config={config}
          service={service}
          date={date}
          time={time}
          sending={sending}
          error={error?.message}
          onSubmit={form.handleSubmit(send)}
        />
      )}
    </>
  )
}

/** A new step starts at its title, also for whoever goes by keyboard or listens to the page */
function useStepFocus(step: string, startsAtTitle: boolean) {
  const heading = useRef<HTMLHeadingElement>(null)
  const shown = useRef(startsAtTitle ? null : step)

  useEffect(() => {
    if (shown.current === step) return
    shown.current = step
    window.scrollTo({ top: 0, behavior: 'instant' })
    heading.current?.focus({ preventScroll: true })
  }, [step])

  return heading
}
