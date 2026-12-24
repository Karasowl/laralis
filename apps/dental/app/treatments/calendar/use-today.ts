import { useEffect, useState } from 'react'
import { getLocalDateISO } from '@/lib/utils'

const MINUTE_MS = 60_000

/** The calendar may stay open overnight. After midnight, today moves on by itself */
export function useToday(): string {
  const [, setDay] = useState(() => getLocalDateISO())

  useEffect(() => {
    const timer = setInterval(() => setDay(getLocalDateISO()), MINUTE_MS)
    return () => clearInterval(timer)
  }, [])

  return getLocalDateISO()
}
