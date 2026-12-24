import { CalendarX, Phone } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/EmptyState'
import { getTelHref } from '@/lib/patients/phone-links'

/** The clinic takes bookings but has not published any service yet */
export function NoServices({ phone }: { phone: string | null }) {
  const t = useTranslations()
  const telHref = getTelHref(phone)

  return (
    <Card>
      <EmptyState
        className="p-8"
        icon={<CalendarX aria-hidden="true" />}
        title={t('booking.errors.noServices')}
        description={t('booking.errors.noServicesDesc')}
        action={telHref && (
          <Button asChild variant="outline" className="border-border px-4">
            <a href={telHref}>
              <Phone className="mr-2 h-4 w-4" aria-hidden="true" />
              {t('booking.actions.callClinic', { phone: phone ?? '' })}
            </a>
          </Button>
        )}
      />
    </Card>
  )
}
