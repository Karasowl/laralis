import { useCallback } from 'react'
import { useLocale } from 'next-intl'
import { parseLocalDate } from '@/lib/date-utils'
import { isPatientDate } from '@/lib/patients/patient-fields'

/**
 * Writes a date of a patient in the language of the person. A date that was saved wrong is
 * left out: it used to leave the whole screen blank.
 */
export function usePatientDate() {
  const locale = useLocale() === 'es' ? 'es-MX' : 'en-US'

  return useCallback((value: string | null | undefined, month: 'short' | 'long' = 'long') => {
    const day = value?.slice(0, 10)
    if (!isPatientDate(day)) return null
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month, year: 'numeric' }).format(parseLocalDate(day))
  }, [locale])
}
