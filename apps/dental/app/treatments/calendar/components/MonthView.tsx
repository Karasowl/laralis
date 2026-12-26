'use client'

import { useContext, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { AlertTriangle, Plus } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { parseLocalDate } from '@/lib/date-utils'
import { cn } from '@/lib/utils'
import { hasOverlaps, pickShown, type CalendarDay } from '../appointments'
import { formatDay } from '../calendar-dates'
import { CanAddContext } from './AddAppointment'
import { AppointmentChip, AppointmentSigns, STATUS_STYLES } from './CalendarEvent'
import { useDayCount } from './day-count'
import { getDayTone } from './day-tone'
import { DayPanel } from './DayPanel'

/** What fits whole in a cell. The number after them says how many are left out */
const MAX_CHIPS = 2
const MAX_DOTS = 3

interface MonthViewProps {
  days: CalendarDay[]
  weekDays: string[]
  isPhone: boolean
}

export function MonthView({ days, weekDays, isPhone }: MonthViewProps) {
  const [openDate, setOpenDate] = useState<string | null>(null)
  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const opener = useRef<HTMLButtonElement | null>(null)

  const openDay = (date: string, button: HTMLButtonElement) => {
    opener.current = button
    setOpenDate(date)
    setIsPanelOpen(true)
  }

  return (
    <>
      <div className="mb-1 grid grid-cols-7 gap-0.5 md:gap-1">
        {weekDays.map((name) => (
          <div key={name} className="py-1 text-center text-xs font-medium text-muted-foreground md:py-2 md:text-sm">
            <span className="md:hidden">{name.charAt(0)}</span>
            <span className="hidden md:inline">{name}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5 md:gap-1">
        {Array.from({ length: parseLocalDate(days[0].date).getDay() }, (_, index) => (
          <div key={index} className="min-h-[44px] rounded bg-muted/30 md:min-h-[120px] md:rounded-lg" />
        ))}
        {days.map((day) => <MonthCell key={day.date} day={day} onOpen={openDay} />)}
      </div>

      <DayPanel
        day={days.find(({ date }) => date === openDate)}
        open={isPanelOpen}
        isPhone={isPhone}
        onOpenChange={setIsPanelOpen}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          opener.current?.focus()
        }}
      />
    </>
  )
}

interface MonthCellProps {
  day: CalendarDay
  onOpen: (date: string, button: HTMLButtonElement) => void
}

/** The whole cell opens the day. The appointments sit on top of that button, each one with its own link */
function MonthCell({ day, onOpen }: MonthCellProps) {
  const t = useTranslations()
  const locale = useLocale()
  const canAdd = useContext(CanAddContext)
  const countDay = useDayCount()
  const { date, isToday, appointments } = day
  const overlaps = hasOverlaps(day)
  const label = [
    formatDay(date, locale, { weekday: 'long', day: 'numeric', month: 'long' }),
    appointments && countDay(appointments),
    overlaps && t('treatments.calendar.overlapNotice'),
  ].filter(Boolean).join(', ')

  return (
    <div
      className={cn(
        'group relative min-h-[44px] rounded border p-1 transition md:min-h-[120px] md:rounded-lg md:p-2',
        'active:scale-95 md:active:scale-100',
        getDayTone(day) ?? 'border-transparent md:border-border'
      )}
    >
      <button
        type="button"
        aria-label={label}
        aria-current={isToday ? 'date' : undefined}
        onClick={(event) => onOpen(date, event.currentTarget)}
        className="absolute -inset-px rounded transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:inset-0 md:rounded-lg"
      />

      <div className="pointer-events-none relative">
        <div className="mb-0.5 flex items-center justify-center md:mb-1 md:justify-between">
          <span
            className={cn(
              'flex h-6 items-center text-xs font-medium md:text-sm',
              isToday && 'w-6 justify-center rounded-full bg-primary text-primary-foreground'
            )}
          >
            {Number(date.slice(8))}
          </span>
          <span className="hidden items-center gap-1 md:flex">
            {overlaps && <AlertTriangle aria-hidden className="h-3 w-3 text-red-500" />}
            {canAdd && appointments?.length === 0 && (
              <Plus aria-hidden className="h-4 w-4 opacity-0 transition-opacity group-hover:opacity-50" />
            )}
          </span>
        </div>

        {appointments ? (
          <>
            <div className="flex flex-wrap items-center justify-center gap-0.5 md:hidden">
              {overlaps && <AlertTriangle aria-hidden className="h-2.5 w-2.5 shrink-0 text-red-500" />}
              {pickShown(appointments, MAX_DOTS).map(({ id, status }) => (
                <span key={id} className={cn('h-1.5 w-1.5 shrink-0 rounded-full', STATUS_STYLES[status].dot)} />
              ))}
              {appointments.length > MAX_DOTS && (
                <span className="text-[10px] leading-none text-muted-foreground">{`+${appointments.length - MAX_DOTS}`}</span>
              )}
            </div>

            <div className="hidden space-y-1.5 md:block">
              {pickShown(appointments, MAX_CHIPS).map((appointment) => (
                <AppointmentChip
                  key={appointment.id}
                  appointment={appointment}
                  className="px-1 py-1.5 text-xs leading-tight xl:px-1.5"
                >
                  <span className="flex flex-wrap items-center gap-x-0.5 xl:gap-x-1">
                    <AppointmentSigns appointment={appointment} className="h-3 w-3" />
                    <span className="font-medium">
                      {appointment.time || t('treatments.calendar.noTime')}
                    </span>
                  </span>
                  {/* Who comes is what the person looks for, so it takes the lines that it needs */}
                  <span className="line-clamp-2 [overflow-wrap:anywhere]">
                    {appointment.shortName || t('common.unknown')}
                  </span>
                  {/* A narrow cell has no room for the service, and the patient goes first */}
                  <span className="sr-only text-[10px] opacity-90 xl:not-sr-only xl:block xl:truncate">
                    {appointment.serviceName || t('common.unknown')}
                  </span>
                </AppointmentChip>
              ))}
              {appointments.length > MAX_CHIPS && (
                <p className="px-1.5 text-xs font-medium text-muted-foreground">
                  {t('treatments.calendar.more', { count: appointments.length - MAX_CHIPS })}
                </p>
              )}
            </div>
          </>
        ) : (
          <Skeleton className="mx-auto h-1.5 w-4 md:h-9 md:w-full" />
        )}
      </div>
    </div>
  )
}
