'use client'

import { useTranslations } from 'next-intl'
import { MessageCircle, Phone } from 'lucide-react'
import { useWorkspace } from '@/contexts/workspace-context'
import type { ListedPatient } from '@/hooks/use-patients'
import { getTelHref, getWhatsAppHref } from '@/lib/patients/phone-links'
import { cn } from '@/lib/utils'

const LINK = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition-colors'

/** Call a patient or write to them with one touch */
export function ContactLinks({ patient }: { patient: ListedPatient }) {
  const t = useTranslations()
  const { currentClinic } = useWorkspace()
  const { phone } = patient
  const name = `${patient.first_name} ${patient.last_name ?? ''}`.trim()
  const greeting = currentClinic?.name
    ? t('patients.whatsapp.greeting', { name, clinic: currentClinic.name })
    : t('patients.whatsapp.greeting_short', { name })

  const telHref = getTelHref(phone)
  const whatsAppHref = getWhatsAppHref(phone, greeting)

  return (
    <span className="inline-flex">
      {telHref && (
        <a
          href={telHref}
          aria-label={`${t('actions.call')}: ${name}`}
          title={phone}
          className={cn(LINK, 'text-muted-foreground hover:bg-muted/50 hover:text-foreground')}
        >
          <Phone className="h-4 w-4" />
        </a>
      )}
      {whatsAppHref && (
        <a
          href={whatsAppHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${t('patients.whatsapp.label')}: ${name}`}
          title={phone}
          className={cn(LINK, 'text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20')}
        >
          <MessageCircle className="h-4 w-4" />
        </a>
      )}
    </span>
  )
}
