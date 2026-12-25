'use client'

import { useTranslations } from 'next-intl'
import { AlertTriangle, Calendar, Clock, User } from 'lucide-react'
import { OwedNote } from '@/app/patients/components/OwedBadges'
import { Card, CardContent } from '@/components/ui/card'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { hasOverlaps, type CalendarAppointment, type CalendarDay } from '../appointments'
import { EventTarget, StatusBadge } from './CalendarEvent'
import { LoadFailed, LoadingRows, OverlapNotice } from './CalendarNotices'

interface TodayAppointmentsProps {
  day: CalendarDay
  failed: boolean
  isRetrying: boolean
  onRetry: () => void
}

/** Today, whatever the calendar above is showing */
export function TodayAppointments({ day, failed, isRetrying, onRetry }: TodayAppointmentsProps) {
  const t = useTranslations()
  const { appointments } = day

  return (
    <Card>
      <CardContent className="p-4">
        <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold">
          <Calendar className="h-5 w-5" />
          {t('common.today')}
        </h3>

        {failed ? (
          <LoadFailed isRetrying={isRetrying} onRetry={onRetry} className="p-4" />
        ) : !appointments ? (
          <LoadingRows />
        ) : appointments.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('treatments.calendar.emptyToday')}</p>
        ) : (
          <div className="space-y-3">
            {hasOverlaps(day) && <OverlapNotice />}
            {appointments.map((appointment) => <TodayRow key={appointment.id} appointment={appointment} />)}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function TodayRow({ appointment }: { appointment: CalendarAppointment }) {
  const t = useTranslations()
  const { time, minutes, patientName, serviceName, priceCents, owed, status, hasOverlap } = appointment

  return (
    <EventTarget
      appointment={appointment}
      className={cn(
        'flex items-center justify-between gap-4 rounded-lg border p-3 transition-colors hover:bg-muted/50',
        hasOverlap && 'border-red-300 bg-red-50/50 dark:border-red-800 dark:bg-red-900/20'
      )}
    >
      <span className="flex min-w-0 items-center gap-4">
        {hasOverlap && (
          <>
            <AlertTriangle aria-hidden className="h-4 w-4 shrink-0 text-red-500" />
            <span className="sr-only">{t('settings.calendar.hasConflict')}</span>
          </>
        )}
        <span className="flex shrink-0 items-center gap-1 text-sm font-medium">
          <Clock aria-hidden className="h-4 w-4" />
          <span>{time || t('treatments.calendar.noTime')}</span>
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <User aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="font-medium [overflow-wrap:anywhere]">{patientName || t('common.unknown')}</span>
          </span>
          <span className="block text-sm text-muted-foreground">
            {`${serviceName || t('common.unknown')} - ${t('treatments.calendar.minutes', { count: minutes })}`}
          </span>
        </span>
      </span>
      <div className="flex shrink-0 flex-col items-end gap-x-3 gap-y-1 sm:flex-row sm:items-center">
        <span className="text-right text-sm font-medium">
          <span className="block">{formatCurrency(priceCents)}</span>
          <OwedNote {...owed} />
        </span>
        <StatusBadge status={status} />
      </div>
    </EventTarget>
  )
}
