'use client'

import { Loader2 } from 'lucide-react'
import { useParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { BookingConfirmation } from '../components/BookingConfirmation'
import { BookingFlow } from '../components/BookingFlow'
import { BookingUnavailable } from '../components/BookingUnavailable'
import { NoServices } from '../components/NoServices'
import { usePublicClinic } from '../use-public-clinic'
import { useSentBooking } from '../use-sent-booking'

export default function PublicBookingPage() {
  const t = useTranslations()
  const { slug } = useParams<{ slug: string }>()
  const { clinic, problem, reload } = usePublicClinic(slug)
  const { shown, isAnother, open, startAnother } = useSentBooking()

  if (problem) return <BookingUnavailable problem={problem} onRetry={reload} />

  if (!clinic) {
    return (
      <div
        role="status"
        className="flex min-h-screen items-center justify-center bg-background"
        data-testid="public-booking-loading"
      >
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
        <span className="sr-only">{t('common.loading')}</span>
      </div>
    )
  }

  const address = `/book/${clinic.slug}`

  if (shown) {
    return (
      <BookingConfirmation
        key={shown.id}
        slug={clinic.slug}
        bookingId={shown.id}
        receipt={shown.receipt}
        onBookAnother={() => startAnother(address)}
      />
    )
  }

  return (
    <div className="min-h-screen bg-background text-foreground" data-testid="public-booking-page">
      <header className="sticky top-0 z-20 border-b bg-card">
        <h1 className="mx-auto max-w-2xl px-4 py-4 text-xl font-semibold [overflow-wrap:anywhere]">{clinic.name}</h1>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-4">
        {clinic.booking_config.welcome_message && (
          <p className="mb-4 whitespace-pre-line text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {clinic.booking_config.welcome_message}
          </p>
        )}
        {clinic.services.length > 0 ? (
          <BookingFlow
            clinic={clinic}
            startsAtTitle={isAnother}
            onSent={(booking) => open(booking, `${address}/confirmation?id=${booking.id}`)}
          />
        ) : (
          <NoServices phone={clinic.phone} />
        )}
      </main>
    </div>
  )
}
