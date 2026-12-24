'use client'

import { useId } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, CheckCircle, DollarSign } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { calculatePercentageChange } from '@/lib/calc/metrics'
import { cn } from '@/lib/utils'
import { AXIS_TICK, ChartEmptyNote, ChartLegend, ChartTooltip, unbrokenLabel } from '../panel/ChartTooltip'
import { FitAmount } from '../panel/FitAmount'
import { HelpTip } from '../panel/HelpTip'
import { KeyboardChart } from '../panel/KeyboardChart'
import { usePanelCurrency } from '../panel/PanelCurrency'
import { BADGE_TONES, NOTE_TONES, TEXT_TONES } from '../panel/tones'
import { isLonePoint, type CacView } from './marketing-view'

interface CACTrendChartProps {
  view: CacView
  /** A third of what each patient leaves. Zero when that is still unknown. */
  targetCents: number
  /** Days of the period are still to come, and so are their patients. */
  isOpen: boolean
}

const CAC_COLOR = 'hsl(217 91% 60%)'
const TARGET_COLOR = 'hsl(142 71% 40%)'

export function CACTrendChart({ view, targetCents, isOpen }: CACTrendChartProps) {
  const t = useTranslations('dashboard.marketing')
  const tCommon = useTranslations('common')
  const gradientId = useId()
  const { format, formatCompact, formatPercent, axisWidth } = usePanelCurrency()

  const hasSpend = view.spendCents > 0
  const canCompare = hasSpend && view.cacCents !== null && targetCents > 0
  const difference = canCompare ? calculatePercentageChange(view.cacCents!, targetCents, 0) : null
  // Same rounding as the text, so it never warns about being 0% above
  const isAbove = difference !== null && difference > 0
  const tone = !canCompare ? 'neutral' : isAbove ? 'warning' : 'good'

  return (
    <Card data-testid="cac-trend-chart-card">
      <CardHeader className="p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <DollarSign className="h-5 w-5 shrink-0" aria-hidden="true" />
              {t('cac_evolution')}
            </CardTitle>
            <CardDescription>
              {view.accumulated ? t('cac_evolution_accumulated') : t('cac_evolution_monthly')}
            </CardDescription>
          </div>
          {canCompare && (
            <Badge variant="outline" className={cn('shrink-0', BADGE_TONES[tone])}>
              {isAbove ? t('above_target') : t('within_target')}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
        <div>
          <ChartLegend
            items={[
              { name: t('cac'), color: CAC_COLOR },
              ...(targetCents > 0 && hasSpend ? [{ name: t('cac_target'), color: TARGET_COLOR, dashed: true }] : []),
            ]}
          />
          <div data-testid="cac-trend-chart" className="relative h-56 text-muted-foreground md:h-64">
            <KeyboardChart>
              <AreaChart
                data={view.points}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                accessibilityLayer
                aria-label={t('cac_evolution')}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={CAC_COLOR} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={CAC_COLOR} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="label" tick={AXIS_TICK} tickFormatter={unbrokenLabel} minTickGap={16} />
                <YAxis tick={AXIS_TICK} tickFormatter={formatCompact} width={axisWidth} />
                <Tooltip
                  filterNull={false}
                  content={({ active, payload, label }) => {
                    const cacCents = payload?.[0]?.payload?.cacCents as number | null | undefined
                    if (!active || !payload?.length) return null
                    return (
                      <ChartTooltip
                        testId="cac-trend-tooltip"
                        title={label}
                        rows={[{
                          name: t('cac'),
                          value: cacCents === null || cacCents === undefined ? tCommon('notAvailable') : format(cacCents),
                          color: CAC_COLOR,
                        }]}
                      />
                    )
                  }}
                />
                {targetCents > 0 && hasSpend && (
                  <ReferenceLine
                    y={targetCents}
                    ifOverflow="extendDomain"
                    stroke={TARGET_COLOR}
                    strokeDasharray="5 5"
                    strokeWidth={2}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="cacCents"
                  stroke={CAC_COLOR}
                  strokeWidth={2}
                  fill={`url(#${gradientId})`}
                  dot={({ key, cx, cy, index }) => (isLonePoint(view.points, index)
                    ? <circle key={key} cx={cx} cy={cy} r={4} fill={CAC_COLOR} />
                    : <g key={key} />)}
                />
              </AreaChart>
            </KeyboardChart>
            {!hasSpend && <ChartEmptyNote>{t('cac_no_spend')}</ChartEmptyNote>}
          </div>
        </div>

        <dl className="grid grid-cols-1 gap-4 border-t pt-4 text-center sm:grid-cols-3 md:grid-cols-1 2xl:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-sm text-muted-foreground">{t('ad_spend')}</dt>
            <dd className="break-words text-xl font-bold tabular-nums"><FitAmount amount={format(view.spendCents)} /></dd>
            <dd className="mt-1 text-xs text-muted-foreground">
              {t('new_patients_count', { count: view.newPatients })}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-sm text-muted-foreground">{t('period_cac')}</dt>
            <dd className={cn('break-words text-xl font-bold tabular-nums', TEXT_TONES[tone])}>
              <FitAmount amount={view.cacCents === null ? tCommon('notAvailable') : format(view.cacCents)} />
            </dd>
            <dd className="mt-1 text-xs text-muted-foreground">{t('period_cac_formula')}</dd>
          </div>
          <div className="min-w-0">
            <dt className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
              {t('cac_target')}
              <HelpTip label={t('cac_target')}>{t('cac_target_help')}</HelpTip>
            </dt>
            <dd className="break-words text-xl font-bold tabular-nums">
              <FitAmount amount={targetCents > 0 ? format(targetCents) : tCommon('notAvailable')} />
            </dd>
            {difference !== null && (
              <dd className="mt-1 text-xs text-muted-foreground">
                {isAbove
                  ? t('cac_above_by', { percent: formatPercent(difference) })
                  : t('cac_below_by', { percent: formatPercent(-difference) })}
              </dd>
            )}
          </div>
        </dl>

        {canCompare && (
          <p className={cn('flex items-start gap-2 rounded-lg border p-3 text-sm', NOTE_TONES[isAbove ? 'warning' : 'good'])}>
            {isAbove
              ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              : <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
            <span>{t(!isAbove ? 'cac_within_note' : isOpen ? 'cac_above_open_note' : 'cac_above_note')}</span>
          </p>
        )}
      </CardContent>
    </Card>
  )
}
