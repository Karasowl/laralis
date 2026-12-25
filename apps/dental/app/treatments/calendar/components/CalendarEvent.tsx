'use client'

import { createContext, useContext, type ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { AlertTriangle, CheckCircle, ChevronRight, Clock, Inbox, Undo2, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { isRequest, type CalendarAppointment, type CalendarStatus } from '../appointments'

/** One sign and one color for each status, the same in every view and in the legend */
export const STATUS_STYLES: Record<CalendarStatus, { icon: typeof Clock; tone: string; dot: string; chip: string }> = {
  request: {
    icon: Inbox,
    tone: 'text-violet-700 dark:text-violet-300',
    dot: 'bg-violet-600 dark:bg-violet-400',
    chip: 'border-2 border-violet-500 bg-violet-100 text-violet-900 dark:border-violet-400 dark:bg-violet-900/40 dark:text-violet-100',
  },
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

/** Opens a request in its window. The button is where the cursor goes back when it closes */
export type OpenRequest = (id: string, button: HTMLElement) => void
export const OpenRequestContext = createContext<OpenRequest>(() => {})

/** An appointment opens in the treatments screen, and a request in its own window */
export function EventTarget({ appointment, title, className, onOpen, children }: {
  appointment: CalendarAppointment
  title?: string
  className: string
  /** Before leaving to the treatments screen */
  onOpen?: () => void
  children: ReactNode
}) {
  const openRequest = useContext(OpenRequestContext)

  if (isRequest(appointment)) {
    return (
      <button
        type="button"
        title={title}
        aria-haspopup="dialog"
        onClick={(event) => openRequest(appointment.id, event.currentTarget)}
        className={cn('w-full text-left', className)}
      >
        {children}
      </button>
    )
  }

  return (
    <Link href={getEditHref(appointment.id)} prefetch={false} title={title} onClick={onOpen} className={className}>
      {children}
    </Link>
  )
}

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
      {/* The one that is not closed already says it in words next to its name */}
      {!appointment.isUnclosed && (
        <span className="sr-only">{t(`treatments.calendar.status.${appointment.status}`)}</span>
      )}
    </>
  )
}

export function StatusBadge({ status, isUnclosed, className }: {
  status: CalendarStatus
  /** Its day already passed, so "pending" would read as if it were still to come */
  isUnclosed?: boolean
  className?: string
}) {
  const t = useTranslations()

  return (
    <Badge variant="outline" className={cn('whitespace-nowrap', STATUS_STYLES[status].chip, className)}>
      {t(isUnclosed ? 'treatments.states.unclosed' : `treatments.calendar.status.${status}`)}
    </Badge>
  )
}

/** An appointment inside the grid. Each view writes its own lines */
export function AppointmentChip({ appointment, className, children }: {
  appointment: CalendarAppointment
  className: string
  children: ReactNode
}) {
  const t = useTranslations()
  const { time, patientName, serviceName, status, isUpcoming, isUnclosed, hasOverlap } = appointment

  return (
    <EventTarget
      appointment={appointment}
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
      {isUnclosed && (
        <span className="mt-0.5 block text-[10px] font-semibold">{t('treatments.states.unclosed')}</span>
      )}
    </EventTarget>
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
  const { time, minutes, patientName, serviceName, status, isUpcoming, isUnclosed, hasOverlap } = appointment

  return (
    <EventTarget
      appointment={appointment}
      onOpen={onOpen}
      className={cn(
        'flex items-center gap-3 rounded-lg bg-card transition-colors active:bg-muted/50',
        detailed ? 'p-4' : 'p-3',
        isUpcoming ? 'border-2 border-dashed' : 'border',
        isRequest(appointment) && 'border-2 border-violet-500 dark:border-violet-400',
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
        {(detailed || isUnclosed) && <StatusBadge status={status} isUnclosed={isUnclosed} className={detailed ? 'mt-2' : 'mt-1'} />}
      </div>

      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
    </EventTarget>
  )
}
