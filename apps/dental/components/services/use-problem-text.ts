'use client'

import { useCallback } from 'react'
import { useTranslations } from 'next-intl'
import type { ApiResult } from './call-api'

/** Text for a call that failed. The API explains what the person can correct, the rest gets a text of its own. */
export function useProblemText() {
  const t = useTranslations('services.wizard')

  return useCallback(
    (result: Extract<ApiResult<unknown>, { ok: false }>, otherwise: string): string => {
      if (result.status === 0) return t('connection_error')
      if (result.status === 403) return t('forbidden')
      return (result.status < 500 && result.message) || otherwise
    },
    [t]
  )
}
