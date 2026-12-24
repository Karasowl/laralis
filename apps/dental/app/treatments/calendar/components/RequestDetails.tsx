'use client'

import type { ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Briefcase, Calendar, FileText, Mail, Phone, type LucideIcon } from 'lucide-react'
import { ContactLinks } from '@/app/patients/components/ContactLinks'
import { touchArea } from '@/components/ui/touch-area'
import { minutesToTime, timeToMinutes } from '@/lib/calendar/clinic-time'
import type { PendingRequest } from '@/lib/calendar/pending-request'
import { formatCurrency } from '@/lib/money'
import type { Patient } from '@/lib/types'
import { cn } from '@/lib/utils'
import { formatLongDay } from '../calendar-dates'

interface RequestDetailsProps {
  request: PendingRequest
  today: string
  canSeeContact: boolean
}

/** When, what, how to reach whoever asked, and what they wrote */
export function RequestDetails({ request, today, canSeeContact }: RequestDetailsProps) {
  const t = useTranslations()
  const locale = useLocale()
  const { requested_date, requested_time: from, minutes, patient_name, patient_phone, patient_email, patient_notes } = request
  const { price_cents, current_price_cents } = request
  const start = timeToMinutes(from)

  return (
    <dl className="space-y-3">
      <Fact icon={Calendar} label={t('fields.date')}>
        <span className="block font-medium first-letter:uppercase">{formatLongDay(requested_date, locale, today)}</span>
        <span className="block text-sm text-muted-foreground">
          {[
            start === null
              ? t('treatments.calendar.noTime')
              : t('treatments.calendar.requests.hours', { from, to: minutesToTime(start + minutes) }),
            t('treatments.calendar.minutes', { count: minutes }),
          ].join(', ')}
        </span>
      </Fact>

      <Fact icon={Briefcase} label={t('treatments.fields.service')}>
        <span className="block font-medium">{request.service_name ?? t('common.unknown')}</span>
        {(price_cents > 0 || current_price_cents !== null) && (
          <span className="block text-sm text-muted-foreground">{formatCurrency(price_cents)}</span>
        )}
        {current_price_cents !== null && (
          <span className="block text-sm text-muted-foreground">
            {t('treatments.calendar.requests.quotedPrice', { price: formatCurrency(current_price_cents) })}
          </span>
        )}
      </Fact>

      {patient_phone && (
        <Fact icon={Phone} label={t('fields.phone')}>
          <span className="-my-2.5 flex items-center gap-2">
            <span className="min-w-0">{patient_phone}</span>
            <ContactLinks patient={{ first_name: patient_name, phone: patient_phone } as Patient} />
          </span>
        </Fact>
      )}

      {patient_email && (
        <Fact icon={Mail} label={t('fields.email')}>
          <a
            href={`mailto:${patient_email}`}
            className={cn(touchArea, 'inline-block max-w-full underline underline-offset-4 hover:text-primary')}
          >
            {patient_email}
          </a>
        </Fact>
      )}

      {!patient_phone && !patient_email && (
        <Fact icon={Phone} label={t('fields.contact')}>
          <span className="text-muted-foreground">
            {t(`treatments.calendar.requests.${canSeeContact ? 'noContact' : 'contactHidden'}`)}
          </span>
        </Fact>
      )}

      {patient_notes && (
        <Fact icon={FileText} label={t('fields.notes')}>
          <span className="whitespace-pre-line">{patient_notes}</span>
        </Fact>
      )}
    </dl>
  )
}

function Fact({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <dt className="shrink-0">
        <Icon aria-hidden className="mt-0.5 h-5 w-5 text-muted-foreground" />
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}
