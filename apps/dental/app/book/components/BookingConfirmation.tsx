'use client'

import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { Calendar, CheckCircle, MessageCircle, Phone, type LucideIcon } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getTelHref } from '@/lib/patients/phone-links'
import { formatCalendarDate } from '../booking-calendar'
import { parseReceipt, readReceiptText, type BookingContact, type BookingReceipt } from '../booking-receipt'
import { SOLID_BLUE } from '../styles'
import { usePublicClinic } from '../use-public-clinic'

const CONTACT_TEXTS: Record<BookingContact | 'unknown', string> = {
  phone: 'booking.confirmation.contactPhone',
  email: 'booking.confirmation.contactEmail',
  both: 'booking.confirmation.contactBoth',
  none: 'booking.confirmation.contactNone',
  unknown: 'booking.confirmation.contactUnknown',
}

const neverChanges = () => () => {}

interface BookingConfirmationProps {
  slug: string
  bookingId: string
  /** What was just sent. After a reload it is what this tab kept */
  receipt?: BookingReceipt
  /** Without it another appointment opens the booking page again */
  onBookAnother?: () => void
}

export function BookingConfirmation({ slug, bookingId, receipt: justSent, onBookAnother }: BookingConfirmationProps) {
  const t = useTranslations()
  const locale = useLocale()
  // The server does not have what this tab kept, so the details appear right after the first paint
  const text = useSyncExternalStore(neverChanges, () => readReceiptText(bookingId), () => null)
  const kept = useMemo(() => parseReceipt(text), [text])
  const receipt = justSent ?? kept
  // Opened another day, or in another tab. It still has to say which clinic to ask
  const { clinic } = usePublicClinic(receipt ? null : slug)
  const place = receipt
    ? { name: receipt.clinicName, address: receipt.clinicAddress, phone: receipt.clinicPhone }
    : clinic
  const telHref = getTelHref(place?.phone)

  // It takes the place of the form, also for whoever goes by keyboard or listens to the page
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    title.current?.focus({ preventScroll: true })
  }, [])

  return (
    <main
      className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground"
      data-testid="public-booking-confirmation"
    >
      <Card className="w-full max-w-md">
        <CardContent className="space-y-6 p-6 text-center">
          <div>
            <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/40">
              <CheckCircle className="h-10 w-10 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            </span>
            <h1 ref={title} tabIndex={-1} className="mb-2 text-2xl font-semibold outline-none">
              {t('booking.confirmation.title')}
            </h1>
            <p className="text-muted-foreground">{t('booking.confirmation.subtitle')}</p>
          </div>

          {place && (
            <div className="space-y-3 rounded-lg border border-border p-4">
              {receipt && (
                <p>
                  <span className="block font-medium [overflow-wrap:anywhere]">{receipt.service}</span>
                  <span className="mt-1 block text-sm text-muted-foreground first-letter:uppercase">
                    {formatCalendarDate(receipt.date, locale, { weekday: 'long', day: 'numeric', month: 'long' })}
                  </span>
                  <span className="block text-sm text-muted-foreground">{receipt.time}</span>
                </p>
              )}
              <p>
                <span className="block font-medium [overflow-wrap:anywhere]">{place.name}</span>
                {place.address && (
                  <span className="mt-1 block text-sm text-muted-foreground [overflow-wrap:anywhere]">{place.address}</span>
                )}
              </p>
            </div>
          )}

          <div className="space-y-3 text-left">
            <InfoRow
              icon={Calendar}
              title={t('booking.confirmation.pending')}
              text={t('booking.confirmation.pendingDesc')}
            />
            <InfoRow
              icon={Phone}
              title={t('booking.confirmation.contact')}
              text={t(CONTACT_TEXTS[receipt?.contact ?? 'unknown'])}
            />
            {receipt?.clinicMessage && (
              <InfoRow icon={MessageCircle} title={t('booking.confirmation.clinicMessage')} text={receipt.clinicMessage} />
            )}
          </div>

          <p className="text-sm text-muted-foreground">
            {t('booking.confirmation.reference')}{' '}
            <span className="font-mono font-semibold text-foreground">{bookingId.slice(0, 8).toUpperCase()}</span>
          </p>

          <div className="space-y-3">
            {telHref && (
              <Button asChild variant="outline" className="w-full border-border px-4">
                <a href={telHref}>
                  <Phone className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t('booking.actions.callClinic', { phone: place?.phone ?? '' })}
                </a>
              </Button>
            )}
            {onBookAnother ? (
              <Button type="button" className={`w-full ${SOLID_BLUE}`} onClick={onBookAnother}>
                {t('booking.confirmation.bookAnother')}
              </Button>
            ) : (
              <Button asChild className={`w-full ${SOLID_BLUE}`}>
                <Link href={`/book/${slug}`}>{t('booking.confirmation.bookAnother')}</Link>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </main>
  )
}

function InfoRow({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="flex items-start gap-3 rounded-lg bg-muted/50 p-3">
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="whitespace-pre-line text-sm text-muted-foreground [overflow-wrap:anywhere]">{text}</p>
      </div>
    </div>
  )
}
