/**
 * The texts that a person reads, merged in the order of i18n/request.ts. A screen that asks for a
 * text that does not exist, or that is badly written, fails instead of showing its key.
 */
import type { ReactNode } from 'react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import en from '@/messages/en.json'
import enOverrides from '@/messages/en-overrides.json'
import es from '@/messages/es.json'
import esOverrides from '@/messages/es-overrides.json'
import expensesEn from '@/messages/expenses.en.json'
import expensesEs from '@/messages/expenses.es.json'

type Texts = { [key: string]: string | Texts }

function merge(target: Texts, source: Texts): Texts {
  for (const [key, value] of Object.entries(source)) {
    const current = target[key]
    target[key] = typeof value === 'object'
      ? merge(typeof current === 'object' ? { ...current } : {}, value)
      : value
  }
  return target
}

const layers = (...files: unknown[]) => files.reduce<Texts>((all, file) => merge(all, file as Texts), {})

const TEXTS = {
  es: layers(en, es, esOverrides, expensesEs),
  en: layers(en, enOverrides, expensesEn),
}

export function RealTexts({ locale = 'es', children }: { locale?: 'es' | 'en'; children: ReactNode }) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={TEXTS[locale] as AbstractIntlMessages}
      timeZone="America/Mexico_City"
      onError={(error) => { throw error }}
    >
      {children}
    </NextIntlClientProvider>
  )
}
