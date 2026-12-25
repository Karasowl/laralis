'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { CheckCircle, ChevronRight, Inbox, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/EmptyState'
import type { PendingRequest } from '@/lib/calendar/pending-request'
import { fromRequest } from '../appointments'
import { formatLongDay } from '../calendar-dates'
import { AppointmentRow } from './CalendarEvent'
import { SidePanel } from './SidePanel'

interface BookingRequestsProps {
  /** Null while they are on their way */
  requests: PendingRequest[] | null
  failed: boolean
  isRetrying: boolean
  onRetry: () => void
  today: string
  isPhone: boolean
}

/**
 * How many requests from the public page wait for an answer, over the calendar while there is any.
 * It opens the list of all of them, because the calendar only shows the ones of the days on screen.
 */
export function BookingRequests({ requests, failed, isRetrying, onRetry, today, isPhone }: BookingRequestsProps) {
  const t = useTranslations('treatments.calendar.requests')
  const [isOpen, setIsOpen] = useState(false)

  if (failed) return <RequestsFailed isRetrying={isRetrying} onRetry={onRetry} />
  if (!requests) return null

  const upcoming = requests.filter((request) => !request.is_over)
  // The last one to pass goes first: it is the most likely to be still waiting
  const past = requests.filter((request) => request.is_over).reverse()

  return (
    <>
      {requests.length > 0 && (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setIsOpen(true)}
          className="flex min-h-[44px] w-full items-center gap-3 rounded-lg border-2 border-violet-500 bg-violet-100 px-4 py-2 text-left text-violet-900 transition-colors hover:bg-violet-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:border-violet-400 dark:bg-violet-900/40 dark:text-violet-100 dark:hover:bg-violet-900/60"
        >
          <Inbox aria-hidden className="h-5 w-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{t('toConfirm', { count: requests.length })}</span>
            <span className="block text-sm">{t('fromPage', { count: requests.length })}</span>
          </span>
          <ChevronRight aria-hidden className="h-4 w-4 shrink-0" />
        </button>
      )}

      <SidePanel
        title={t('panelTitle')}
        description={t('panelDescription')}
        isPhone={isPhone}
        open={isOpen}
        onOpenChange={setIsOpen}
      >
        {requests.length === 0 && <EmptyState icon={<CheckCircle />} title={t('allAnswered')} className="p-6" />}
        <RequestDays requests={upcoming} today={today} />
        {past.length > 0 && (
          <section className="space-y-3 pt-3">
            <div className="border-t pt-4">
              <h3 className="font-medium">{t('pastTitle')}</h3>
              <p className="text-sm text-muted-foreground">{t('pastDescription')}</p>
            </div>
            <RequestDays requests={past} today={today} />
          </section>
        )}
      </SidePanel>
    </>
  )
}

/** The requests under the day that each one asks for */
function RequestDays({ requests, today }: { requests: PendingRequest[]; today: string }) {
  const locale = useLocale()
  const dates = Array.from(new Set(requests.map((request) => request.requested_date)))

  return dates.map((date) => (
    <div key={date} className="space-y-2">
      <p className="text-sm font-medium text-muted-foreground first-letter:uppercase">{formatLongDay(date, locale, today)}</p>
      {requests
        .filter((request) => request.requested_date === date)
        .map((request) => <AppointmentRow key={request.id} appointment={fromRequest(request)} />)}
    </div>
  ))
}

/** Without this the calendar would look as if nobody had asked for anything */
function RequestsFailed({ isRetrying, onRetry }: { isRetrying: boolean; onRetry: () => void }) {
  const t = useTranslations()

  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 px-4 py-2 text-sm">
      <span className="min-w-0 flex-1 basis-48">{t('treatments.calendar.requests.loadFailed')}</span>
      <Button variant="outline" size="sm" aria-disabled={isRetrying} onClick={() => !isRetrying && onRetry()}>
        {isRetrying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        <span>{t('connection.retry')}</span>
      </Button>
    </div>
  )
}
