import { AlertCircle } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/EmptyState'
import type { ClinicProblem } from '../booking-api'
import { SOLID_BLUE } from '../styles'

const TEXTS: Record<ClinicProblem, { title: string; description: string }> = {
  not_found: { title: 'booking.errors.clinicNotFound', description: 'booking.errors.clinicNotFoundDesc' },
  disabled: { title: 'booking.errors.bookingDisabled', description: 'booking.errors.bookingDisabledDesc' },
  failed: { title: 'booking.errors.generic', description: 'booking.errors.genericDesc' },
}

export function BookingUnavailable({ problem, onRetry }: { problem: ClinicProblem; onRetry: () => void }) {
  const t = useTranslations()
  const { title, description } = TEXTS[problem]

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4" data-testid="public-booking-error">
      <Card className="w-full max-w-md">
        <EmptyState
          role="alert"
          className="p-8"
          icon={<AlertCircle className="text-red-500" aria-hidden="true" />}
          title={t(title)}
          description={t(description)}
          action={problem === 'failed' && (
            <Button type="button" className={SOLID_BLUE} onClick={onRetry}>{t('booking.actions.retry')}</Button>
          )}
        />
      </Card>
    </main>
  )
}
