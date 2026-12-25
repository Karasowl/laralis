'use client'

import { useTranslations } from 'next-intl'
import type { WorkingDaysConfig } from '@/lib/calc/dates'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { NoteLink } from '@/components/ui/note-link'
import { DaysNotice } from './ScheduleNotice'

interface CostPerTimeCardProps {
  perMinute: string
  perHour: string
  /** Fixed costs of a month and hours with patients, already written. Null while something is missing. */
  shared: { total: string; hours: string } | null
  /** What keeps the cost from being known */
  missing: 'schedule' | 'costs' | null
  /** Shown instead when the costs cannot be read */
  unavailableText?: string
  /** Missing when the person cannot change the schedule */
  onSetSchedule?: () => void
  canSeeFixedCosts: boolean
  days: { written: number; weekdays: WorkingDaysConfig | null | undefined }
}

/** The answer that this screen exists for */
export function CostPerTimeCard({
  perMinute,
  perHour,
  shared,
  missing,
  unavailableText,
  onSetSchedule,
  canSeeFixedCosts,
  days,
}: CostPerTimeCardProps) {
  const t = useTranslations('time')

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base sm:text-lg">{t('cost_title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          {[[t('cost_each_minute'), perMinute], [t('cost_each_hour'), perHour]].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-primary/30 bg-primary/10 p-4">
              <dt className="text-sm text-foreground">{label}</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{value}</dd>
            </div>
          ))}
        </dl>

        {unavailableText && <p className="text-sm text-muted-foreground">{unavailableText}</p>}
        {missing === 'schedule' && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-amber-700 dark:text-amber-400">{t('schedule_missing')}</p>
            {onSetSchedule && <Button onClick={onSetSchedule} className="min-h-11">{t('set_schedule')}</Button>}
          </div>
        )}
        {missing === 'costs' && (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            {t('fixed_costs_missing')}
            {canSeeFixedCosts && <> <NoteLink href="/fixed-costs">{t('add_fixed_costs')}</NoteLink></>}
          </p>
        )}
        {shared && <p className="text-sm text-muted-foreground">{t('cost_shared', shared)}</p>}
        <DaysNotice {...days} />
      </CardContent>
    </Card>
  )
}
