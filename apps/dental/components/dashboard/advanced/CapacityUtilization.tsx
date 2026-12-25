'use client'

import { useTranslations } from 'next-intl'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Clock, TrendingUp, AlertCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { OperationalMetrics } from '@/lib/analytics'
import { formatDuration } from '../panel/period-text'
import { BADGE_TONES } from '../panel/tones'

interface CapacityUtilizationProps {
  metrics: OperationalMetrics
}

export function CapacityUtilization({ metrics }: CapacityUtilizationProps) {
  const t = useTranslations('dashboard.advanced')

  const utilizationPercentage = metrics.capacity_utilization * 100
  const theoreticalCapacity = metrics.available_minutes_per_day
  const remainingMinutes = Math.max(0, theoreticalCapacity - metrics.average_minutes_per_day)
  const hasHours = theoreticalCapacity > 0

  const potentialAdditionalPatients = metrics.average_treatment_minutes > 0
    ? Math.floor(remainingMinutes / metrics.average_treatment_minutes)
    : 0

  const tone = utilizationPercentage >= 85 ? 'good' : utilizationPercentage >= 60 ? 'info' : 'warning'

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-lg sm:text-2xl">
              <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
              {t('capacity_utilization_title')}
            </CardTitle>
            <CardDescription>{t('capacity_utilization_description')}</CardDescription>
          </div>
          {hasHours && <Badge variant="outline" className={BADGE_TONES[tone]}>{utilizationPercentage.toFixed(0)}%</Badge>}
        </div>
      </CardHeader>
      {!hasHours ? (
        <CardContent>
          <p className="py-4 text-center text-sm text-muted-foreground">{t('set_working_hours')}</p>
        </CardContent>
      ) : (
      <CardContent className="space-y-6">
        {/* Main Progress */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
            <span className="text-muted-foreground">{t('average_per_work_day')}</span>
            <span className="font-medium tabular-nums">
              {formatDuration(metrics.average_minutes_per_day)} / {formatDuration(theoreticalCapacity, true)} {t('available')}
            </span>
          </div>
          <Progress value={utilizationPercentage} className="h-3" aria-hidden="true" />
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{t('utilized')}</span>
            <span>{t('available_capacity')}</span>
          </div>
        </div>

        {/* Breakdown */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 pt-4 border-t">
          <div className="space-y-1">
            <p className="text-xs sm:text-sm text-muted-foreground">{t('avg_minutes_per_day')}</p>
            <p className="text-xl sm:text-2xl font-bold">{Math.round(metrics.average_minutes_per_day)}</p>
            <p className="text-xs text-muted-foreground">{t('minutes')}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs sm:text-sm text-muted-foreground">{t('remaining_capacity')}</p>
            <p className="text-xl sm:text-2xl font-bold">{formatDuration(remainingMinutes)}</p>
            <p className="text-xs text-muted-foreground">{t('per_day')}</p>
          </div>
        </div>

        {/* Insights */}
        <div className="space-y-3 pt-4 border-t">
          <p className="text-sm font-medium">{t('insights')}</p>

          {utilizationPercentage >= 85 ? (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/20">
              <TrendingUp className="h-4 w-4 text-emerald-600 mt-0.5 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-sm text-emerald-900 dark:text-emerald-100">
                  <span className="font-medium">{t('excellent_utilization')}.</span>
                  {' '}{t('excellent_utilization_desc')}
                </p>
              </div>
            </div>
          ) : utilizationPercentage >= 60 ? (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 dark:bg-blue-950/20">
              <Clock className="h-4 w-4 text-blue-600 mt-0.5 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-sm text-blue-900 dark:text-blue-100">
                  <span className="font-medium">{t('good_balance')}.</span>
                  {potentialAdditionalPatients > 0 && <span> {t('good_balance_desc', { patients: potentialAdditionalPatients })}</span>}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/20">
              <AlertCircle className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-sm text-amber-900 dark:text-amber-100">
                  <span className="font-medium">{t('low_capacity_alert')}.</span>
                  {potentialAdditionalPatients > 0 && <span> {t('low_capacity_desc', { patients: potentialAdditionalPatients })}</span>}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Recommendation */}
        {utilizationPercentage < 85 && potentialAdditionalPatients > 0 && (
          <div className="pt-4 border-t">
            <p className="text-sm font-medium mb-2">{t('recommendation')}</p>
            <p className="text-sm text-muted-foreground">
              {t('capacity_recommendation', {
                patients: potentialAdditionalPatients,
                time: formatDuration(remainingMinutes, true)
              })}
            </p>
          </div>
        )}
      </CardContent>
      )}
    </Card>
  )
}
