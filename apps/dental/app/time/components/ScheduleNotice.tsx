'use client'

import { useTranslations } from 'next-intl'
import type { WorkingDaysConfig } from '@/lib/calc/dates'
import { isUnusualProductivity, markedDaysThatDiffer } from '@/lib/calc/time-settings'

const NOTICE = 'mt-1 text-xs text-amber-700 dark:text-amber-400'

/** The weekdays that are marked are not the days a month that were written. The number stays as it is. */
export function DaysNotice({ written, weekdays }: { written: string | number; weekdays: WorkingDaysConfig | null | undefined }) {
  const t = useTranslations('time.notices')
  const marked = markedDaysThatDiffer(Number(written), weekdays)
  return marked === null ? null : <p role="status" className={NOTICE}>{t('days_differ', { marked, written })}</p>
}

/** A number that is almost always a mistake, and can still be the real one */
export function ProductivityNotice({ percent }: { percent: string | number }) {
  const t = useTranslations('time.notices')
  return isUnusualProductivity(Number(percent)) ? <p role="status" className={NOTICE}>{t('unusual_productivity')}</p> : null
}
