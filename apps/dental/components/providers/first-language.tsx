'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { firstLanguage } from '@/lib/first-language'

function isWriting() {
  const fields = Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type=hidden]):not([type=checkbox]), textarea'))
  return fields.some((field) => field === document.activeElement || field.value !== '')
}

/** Remembers the language of the first visit. The server already opened in it, unless the browser did not say which one. */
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
