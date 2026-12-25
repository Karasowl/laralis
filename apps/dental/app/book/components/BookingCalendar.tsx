'use client'

import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getMaxAdvanceDays, type BookingRules } from '@/lib/calendar/booking-rules'
import { addCalendarDays, getClinicNow } from '@/lib/calendar/clinic-time'
import { cn } from '@/lib/utils'
import { addMonths, formatCalendarDate, getMonth, getMonthCells, getWeekdayNames, isBookableDay } from '../booking-calendar'
import { SOLID_BLUE } from '../styles'

interface BookingCalendarProps {
  rules: BookingRules
  durationMinutes: number
  selected: string | null
  onSelect: (date: string) => void
}

export function BookingCalendar({ rules, durationMinutes, selected, onSelect }: BookingCalendarProps) {
  const t = useTranslations()
  const locale = useLocale()
  const [now] = useState(() => getClinicNow())
  const [month, setMonth] = useState(getMonth(selected ?? now.date))
  const lastMonth = getMonth(addCalendarDays(now.date, getMaxAdvanceDays(rules)))

  const cells = useMemo(
    () => getMonthCells(month).map((date) => date && { date, open: isBookableDay(rules, date, durationMinutes, now) }),
    [month, rules, durationMinutes, now]
  )
  const hasOpenDays = cells.some((cell) => cell && cell.open)

  return (
    // Under 360 px it takes some of the margin of the page, so each day still fits a finger
    <Card className="max-[359px]:-mx-3">
      <CardContent className="p-2 max-[359px]:px-0 sm:p-6">
        <div className="flex items-center justify-between pb-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-testid="public-booking-prev-month"
            aria-label={t('booking.actions.previousMonth')}
            disabled={month <= getMonth(now.date)}
            onClick={() => setMonth(addMonths(month, -1))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <p aria-live="polite" className="font-medium first-letter:uppercase">
            {formatCalendarDate(`${month}-01`, locale, { month: 'long', year: 'numeric' })}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-testid="public-booking-next-month"
            aria-label={t('booking.actions.nextMonth')}
            disabled={month >= lastMonth}
            onClick={() => setMonth(addMonths(month, 1))}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="grid grid-cols-7 text-center text-sm">
          {getWeekdayNames(locale).map((name) => (
            <span key={name} aria-hidden="true" className="py-2 text-xs font-medium text-muted-foreground">{name}</span>
          ))}
          {cells.map((cell, index) => cell ? (
            <button
              key={cell.date}
              type="button"
              data-testid="public-booking-date"
              data-date={cell.date}
              aria-label={formatCalendarDate(cell.date, locale, { weekday: 'long', day: 'numeric', month: 'long' })}
              aria-pressed={cell.date === selected}
              disabled={!cell.open}
              onClick={() => onSelect(cell.date)}
              className={cn(
                'relative aspect-square w-full rounded-lg font-medium ring-offset-background transition-colors',
                'focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                cell.open ? 'hover:bg-primary/10' : 'cursor-not-allowed font-normal text-muted-foreground/70',
                cell.date === selected && SOLID_BLUE
              )}
            >
              {Number(cell.date.slice(-2))}
            </button>
          ) : (
            <span key={index} />
          ))}
        </div>

        {!hasOpenDays && (
          <p className="px-2 pt-2 text-center text-sm text-muted-foreground">{t('booking.errors.noDaysThisMonth')}</p>
        )}
      </CardContent>
    </Card>
  )
}
