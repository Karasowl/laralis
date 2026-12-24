'use client'

import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { Card, CardContent } from '@/components/ui/card'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useAllowed } from '@/lib/patients/use-allowed'
import { getLocalDateISO } from '@/lib/utils'
import { hasOverlaps, toCalendarDay } from '../appointments'
import { getVisibleDays, stepDate } from '../calendar-dates'
import { useCalendarState } from '../calendar-query'
import { useMonthTreatments } from '../use-month-treatments'
import { KeepPlace } from '../../components/KeepPlace'
import { CanAddContext } from './AddAppointment'
import { LoadFailed } from './CalendarNotices'
import { CalendarToolbar, StatusLegend } from './CalendarToolbar'
import { DayView } from './DayView'
import { MonthView } from './MonthView'
import { TodayAppointments } from './TodayAppointments'
import { WeekView } from './WeekView'

const WEEK_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

const isSameMonth = (one: string, other: string) => one.slice(0, 7) === other.slice(0, 7)

export function TreatmentsCalendar() {
  const t = useTranslations()
  const isWide = useMediaQuery('(min-width: 768px)')
  const isAllowed = useAllowed()
  const today = getLocalDateISO()
  const [{ view, date }, update] = useCalendarState(today)
  const dates = useMemo(() => getVisibleDays(date, view), [date, view])

  // One request when the three are the same month. Only a week can belong to two, and a phone has no card of today
  const firstMonth = useMonthTreatments(dates[0])
  const lastMonth = useMonthTreatments(dates[dates.length - 1])
  const todayMonth = useMonthTreatments(isWide ? today : dates[0])
  const days = useMemo(
    () => dates.map((day) =>
      toCalendarDay(day, isSameMonth(day, dates[0]) ? firstMonth.treatments : lastMonth.treatments, today)
    ),
    [dates, firstMonth.treatments, lastMonth.treatments, today]
  )

  const months = isSameMonth(dates[0], dates[dates.length - 1]) ? [firstMonth] : [firstMonth, lastMonth]
  const failedMonths = months.filter(({ failed }) => failed)
  const isLoading = days.some(({ appointments }) => appointments === null)
  const weekDays = WEEK_DAYS.map((name) => t(`time.workingDays.days.${name}.short`))

  return (
    <CanAddContext.Provider value={isAllowed('treatments.create')}>
      <KeepPlace ready={!isLoading} />
      <Card>
        <CardContent className="p-3 md:p-4">
          <CalendarToolbar
            view={view}
            dates={dates}
            onStep={(step) => update((current) => ({ date: stepDate(current.date, current.view, step) }))}
            onToday={() => update(() => ({ date: today }))}
            onViewChange={(next) => update(() => ({ view: next }))}
          />
          <StatusLegend view={view} showOverlap={days.some(hasOverlaps)} />

          {failedMonths.length > 0 ? (
            <LoadFailed
              isRetrying={failedMonths.some(({ isRetrying }) => isRetrying)}
              onRetry={() => failedMonths.forEach(({ retry }) => void retry())}
            />
          ) : (
            <div aria-busy={isLoading}>
              {isLoading && <span role="status" className="sr-only">{t('common.loading')}</span>}
              {view === 'month' && <MonthView days={days} weekDays={weekDays} isPhone={!isWide} />}
              {view === 'week' && <WeekView days={days} weekDays={weekDays} />}
              {view === 'day' && <DayView day={days[0]} />}
            </div>
          )}
        </CardContent>
      </Card>

      {/* When both failed, the message above is enough */}
      {isWide && !(failedMonths.length > 0 && todayMonth.failed) && (
        <TodayAppointments
          day={toCalendarDay(today, todayMonth.treatments, today)}
          failed={todayMonth.failed}
          isRetrying={todayMonth.isRetrying}
          onRetry={todayMonth.retry}
        />
      )}
    </CanAddContext.Provider>
  )
}
