import { Check } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { BLUE_TEXT, SOLID_BLUE } from '../styles'
import { BOOKING_STEPS, type BookingStep } from '../use-booking-step'

export const STEP_TITLES: Record<BookingStep, string> = {
  service: 'booking.steps.selectService',
  datetime: 'booking.steps.selectDateTime',
  info: 'booking.steps.yourInfo',
}

export function BookingProgress({ step }: { step: BookingStep }) {
  const t = useTranslations()
  const current = BOOKING_STEPS.indexOf(step)

  return (
    <ol
      aria-label={t('booking.steps.progress', { current: current + 1, total: BOOKING_STEPS.length })}
      className="mb-6 flex items-center text-sm"
    >
      {BOOKING_STEPS.map((name, index) => (
        <li
          key={name}
          aria-current={index === current ? 'step' : undefined}
          className="flex flex-1 items-center last:flex-none"
        >
          <span
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-medium',
              index === current && SOLID_BLUE,
              index < current && cn('bg-primary/10', BLUE_TEXT),
              index > current && 'border border-border bg-card text-muted-foreground'
            )}
          >
            {index < current ? <Check className="h-4 w-4" aria-hidden="true" /> : index + 1}
          </span>
          <span className="sr-only">{t(STEP_TITLES[name])}</span>
          {index < BOOKING_STEPS.length - 1 && (
            <span aria-hidden="true" className={cn('mx-2 h-0.5 flex-1', index < current ? 'bg-primary/40' : 'bg-border')} />
          )}
        </li>
      ))}
    </ol>
  )
}
