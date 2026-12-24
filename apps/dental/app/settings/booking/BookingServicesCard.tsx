'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { SwitchRow } from '@/components/settings/SwitchRow'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

export interface BookingService {
  id: string
  name: string
  description: string | null
}

interface BookingServicesCardProps {
  services: BookingService[]
  selected: string[]
  onChange: (selected: string[]) => void
  isMissing: boolean
}

/** Exactly what is marked here is what the public page offers. */
export function BookingServicesCard({ services, selected, onChange, isMissing }: BookingServicesCardProps) {
  const t = useTranslations('settings.booking')
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('services_title')}</CardTitle>
        <CardDescription>{t('services_description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {services.length === 0 ? (
          <p className="text-sm">
            {t('services_none')}{' '}
            <Link href="/services" className="font-medium text-primary underline">
              {t('services_add')}
            </Link>
          </p>
        ) : (
          <>
            <SwitchRow
              id="all-services"
              label={t('services_all')}
              checked={selected.length === services.length}
              onCheckedChange={(all) => onChange(all ? services.map((service) => service.id) : [])}
            />
            <div className="grid gap-3 md:grid-cols-2">
              {services.map((service) => (
                <Label
                  key={service.id}
                  htmlFor={`service-${service.id}`}
                  className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3"
                >
                  <Checkbox
                    id={`service-${service.id}`}
                    aria-label={service.name}
                    checked={selected.includes(service.id)}
                    onCheckedChange={(checked) =>
                      onChange(checked ? [...selected, service.id] : selected.filter((id) => id !== service.id))
                    }
                    className="mt-0.5"
                  />
                  <span className="min-w-0 break-words">
                    <span className="block text-sm font-medium">{service.name}</span>
                    {service.description && (
                      <span className="block text-xs font-normal text-muted-foreground">{service.description}</span>
                    )}
                  </span>
                </Label>
              ))}
            </div>
          </>
        )}
        {isMissing && (
          <p role="alert" className="text-sm text-destructive">
            {t('services_error')}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
