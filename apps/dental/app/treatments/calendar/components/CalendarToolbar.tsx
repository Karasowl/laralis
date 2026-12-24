'use client'

import { useLocale, useTranslations } from 'next-intl'
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { APPOINTMENT_STATUSES, type CalendarStatus } from '../appointments'
import { formatPeriod } from '../calendar-dates'
import { VIEW_MODES, type ViewMode } from '../calendar-query'
import { STATUS_STYLES } from './CalendarEvent'

const VIEW_LABELS: Record<ViewMode, string> = { month: 'viewMonth', week: 'viewWeek', day: 'viewDay' }

interface CalendarToolbarProps {
  view: ViewMode
  /** The days on screen */
  dates: string[]
  onStep: (step: 1 | -1) => void
  onToday: () => void
  onViewChange: (view: ViewMode) => void
}

export function CalendarToolbar({ view, dates, onStep, onToday, onViewChange }: CalendarToolbarProps) {
  const t = useTranslations()
  const locale = useLocale()

  return (
    <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="flex items-center justify-between gap-2 md:justify-start">
        <div className="flex items-center gap-1 md:gap-2">
          <Button
            variant="outline"
            size="icon"
            className="[@media(pointer:fine)]:h-10 [@media(pointer:fine)]:w-10"
            aria-label={t(`treatments.calendar.previous.${view}`)}
            onClick={() => onStep(-1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="[@media(pointer:fine)]:h-10 [@media(pointer:fine)]:w-10"
            aria-label={t(`treatments.calendar.next.${view}`)}
            onClick={() => onStep(1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="outline" className="px-3 [@media(pointer:fine)]:h-10" onClick={onToday}>
            {t('common.today')}
          </Button>
        </div>

        <h2 aria-live="polite" className="text-right text-base font-semibold first-letter:uppercase md:hidden">
          {formatPeriod(dates, view, locale, 'short')}
        </h2>
      </div>

      <h2 aria-live="polite" className="hidden flex-1 text-center text-xl font-semibold first-letter:uppercase md:block">
        {formatPeriod(dates, view, locale)}
      </h2>

      <div className="flex w-full overflow-hidden rounded-lg border md:w-auto">
        {VIEW_MODES.map((mode) => (
          <Button
            key={mode}
            variant={view === mode ? 'default' : 'ghost'}
            aria-pressed={view === mode}
            className="flex-1 rounded-none px-4 text-xs md:flex-none md:text-sm [@media(pointer:fine)]:h-10"
            onClick={() => onViewChange(mode)}
          >
            {t(`settings.calendar.${VIEW_LABELS[mode]}`)}
          </Button>
        ))}
      </div>
    </div>
  )
}

interface StatusLegendProps {
  view: ViewMode
  showRequests: boolean
  showOverlap: boolean
}

/** What each sign means. The month on a phone only has room for dots, the rest carries the icons */
export function StatusLegend({ view, showRequests, showOverlap }: StatusLegendProps) {
  const t = useTranslations()
  const statuses: CalendarStatus[] = [...(showRequests ? ['request' as const] : []), ...APPOINTMENT_STATUSES]

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 md:gap-3">
      {statuses.map((status) => {
        const { icon: Icon, tone, dot } = STATUS_STYLES[status]
        return (
          <Badge key={status} variant="outline" className="gap-1 text-xs">
            {view === 'month' && <span className={cn('h-2 w-2 rounded-full md:hidden', dot)} />}
            <Icon aria-hidden className={cn('h-3 w-3', tone, view === 'month' && 'hidden md:block')} />
            {t(`treatments.calendar.status.${status}`)}
          </Badge>
        )
      })}
      {showOverlap && (
        <Badge variant="outline" className="gap-1 text-xs">
          <AlertTriangle aria-hidden className="h-3 w-3 text-red-500" />
          {t('settings.calendar.hasConflict')}
        </Badge>
      )}
    </div>
  )
}
