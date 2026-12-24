'use client'

import { useLocale, useTranslations } from 'next-intl'
import { AlertTriangle } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { hasOverlaps, type CalendarDay } from '../appointments'
import { formatDay } from '../calendar-dates'
import { AddAppointment, FreeSpace, FreeSpaceSign } from './AddAppointment'
import { AppointmentChip, AppointmentRow, AppointmentSigns } from './CalendarEvent'
import { getDayTone } from './day-tone'

interface WeekViewProps {
  days: CalendarDay[]
  weekDays: string[]
}

const dayNumber = (date: string) => Number(date.slice(8))

export function WeekView({ days, weekDays }: WeekViewProps) {
  return (
    <>
      <div className="hidden md:block">
        <div className="mb-1 grid grid-cols-7 gap-1">
          {days.map(({ date, isToday }, index) => (
            <div key={date} aria-current={isToday ? 'date' : undefined} className="text-center">
              <div className="text-sm font-medium text-muted-foreground">{weekDays[index]}</div>
              <div className={cn('text-lg font-semibold', isToday && 'text-primary')}>{dayNumber(date)}</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((day) => <WeekColumn key={day.date} day={day} />)}
        </div>
      </div>

      <div className="space-y-4 md:hidden">
        {days.map((day, index) => <WeekDayList key={day.date} day={day} weekDay={weekDays[index]} />)}
      </div>
    </>
  )
}

function WeekColumn({ day }: { day: CalendarDay }) {
  const t = useTranslations()

  return (
    <div className={cn('group relative min-h-[200px] rounded-lg border p-2', getDayTone(day) ?? 'border-border')}>
      <FreeSpace date={day.date} className="rounded-lg" />

      <div className="pointer-events-none relative">
        <div className="mb-1 flex h-5 items-center justify-between">
          {hasOverlaps(day) && <AlertTriangle aria-hidden className="h-3 w-3 text-red-500" />}
          <FreeSpaceSign className="ml-auto" />
        </div>

        <div className="space-y-1.5">
          {day.appointments?.map((appointment) => (
            <AppointmentChip key={appointment.id} appointment={appointment} className="px-1 py-2 text-xs xl:px-2">
              <span className="flex flex-wrap items-center gap-x-0.5 xl:gap-x-1">
                <AppointmentSigns appointment={appointment} className="h-3 w-3" />
                <span className="font-medium">{appointment.time || t('treatments.calendar.noTime')}</span>
              </span>
              <span className="line-clamp-2 [overflow-wrap:anywhere]">
                {appointment.patientName || t('common.unknown')}
              </span>
              <span className="block truncate text-[10px] opacity-90">
                {appointment.serviceName || t('common.unknown')}
              </span>
            </AppointmentChip>
          )) ?? [0, 1].map((key) => <Skeleton key={key} className="h-14 w-full" />)}
        </div>
      </div>
    </div>
  )
}

function WeekDayList({ day, weekDay }: { day: CalendarDay; weekDay: string }) {
  const t = useTranslations()
  const locale = useLocale()
  const { date, isToday, appointments } = day

  return (
    <div>
      {/* Stays under the header of the app while its appointments go by, or nobody knows whose day they are */}
      <div className="sticky top-16 z-10 mb-2 flex items-center gap-3 bg-card">
        <div
          aria-hidden
          className={cn(
            'flex h-[44px] min-w-[44px] flex-col items-center justify-center rounded-lg px-1',
            isToday ? 'bg-primary text-primary-foreground' : 'bg-muted'
          )}
        >
          <span className="text-xs font-medium uppercase">{weekDay}</span>
          <span className="text-lg font-bold leading-none">{dayNumber(date)}</span>
        </div>
        <div className="flex-1">
          <h3 aria-current={isToday ? 'date' : undefined} className={cn('text-sm font-medium', isToday && 'text-primary')}>
            <span className="sr-only">{weekDay} </span>
            <span>{formatDay(date, locale, { day: 'numeric', month: 'long' })}</span>
          </h3>
          {appointments && appointments.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {t('settings.calendar.appointmentsCount', { count: appointments.length })}
            </p>
          )}
        </div>
        {hasOverlaps(day) && <AlertTriangle aria-hidden className="h-4 w-4 text-red-500" />}
      </div>

      <div className="space-y-2">
        {appointments?.map((appointment) => <AppointmentRow key={appointment.id} appointment={appointment} />)
          ?? <Skeleton className="h-16 w-full" />}
        <AddAppointment date={date} />
      </div>
    </div>
  )
}
