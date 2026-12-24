'use client'

import { useCallback, useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { Card, CardContent } from '@/components/ui/card'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useAllowed } from '@/lib/patients/use-allowed'
import { hasOverlaps, isRequest, toCalendarDay } from '../appointments'
import { getVisibleDays, stepDate } from '../calendar-dates'
import { useCalendarState } from '../calendar-query'
import { useBookingRequests } from '../use-booking-requests'
import { useMonthTreatments } from '../use-month-treatments'
import { useRequestWindow } from '../use-request-window'
import { useToday } from '../use-today'
import { KeepPlace } from '../../components/KeepPlace'
import { CanAddContext } from './AddAppointment'
import { BookingRequests } from './BookingRequests'
import { OpenRequestContext } from './CalendarEvent'
import { LoadFailed } from './CalendarNotices'
import { CalendarToolbar, StatusLegend } from './CalendarToolbar'
import { DayView } from './DayView'
import { MonthView } from './MonthView'
import { RequestWindow } from './RequestWindow'
import { TodayAppointments } from './TodayAppointments'
import { WeekView } from './WeekView'

const WEEK_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

const isSameMonth = (one: string, other: string) => one.slice(0, 7) === other.slice(0, 7)

export function TreatmentsCalendar() {
  const t = useTranslations()
  const isWide = useMediaQuery('(min-width: 768px)')
  const isAllowed = useAllowed()
  const today = useToday()
  const [{ view, date }, update] = useCalendarState(today)
  const dates = useMemo(() => getVisibleDays(date, view), [date, view])

  // One request when the three are the same month. Only a week can belong to two, and a phone has no card of today
  const firstMonth = useMonthTreatments(dates[0])
  const lastMonth = useMonthTreatments(dates[dates.length - 1])
  const todayMonth = useMonthTreatments(isWide ? today : dates[0])
  const online = useBookingRequests()
  const requests = online.requests ?? undefined
  const days = useMemo(
    () => dates.map((day) =>
      toCalendarDay(day, isSameMonth(day, dates[0]) ? firstMonth.treatments : lastMonth.treatments, today, requests)
    ),
    [dates, firstMonth.treatments, lastMonth.treatments, today, requests]
  )

  const requestWindow = useRequestWindow(online, useCallback((day) => update(() => ({ date: day })), [update]))
  const finishRequest = (id: string, status: string) => {
    requestWindow.close()
    // The one that was confirmed stays until its appointment comes, or its hour would look free for a moment
    if (status !== 'confirmed') online.remove(id)
    void online.reload()
    for (const { retry } of [firstMonth, lastMonth, todayMonth]) void retry()
  }

  const months = isSameMonth(dates[0], dates[dates.length - 1]) ? [firstMonth] : [firstMonth, lastMonth]
  const failedMonths = months.filter(({ failed }) => failed)
  const isLoading = days.some(({ appointments }) => appointments === null)
  const weekDays = WEEK_DAYS.map((name) => t(`time.workingDays.days.${name}.short`))

  return (
    <CanAddContext.Provider value={isAllowed('treatments.create')}>
      <OpenRequestContext.Provider value={requestWindow.open}>
        <KeepPlace ready={!isLoading && (online.failed || online.requests !== null)} />
        <BookingRequests
          requests={online.requests}
          // When the appointments failed too, their message and their button are enough
          failed={online.failed && failedMonths.length === 0}
          isRetrying={online.isRetrying}
          onRetry={() => void online.reload()}
          today={today}
          isPhone={!isWide}
        />
        <Card>
          <CardContent className="p-3 md:p-4">
            <CalendarToolbar
              view={view}
              dates={dates}
              onStep={(step) => update((current) => ({ date: stepDate(current.date, current.view, step) }))}
              onToday={() => update(() => ({ date: today }))}
              onViewChange={(next) => update(() => ({ view: next }))}
            />
            <StatusLegend
              view={view}
              showRequests={days.some(({ appointments }) => appointments?.some(isRequest))}
              showOverlap={days.some(hasOverlaps)}
            />

            {failedMonths.length > 0 ? (
              <LoadFailed
                isRetrying={failedMonths.some(({ isRetrying }) => isRetrying)}
                onRetry={() => {
                  failedMonths.forEach(({ retry }) => void retry())
                  if (online.failed) void online.reload()
                }}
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
            day={toCalendarDay(today, todayMonth.treatments, today, requests)}
            failed={todayMonth.failed}
            isRetrying={todayMonth.isRetrying}
            onRetry={todayMonth.retry}
          />
        )}

        <RequestWindow
          request={requestWindow.request}
          today={today}
          onClose={requestWindow.close}
          onDone={finishRequest}
          onCloseAutoFocus={requestWindow.returnCursor}
        />
      </OpenRequestContext.Provider>
    </CanAddContext.Provider>
  )
}
