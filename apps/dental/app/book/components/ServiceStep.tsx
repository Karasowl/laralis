import { Clock } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { toIntlLocale } from '../booking-calendar'
import { BLUE_TEXT } from '../styles'
import type { PublicService } from '../types'

interface ServiceStepProps {
  services: PublicService[]
  selectedId?: string
  onSelect: (service: PublicService) => void
}

export function ServiceStep({ services, selectedId, onSelect }: ServiceStepProps) {
  const t = useTranslations()
  const locale = useLocale()

  return (
    <ul className="grid gap-3">
      {services.map((service) => (
        <li key={service.id}>
          <button
            type="button"
            data-testid="public-booking-service-card"
            data-service-id={service.id}
            data-service-name={service.name}
            aria-pressed={service.id === selectedId}
            onClick={() => onSelect(service)}
            className={cn(
              'flex w-full flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border bg-card p-4 text-left text-card-foreground shadow-sm transition-all',
              'hover:border-primary/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              service.id === selectedId && 'border-primary ring-1 ring-primary'
            )}
          >
            <span className="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]">
              <span className="block font-medium">{service.name}</span>
              {service.description && (
                <span className="mt-1 block text-sm text-muted-foreground">{service.description}</span>
              )}
              <span className="mt-2 flex items-center gap-1 text-sm text-muted-foreground">
                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t('booking.duration', { minutes: service.duration_minutes })}
              </span>
            </span>
            <span className={cn('shrink-0 text-lg font-semibold', BLUE_TEXT)}>
              {formatCurrency(service.price_cents, toIntlLocale(locale))}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
