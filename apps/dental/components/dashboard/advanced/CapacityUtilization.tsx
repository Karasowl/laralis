'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { useCanDo } from '@/hooks/use-permissions'
import type { OperationalMetrics } from '@/lib/analytics'
import { formatDuration } from '../panel/period-text'
import { TOUCH_BUTTON } from '../panel/touch'

/** The hours are set in a screen that not everybody can open. */
function MissingSchedule() {
  const t = useTranslations('dashboard.advanced')
  const canOpenSchedule = useCanDo('settings.view')

  return (
    <div className="flex flex-col items-center gap-3 py-4 text-center">
      <p className="text-sm text-muted-foreground">{t('set_working_hours')}</p>
      {canOpenSchedule && (
        <Button asChild variant="outline" size="sm" className={TOUCH_BUTTON}>
          <Link href="/time">{t('open_schedule')}</Link>
        </Button>
      )}
    </div>
  )
}

/** How much of the time to see patients was used. It says it and does not judge it: how full is enough depends on each clinic. */
export function CapacityUtilization({ metrics }: { metrics: OperationalMetrics }) {
  const t = useTranslations('dashboard.advanced')

  const {
    available_minutes_per_day: available,
    average_minutes_per_day: used,
    average_treatment_minutes: perTreatment,
  } = metrics
  const percentage = metrics.capacity_utilization * 100
  const free = Math.max(0, available - used)

  const freeTime = () => {
    if (free === 0) return t('no_free_time')
    const time = formatDuration(free, true)
    // Without treatments nobody knows how long one takes
    return perTreatment > 0
      ? t('free_time', { time, count: Math.floor(free / perTreatment) })
      : t('free_time_only', { time })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg sm:text-2xl">
          <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
          {t('capacity_utilization_title')}
        </CardTitle>
        <CardDescription>{t('capacity_utilization_description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {available === 0 ? <MissingSchedule /> : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="text-3xl font-bold tabular-nums">{percentage.toFixed(0)}%</p>
              <p className="text-sm text-muted-foreground">
                {t('time_used', { used: formatDuration(used, true), available: formatDuration(available, true) })}
              </p>
            </div>
            <Progress value={percentage} className="h-3" aria-hidden="true" />
            <p className="font-medium">{freeTime()}</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
