'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'

/** The first language of the browser that the app speaks. Null when one was already chosen. */
export function firstLanguage(cookies: string, preferred: readonly string[]): 'es' | 'en' | null {
  if (/(?:^|;\s*)locale=/.test(cookies)) return null
  const known = preferred.map((language) => language.slice(0, 2).toLowerCase()).find((code) => code === 'es' || code === 'en')
  return known === 'es' ? 'es' : 'en'
}

function isWriting() {
  const fields = Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type=hidden]):not([type=checkbox]), textarea'))
  return fields.some((field) => field === document.activeElement || field.value !== '')
}

/** Without a chosen language the server opens in English, also for a clinic or a patient whose phone is in Spanish. */
export function FirstLanguage() {
  const locale = useLocale()
  const router = useRouter()

  useEffect(() => {
    const language = firstLanguage(document.cookie, navigator.languages)
    if (!language) return
    document.cookie = `locale=${language}; path=/; max-age=${60 * 60 * 24 * 365}`
    // Changing the texts builds the page again. For who is already writing, the next page will be in their language
    if (language !== locale && !isWriting()) router.refresh()
  }, [locale, router])

  return null
}
