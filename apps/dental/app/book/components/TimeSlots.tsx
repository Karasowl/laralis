'use client'

import { useEffect, useRef } from 'react'
import { Loader2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { formatCalendarDate } from '../booking-calendar'
import { SOLID_BLUE } from '../styles'
import type { useAvailability } from '../use-availability'

interface TimeSlotsProps {
  date: string
  availability: ReturnType<typeof useAvailability>
  selected: string | null
  /** The day was just touched, so these times are what the person wants to see now */
  reveal: boolean
  onSelect: (time: string) => void
}

function getMessage(loading: boolean, times: string[] | null): string {
  if (loading) return 'booking.loadingTimes'
  if (times === null) return 'booking.errors.timesFailed'
  return times.length > 0 ? 'booking.steps.selectTime' : 'booking.errors.noAvailableSlots'
}

export function TimeSlots({ date, availability, selected, reveal, onSelect }: TimeSlotsProps) {
  const t = useTranslations()
  const locale = useLocale()
  const { loading, times, reload } = availability
  const card = useRef<HTMLDivElement>(null)
  const message = getMessage(loading, times)

  // On a small phone they appear below the calendar, out of sight
  useEffect(() => {
    if (reveal) card.current?.scrollIntoView({ block: 'nearest' })
  }, [reveal, date, loading])

  return (
    <Card ref={card} className="scroll-mt-20">
      <CardContent className="space-y-3 p-4 sm:p-6">
        <h3 className="font-semibold first-letter:uppercase">
          {formatCalendarDate(date, locale, { weekday: 'long', day: 'numeric', month: 'long' })}
        </h3>

        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <span>{t(message)}</span>
        </p>

        {times === null && (
          <Button type="button" variant="outline" className="w-full border-border" onClick={reload}>
            {t('booking.actions.retry')}
          </Button>
        )}

        {times && times.length > 0 && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {times.map((time) => (
              <Button
                key={time}
                type="button"
                variant="outline"
                data-testid="public-booking-time-slot"
                data-time={time}
                aria-pressed={time === selected}
                className={cn('border-border px-2', time === selected && SOLID_BLUE)}
                onClick={() => onSelect(time)}
              >
                {time}
              </Button>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
