'use client'

import { useLocale, useTranslations } from 'next-intl'
import { AlertCircle, TrendingUp } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { NewPatientGrowth } from '@/lib/calc/acquisition-trend'
import { cn } from '@/lib/utils'
import { AXIS_TICK, ChartEmptyNote, ChartLegend, ChartTooltip, unbrokenLabel } from '../panel/ChartTooltip'
import { HelpTip } from '../panel/HelpTip'
import { KeyboardChart } from '../panel/KeyboardChart'
import { formatComparedPeriod } from '../panel/period-text'
import { BADGE_TONES, NOTE_TONES, TEXT_TONES, type Tone } from '../panel/tones'
import type { AcquisitionView } from './marketing-view'

/** Names of the point that is not over yet. */
const CURRENT_POINT = { day: 'today', week: 'thisWeek', month: 'thisMonth' } as const

const REAL_COLOR = 'hsl(217 91% 60%)'
const PROJECTION_COLOR = 'hsl(271 81% 60%)'

function trendOf(change: number | null): { key: string; tone: Tone } | null {
  if (change === null) return null
  if (change > 10) return { key: 'strong_growth', tone: 'good' }
  if (change > 0) return { key: 'moderate_growth', tone: 'info' }
  if (change >= -10) return { key: 'stable', tone: 'neutral' }
  return { key: 'declining', tone: 'bad' }
}

interface AcquisitionTrendsChartProps {
  view: AcquisitionView
  /** Against the previous period. Null when there is none, as in all time. */
  growth: NewPatientGrowth | null
  /** The period goes by, so the growth only looks at its days until today. */
  isOpen?: boolean
}

/** Room for two lines on a phone, so the three numbers stay at the same height. */
const TILE_LABEL = 'flex min-h-8 items-end justify-center gap-1.5 text-xs text-muted-foreground sm:min-h-5 sm:text-sm'

export function AcquisitionTrendsChart({ view, growth, isOpen = false }: AcquisitionTrendsChartProps) {
  const locale = useLocale()
  const t = useTranslations('dashboard.marketing')
  const tCommon = useTranslations('common')
  const tPeriod = useTranslations('filters.datePresets')
  const tCompared = useTranslations('dashboardComponents.periodMetrics')
  const { unit } = view
  const change = growth?.change ?? null
  const trend = trendOf(change)
  const isEmpty = !view.points.some((point) => point.patients)

  return (
    <Card>
      <CardHeader className="p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <TrendingUp className="h-5 w-5 shrink-0" aria-hidden="true" />
              {t('acquisition_trends')}
            </CardTitle>
            <CardDescription>{t(`acquisition_by_${unit}`)}</CardDescription>
          </div>
          {trend && !isEmpty && (
            <Badge variant="outline" className={cn('shrink-0', BADGE_TONES[trend.tone])}>{t(trend.key)}</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
        <div>
          <ChartLegend
            items={[
              { name: t('actual_patients'), color: REAL_COLOR },
              ...(view.hasProjection ? [{ name: t('projection'), color: PROJECTION_COLOR, dashed: true }] : []),
              ...(isEmpty ? [] : [{ name: t('average'), color: 'currentColor', dashed: true }]),
            ]}
          />
          <div className="relative h-56 text-muted-foreground md:h-72">
            <KeyboardChart>
              <LineChart
                data={view.points}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                accessibilityLayer
                aria-label={t('acquisition_trends')}
              >
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="label" tick={AXIS_TICK} tickFormatter={unbrokenLabel} minTickGap={16} />
                <YAxis tick={AXIS_TICK} allowDecimals={false} width={36} />
                <Tooltip
                  content={({ active, payload, label }) => {
                    const point = payload?.[0]?.payload as AcquisitionView['points'][number] | undefined
                    if (!active || !point) return null
                    // The dashed line borrows the last real point to start from, that one is not a projection
                    const isReal = point.patients !== undefined
                    return (
                      <ChartTooltip
                        title={label}
                        rows={[{
                          name: isReal ? t('actual_patients') : t('projection'),
                          value: String(isReal ? point.patients : point.projection),
                          color: isReal ? REAL_COLOR : PROJECTION_COLOR,
                        }]}
                      />
                    )
                  }}
                />
                {!isEmpty && (
                  <ReferenceLine
                    y={view.average}
                    // A period with half weeks can average more than any of its points
                    ifOverflow="extendDomain"
                    stroke="currentColor"
                    strokeDasharray="5 5"
                    strokeOpacity={0.6}
                  />
                )}
                {view.hasProjection && (
                  <Line
                    type="monotone"
                    dataKey="projection"
                    stroke={PROJECTION_COLOR}
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    dot={{ fill: PROJECTION_COLOR, r: 3, strokeDasharray: '' }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="patients"
                  stroke={REAL_COLOR}
                  strokeWidth={2}
                  dot={{ fill: REAL_COLOR, r: 3 }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </KeyboardChart>
            {isEmpty && <ChartEmptyNote>{t('no_new_patients')}</ChartEmptyNote>}
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-2 border-t pt-4 text-center sm:gap-4">
          <div className="min-w-0">
            <dt className={TILE_LABEL}>
              {t('growth_rate')}
              <HelpTip label={t('growth_rate')}>{t('growth_rate_help')}</HelpTip>
            </dt>
            <dd className={cn('text-lg font-bold tabular-nums sm:text-2xl', TEXT_TONES[trend?.tone ?? 'neutral'])}>
              {change === null ? tCommon('notAvailable') : `${change > 0 ? '+' : ''}${change.toFixed(1)}%`}
            </dd>
            {growth && (
              <dd className="text-balance text-xs text-muted-foreground">
                {tCompared(isOpen ? 'comparedUntilToday' : 'comparedWith', {
                  dates: formatComparedPeriod(growth.previous, growth.current, locale),
                })}
              </dd>
            )}
          </div>
          <div className="min-w-0">
            <dt className={TILE_LABEL}>{t(`average_by_${unit}`)}</dt>
            <dd className="text-lg font-bold tabular-nums sm:text-2xl">{view.average.toFixed(1)}</dd>
          </div>
          <div className="min-w-0">
            <dt className={TILE_LABEL}>
              {view.lastInProgress ? tPeriod(CURRENT_POINT[unit]) : t(`last_${unit}`)}
            </dt>
            <dd className="text-lg font-bold tabular-nums sm:text-2xl">{view.last}</dd>
          </div>
        </dl>

        {trend?.tone === 'good' && (
          <p className={cn('flex items-start gap-2 rounded-lg border p-3 text-sm', NOTE_TONES.good)}>
            <TrendingUp className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="block font-medium">{t('excellent_acquisition')}</span>
              {t('excellent_acquisition_desc', { rate: change!.toFixed(1) })}
            </span>
          </p>
        )}
        {trend?.tone === 'bad' && (
          <p className={cn('flex items-start gap-2 rounded-lg border p-3 text-sm', NOTE_TONES.bad)}>
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="block font-medium">{t('declining_acquisition')}</span>
              {t('declining_acquisition_desc')}
            </span>
          </p>
        )}
      </CardContent>
    </Card>
  )
}
