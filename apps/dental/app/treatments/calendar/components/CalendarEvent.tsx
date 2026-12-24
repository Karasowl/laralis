'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { AlertTriangle, CheckCircle, ChevronRight, Clock, Undo2, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { AppointmentStatus, CalendarAppointment } from '../appointments'

/** One sign and one color for each status, the same in every view and in the legend */
export const STATUS_STYLES: Record<AppointmentStatus, { icon: typeof Clock; tone: string; dot: string; chip: string }> = {
  pending: {
    icon: Clock,
    tone: 'text-amber-600 dark:text-amber-400',
    dot: 'bg-amber-500',
    chip: 'border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-200',
  },
  completed: {
    icon: CheckCircle,
    tone: 'text-emerald-600 dark:text-emerald-400',
    dot: 'bg-emerald-500',
    chip: 'border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200',
  },
  cancelled: {
    icon: XCircle,
    tone: 'text-gray-500 dark:text-gray-400',
    dot: 'bg-gray-400',
    chip: 'border-gray-200 bg-gray-100 text-gray-600 dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-400',
  },
  refunded: {
    icon: Undo2,
    tone: 'text-orange-700 dark:text-orange-400',
    dot: 'bg-orange-700 dark:bg-orange-600',
    chip: 'border border-orange-500 bg-orange-50 text-orange-800 dark:bg-orange-950/30 dark:text-orange-400',
  },
}

export const getEditHref = (id: string) => `/treatments?edit=${id}`

/** The sign of the status, and before it the warning when the appointment overlaps another one */
export function AppointmentSigns({ appointment, tinted, className }: {
  appointment: CalendarAppointment
  /** With the color of the status, for the places that do not have it in the background */
  tinted?: boolean
  className: string
}) {
  const t = useTranslations()
  const { icon: Icon, tone } = STATUS_STYLES[appointment.status]

  return (
    <>
      {appointment.hasOverlap && (
        <>
          <AlertTriangle aria-hidden className={cn('shrink-0 text-red-500', className)} />
          <span className="sr-only">{t('settings.calendar.hasConflict')}</span>
        </>
      )}
      <Icon aria-hidden className={cn('shrink-0', tinted && tone, className)} />
      <span className="sr-only">{t(`treatments.calendar.status.${appointment.status}`)}</span>
    </>
  )
}

export function StatusBadge({ status, className }: { status: AppointmentStatus; className?: string }) {
  const t = useTranslations()

  return (
    <Badge variant="outline" className={cn('whitespace-nowrap', STATUS_STYLES[status].chip, className)}>
      {t(`treatments.calendar.status.${status}`)}
    </Badge>
  )
}

/** An appointment inside the grid. Each view writes its own lines */
export function AppointmentChip({ appointment, className, children }: {
  appointment: CalendarAppointment
  className: string
  children: ReactNode
}) {
  const { id, time, patientName, serviceName, status, isUpcoming, hasOverlap } = appointment

  return (
    <Link
      href={getEditHref(id)}
      prefetch={false}
      title={[time, patientName, serviceName].filter(Boolean).join(', ')}
      className={cn(
        // The cell under it is a button or a link of its own, and lets every touch pass
        'pointer-events-auto block rounded transition-opacity hover:opacity-80',
        STATUS_STYLES[status].chip,
        isUpcoming && 'border-2 border-dashed',
        hasOverlap && 'ring-2 ring-red-400 ring-offset-1 ring-offset-background',
        className
      )}
    >
      {children}
    </Link>
  )
}

/** An appointment in the lists of the phone and of the day panel */
export function AppointmentRow({ appointment, detailed, onOpen }: {
  appointment: CalendarAppointment
  /** Bigger, and with the status in words */
  detailed?: boolean
  onOpen?: () => void
}) {
  const t = useTranslations()
  const { id, time, minutes, patientName, serviceName, status, isUpcoming, hasOverlap } = appointment

  return (
    <Link
      href={getEditHref(id)}
      prefetch={false}
      onClick={onOpen}
      className={cn(
        'flex items-center gap-3 rounded-lg bg-card transition-colors active:bg-muted/50',
        detailed ? 'p-4' : 'p-3',
        isUpcoming ? 'border-2 border-dashed' : 'border',
        hasOverlap && 'border-red-300 bg-red-50/50 dark:border-red-800 dark:bg-red-900/20'
      )}
    >
      <span className={cn('min-h-[40px] w-1 shrink-0 self-stretch rounded-full', STATUS_STYLES[status].dot)} />

      <span className="flex w-14 shrink-0 flex-col items-center text-center">
        <span className={cn(detailed && time ? 'text-lg font-bold' : 'text-sm font-semibold')}>
          {time || t('treatments.calendar.noTime')}
        </span>
        <span className="text-xs text-muted-foreground">{t('treatments.calendar.minutes', { count: minutes })}</span>
      </span>

      <div className="min-w-0 flex-1">
        <span className="flex items-start gap-2">
          <AppointmentSigns appointment={appointment} tinted className={cn('mt-1', detailed ? 'h-4 w-4' : 'h-3 w-3')} />
          <span className={cn('min-w-0 [overflow-wrap:anywhere]', detailed ? 'font-semibold' : 'text-sm font-medium')}>
            {patientName || t('common.unknown')}
          </span>
        </span>
        <span className={cn('line-clamp-2 text-muted-foreground', detailed ? 'text-sm' : 'text-xs')}>
          {serviceName || t('common.unknown')}
        </span>
        {detailed && <StatusBadge status={status} className="mt-2" />}
      </div>

      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  )
}
