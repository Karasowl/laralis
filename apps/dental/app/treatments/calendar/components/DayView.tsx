'use client'

import { useMemo, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { hasOverlaps, isRequest, toDaySchedule, type CalendarAppointment, type CalendarDay } from '../appointments'
import { AddAppointment, FreeSpace, FreeSpaceSign } from './AddAppointment'
import { AppointmentChip, AppointmentRow, AppointmentSigns, StatusBadge } from './CalendarEvent'
import { LoadingRows, OverlapNotice } from './CalendarNotices'

export function DayView({ day }: { day: CalendarDay }) {
  const t = useTranslations()
  const { date, appointments } = day
  const schedule = useMemo(() => toDaySchedule(appointments ?? []), [appointments])

  if (!appointments) return <LoadingRows />

  return (
    <div className="space-y-2">
      {hasOverlaps(day) && <OverlapNotice />}

      <div
        className={cn(
          'hidden overflow-hidden rounded-lg border md:block',
          hasOverlaps(day) && 'border-red-300 dark:border-red-800'
        )}
      >
        {schedule.untimed.length > 0 && (
          <SlotRow label={t('treatments.calendar.noTime')} appointments={schedule.untimed} className="min-h-[48px]" />
        )}
        {schedule.slots.map(({ time, appointments: starting, busyUntil }) => (
          <SlotRow
            key={time}
            label={time}
            appointments={starting}
            busyUntil={busyUntil}
            isHalfHour={time.endsWith(':30')}
            freeSpace={<FreeSpace date={date} time={time} />}
          />
        ))}
      </div>

      <div className="space-y-3 md:hidden">
        {appointments.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">{t('settings.calendar.noAppointments')}</p>
        )}
        {appointments.map((appointment) => (
          <AppointmentRow key={appointment.id} appointment={appointment} detailed />
        ))}
        <AddAppointment date={date} />
      </div>
    </div>
  )
}

interface SlotRowProps {
  label: string
  appointments: CalendarAppointment[]
  /** HH:MM, when an appointment of a previous row is still there */
  busyUntil?: string
  isHalfHour?: boolean
  /** What schedules at this hour. The appointments without an hour have none */
  freeSpace?: ReactNode
  className?: string
}

function SlotRow({ label, appointments, busyUntil, isHalfHour, freeSpace, className }: SlotRowProps) {
  const t = useTranslations()
  const overlaps = appointments.some(({ hasOverlap }) => hasOverlap)

  return (
    <div
      className={cn(
        'group relative flex border-b last:border-b-0',
        isHalfHour ? 'min-h-[40px]' : 'min-h-[48px]',
        overlaps && 'bg-red-50/50 dark:bg-red-900/10',
        className
      )}
    >
      {freeSpace}

      <div
        className={cn(
          'pointer-events-none relative w-20 shrink-0 border-r p-2',
          isHalfHour ? 'pt-1 text-xs' : 'text-sm font-medium',
          overlaps ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'
        )}
      >
        <span className="flex items-center gap-1">
          {overlaps && <AlertTriangle aria-hidden className="h-3 w-3 text-red-500" />}
          <span>{label}</span>
        </span>
      </div>

      <div className="pointer-events-none relative min-w-0 flex-1 space-y-1.5 p-1.5">
        {freeSpace && !busyUntil && appointments.length === 0 && (
          <FreeSpaceSign className="absolute right-2 top-1/2 -translate-y-1/2" />
        )}
        {busyUntil && (
          <p className="rounded bg-amber-100/50 px-2 py-1.5 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
            {t('treatments.calendar.busyUntil', { time: busyUntil })}
          </p>
        )}
        {appointments.map((appointment) => (
          <AppointmentChip key={appointment.id} appointment={appointment} className="p-2">
            <div className="flex items-center gap-2">
              <AppointmentSigns appointment={appointment} className="h-4 w-4" />
              {appointment.time && <span className="font-medium">{appointment.time}</span>}
              <span className="min-w-0 [overflow-wrap:anywhere]">{appointment.patientName || t('common.unknown')}</span>
              {isRequest(appointment) && <StatusBadge status="request" className="ml-auto" />}
              <Badge variant="secondary" className={cn('whitespace-nowrap text-xs', !isRequest(appointment) && 'ml-auto')}>
                {t('treatments.calendar.minutes', { count: appointment.minutes })}
              </Badge>
            </div>
            <span className="block text-sm opacity-90">{appointment.serviceName || t('common.unknown')}</span>
          </AppointmentChip>
        ))}
      </div>
    </div>
  )
}
