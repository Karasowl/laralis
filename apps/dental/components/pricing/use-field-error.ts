'use client'

import { useCallback } from 'react'
import { useTranslations } from 'next-intl'

/**
 * The form schemas of this area use translation keys as their messages.
 * Returns the text of a key, and a general text for any message that is not one.
 */
export function useFieldError() {
  const t = useTranslations()

  return useCallback(
    (message?: string): string | undefined => {
      if (!message) return undefined
      return t.has(message as never) ? t(message as never) : t('validation.invalid')
    },
    [t]
  )
}
