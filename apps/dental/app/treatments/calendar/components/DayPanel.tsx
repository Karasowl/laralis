'use client'

import { useLocale, useTranslations } from 'next-intl'
import type { CalendarDay } from '../appointments'
import { formatDay } from '../calendar-dates'
import { AddAppointment } from './AddAppointment'
import { AppointmentRow } from './CalendarEvent'
import { LoadingRows } from './CalendarNotices'
import { useDayCount } from './day-count'
import { SidePanel } from './SidePanel'

interface DayPanelProps {
  day: CalendarDay | undefined
  open: boolean
  isPhone: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
}

/** Every appointment of the day touched in the month */
export function DayPanel({ day, open, isPhone, onOpenChange, onCloseAutoFocus }: DayPanelProps) {
  const t = useTranslations('common')
  const locale = useLocale()
  const countDay = useDayCount()
  if (!day) return null

  const { date, appointments } = day
  const close = () => onOpenChange(false)

  return (
    <SidePanel
      title={formatDay(date, locale, { weekday: 'long', day: 'numeric', month: 'long' })}
      description={appointments ? countDay(appointments) : t('loading')}
      isPhone={isPhone}
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {appointments?.map((appointment) => (
        <AppointmentRow key={appointment.id} appointment={appointment} detailed onOpen={close} />
      )) ?? <LoadingRows />}
      <AddAppointment date={date} onOpen={close} />
    </SidePanel>
  )
}
