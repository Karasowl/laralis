'use client'

import { useState } from 'react'
import { useLocale } from 'next-intl'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { toIntlLocale } from '../booking-calendar'
import { BLUE_TEXT } from '../styles'
import type { PublicClinic, PublicService } from '../types'
import { useAvailability } from '../use-availability'
import { BookingCalendar } from './BookingCalendar'
import { TimeSlots } from './TimeSlots'

interface DateTimeStepProps {
  clinic: PublicClinic
  service: PublicService
  requestId?: string
  date: string | null
  time: string | null
  onDate: (date: string) => void
  onTime: (time: string) => void
}

export function DateTimeStep({ clinic, service, requestId, date, time, onDate, onTime }: DateTimeStepProps) {
  const locale = useLocale()
  const [touched, setTouched] = useState(false)
  // Asked again every time this step opens, so a time that was just taken is not offered twice
  const availability = useAvailability({ clinicId: clinic.id, serviceId: service.id, date, requestId })

  const selectDate = (next: string) => {
    setTouched(true)
    onDate(next)
  }

  return (
    <div className="space-y-6">
      <p className="flex items-start justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 dark:bg-primary/10">
        <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{service.name}</span>
        <span className={cn('shrink-0', BLUE_TEXT)}>{formatCurrency(service.price_cents, toIntlLocale(locale))}</span>
      </p>

      <BookingCalendar
        rules={clinic.booking_config}
        durationMinutes={service.duration_minutes}
        selected={date}
        onSelect={selectDate}
      />

      {date && (
        <TimeSlots date={date} availability={availability} selected={time} reveal={touched} onSelect={onTime} />
      )}
    </div>
  )
}
