'use client'

import { useEffect, useRef, type FormEventHandler } from 'react'
import { Loader2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import type { UseFormReturn } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { formatCalendarDate, toIntlLocale } from '../booking-calendar'
import { CONTACT_REQUIRED, type BookingFormValues } from '../booking-form'
import { BLUE_TEXT, SOLID_BLUE } from '../styles'
import type { PublicBookingConfig, PublicService } from '../types'
import { Notice } from './Notice'

interface DetailsStepProps {
  form: UseFormReturn<BookingFormValues>
  config: PublicBookingConfig
  service: PublicService
  date: string
  time: string
  sending: boolean
  /** Translation key */
  error?: string
  onSubmit: FormEventHandler<HTMLFormElement>
}

type FieldName = keyof BookingFormValues

export function DetailsStep({ form, config, service, date, time, sending, error, onSubmit }: DetailsStepProps) {
  const t = useTranslations()
  const locale = useLocale()
  const { errors } = form.formState
  // With the phone mandatory the clinic already has where to answer
  const contactHint = !config.require_phone
  const isContactMissing = errors.email?.message === CONTACT_REQUIRED
  const submitButton = useRef<HTMLButtonElement>(null)

  // Turning the button off while it sends takes the focus away from it
  useEffect(() => {
    if (error) submitButton.current?.focus()
  }, [error])

  /** Everything a field and its message need to find each other */
  const control = (name: FieldName, required = false, hinted = false) => {
    // The phone also answers for the message that says that both are missing
    const wrong = errors[name] ? name : name === 'phone' && isContactMissing ? 'email' : null
    return {
      ...form.register(name, name === 'phone' ? { deps: ['email'] } : undefined),
      id: name,
      'data-testid': `public-booking-${name}`,
      'aria-required': required,
      'aria-invalid': wrong !== null,
      'aria-describedby': wrong ? `${wrong}-error` : hinted ? 'contact-hint' : undefined,
      // Under 16 px the iPhone zooms into the field and the page stays moved to one side
      className: cn('mt-1.5 scroll-mt-24 border-border text-base sm:text-sm', wrong && 'border-red-600 dark:border-red-400'),
    }
  }

  const label = (name: FieldName, required = false) => (
    <Label htmlFor={name}>
      {t(`booking.fields.${name}`)}
      {required && <span aria-hidden="true"> *</span>}
    </Label>
  )

  const message = (name: FieldName) => errors[name]?.message && (
    <p id={`${name}-error`} className="mt-1.5 text-sm text-red-700 dark:text-red-300">{t(errors[name].message)}</p>
  )

  const summary = [
    { name: 'service', value: service.name },
    { name: 'date', value: formatCalendarDate(date, locale, { weekday: 'long', day: 'numeric', month: 'long' }) },
    { name: 'time', value: time },
  ]

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-6">
      <dl className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-4 dark:bg-primary/10">
        {summary.map(({ name, value }) => (
          <div key={name} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{t(`booking.fields.${name}`)}</dt>
            <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t border-border pt-2">
          <dt className="text-muted-foreground">{t('booking.fields.price')}</dt>
          <dd className={cn('font-semibold', BLUE_TEXT)}>{formatCurrency(service.price_cents, toIntlLocale(locale))}</dd>
        </div>
      </dl>

      <Card>
        <CardContent className="space-y-4 p-4">
          <div>
            {label('name', true)}
            <Input {...control('name', true)} autoComplete="name" autoCapitalize="words" placeholder={t('booking.placeholders.name')} />
            {message('name')}
          </div>

          <div>
            {label('email')}
            <Input
              {...control('email', false, contactHint)}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              placeholder={t('booking.placeholders.email')}
            />
            {message('email')}
            {contactHint && !isContactMissing && (
              <p id="contact-hint" className="mt-1.5 text-xs text-muted-foreground">{t('booking.hints.contact')}</p>
            )}
          </div>

          <div>
            {label('phone', config.require_phone)}
            <Input
              {...control('phone', config.require_phone, contactHint)}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder={t('booking.placeholders.phone')}
            />
            {message('phone')}
          </div>

          <div>
            {label('notes', config.require_notes)}
            <Textarea {...control('notes', config.require_notes)} rows={3} placeholder={t('booking.placeholders.notes')} />
            {message('notes')}
          </div>
        </CardContent>
      </Card>

      {error && <Notice>{t(error)}</Notice>}

      <Button
        ref={submitButton}
        type="submit"
        size="lg"
        data-testid="public-booking-submit"
        disabled={sending}
        className={cn('w-full', SOLID_BLUE)}
      >
        {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
        <span>{t(sending ? 'booking.actions.processing' : 'booking.actions.confirmBooking')}</span>
      </Button>
    </form>
  )
}
