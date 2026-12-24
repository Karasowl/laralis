'use client'

import { useLocale, useTranslations } from 'next-intl'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import type { CalendarDay } from '../appointments'
import { formatDay } from '../calendar-dates'
import { useBackButton } from '../../components/window-helpers'
import { AddAppointment } from './AddAppointment'
import { AppointmentRow } from './CalendarEvent'
import { LoadingRows } from './CalendarNotices'

interface DayPanelProps {
  day: CalendarDay | undefined
  open: boolean
  side: 'bottom' | 'right'
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
}

/** Every appointment of the day touched in the month */
export function DayPanel({ day, open, side, onOpenChange, onCloseAutoFocus }: DayPanelProps) {
  const t = useTranslations()
  const locale = useLocale()
  useBackButton(open)
  if (!day) return null

  const { date, appointments } = day
  const close = () => onOpenChange(false)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={side}
        className={cn('flex flex-col gap-0', side === 'bottom' ? 'h-[70vh] rounded-t-2xl' : 'w-[400px] sm:w-[450px]')}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <SheetHeader className="border-b pb-4 pr-6 text-left">
          <SheetTitle className="first-letter:uppercase">
            {formatDay(date, locale, { weekday: 'long', day: 'numeric', month: 'long' })}
          </SheetTitle>
          <SheetDescription>
            {appointments
              ? t('settings.calendar.appointmentsCount', { count: appointments.length })
              : t('common.loading')}
          </SheetDescription>
        </SheetHeader>

        <div className="-mx-2 min-h-0 flex-1 space-y-3 overflow-y-auto px-2 py-4">
          {appointments?.map((appointment) => (
            <AppointmentRow key={appointment.id} appointment={appointment} detailed onOpen={close} />
          )) ?? <LoadingRows />}
          <AddAppointment date={date} onOpen={close} />
        </div>
      </SheetContent>
    </Sheet>
  )
}
