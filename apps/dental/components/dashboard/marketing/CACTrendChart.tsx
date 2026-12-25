'use client'

import { useTranslations } from 'next-intl'
import { AlertTriangle, CheckCircle, DollarSign, Info } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { compareWithAverageCAC } from '@/lib/calc/marketing'
import { cn } from '@/lib/utils'
import { AXIS_TICK, ChartEmptyNote, ChartLegend, ChartTooltip, unbrokenLabel } from '../panel/ChartTooltip'
import { FitAmount } from '../panel/FitAmount'
import { HelpTip } from '../panel/HelpTip'
import { KeyboardChart } from '../panel/KeyboardChart'
import { usePanelCurrency } from '../panel/PanelCurrency'
import { NOTE_TONES, TEXT_TONES, type Tone } from '../panel/tones'
import { cacChartTop, isLonePoint, type CacView } from './marketing-view'

interface CACTrendChartProps {
  view: CacView
  /** What a new patient has cost this clinic since it began. Zero when there is not enough history. */
  averageCents: number
  /** Days of the period are still to come, and so are their patients. */
  isOpen: boolean
}

const LEVELS = {
  cheaper: { tone: 'good', icon: CheckCircle },
  same: { tone: 'info', icon: Info },
  pricier: { tone: 'warning', icon: AlertTriangle },
} as const

const CAC_COLOR = 'hsl(217 91% 60%)'
const CHEAPER_COLOR = 'hsl(142 71% 40%)'
const PRICIER_COLOR = 'hsl(38 92% 50%)'

export function CACTrendChart({ view, averageCents, isOpen }: CACTrendChartProps) {
  const t = useTranslations('dashboard.marketing')
  const tCommon = useTranslations('common')
  const { format, formatCompact, formatPercent, axisWidth } = usePanelCurrency()

  const hasSpend = view.spendCents > 0
  const hasCost = hasSpend && view.cacCents !== null
  const hasAverage = hasCost && averageCents > 0
  const comparison = hasSpend ? compareWithAverageCAC(view.cacCents, averageCents) : null
  const tone: Tone = comparison ? LEVELS[comparison.level].tone : 'neutral'
  const ResultIcon = comparison ? LEVELS[comparison.level].icon : Info
  const cost = view.cacCents === null ? tCommon('notAvailable') : format(view.cacCents)

  return (
    <Card data-testid="cac-trend-chart-card">
      <CardHeader className="p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
            <DollarSign className="h-5 w-5 shrink-0" aria-hidden="true" />
            {t('cac_evolution')}
          </CardTitle>
          <HelpTip label={t('cac_evolution')}>
            {view.accumulated ? t('cac_evolution_accumulated') : t('cac_evolution_monthly')}
          </HelpTip>
        </div>
        <CardDescription>{t('cac_lower_is_better')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
        {hasCost && (
          <p
            className={cn(
              'flex items-start gap-2 rounded-lg border p-3 text-sm',
              tone === 'neutral' ? 'bg-muted/50' : NOTE_TONES[tone]
            )}
          >
            <ResultIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 space-y-1">
              <span className="block">
                {t(`cac_result_${comparison?.level ?? 'alone'}`, {
                  cost,
                  average: format(averageCents),
                  percent: formatPercent(comparison?.percent ?? 0),
                })}
              </span>
              {!comparison && <span className="block">{t('cac_no_history')}</span>}
              {comparison?.level === 'pricier' && isOpen && <span className="block">{t('cac_above_open_note')}</span>}
            </span>
          </p>
        )}

        <div>
          <ChartLegend
            items={[
              { name: t('cac'), color: CAC_COLOR },
              ...(hasAverage ? [
                { name: t('cac_average'), color: 'currentColor', dashed: true },
                { name: t('cac_zone_pricier'), color: PRICIER_COLOR },
                { name: t('cac_zone_cheaper'), color: CHEAPER_COLOR },
              ] : []),
            ]}
          />
          <div data-testid="cac-trend-chart" className="relative h-56 text-muted-foreground md:h-64">
            <KeyboardChart>
              <LineChart
                data={view.points}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                accessibilityLayer
                aria-label={t('cac_evolution')}
              >
                {hasAverage && <ReferenceArea y1={0} y2={averageCents} fill={CHEAPER_COLOR} fillOpacity={0.14} />}
                {/* Without an end it goes up to the top of the chart */}
                {hasAverage && <ReferenceArea y1={averageCents} fill={PRICIER_COLOR} fillOpacity={0.14} />}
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
                {hasAverage && (
                  <ReferenceLine y={cacChartTop(view.points, averageCents)} ifOverflow="extendDomain" stroke="none" />
                )}
                {hasAverage && (
                  <ReferenceLine y={averageCents} stroke="currentColor" strokeDasharray="5 5" strokeWidth={2} />
                )}
                <Line
                  type="monotone"
                  dataKey="cacCents"
                  stroke={CAC_COLOR}
                  strokeWidth={2}
                  dot={({ key, cx, cy, index }) => (isLonePoint(view.points, index)
                    ? <circle key={key} cx={cx} cy={cy} r={4} fill={CAC_COLOR} />
                    : <g key={key} />)}
                />
              </LineChart>
            </KeyboardChart>
            {!hasCost && <ChartEmptyNote>{t(hasSpend ? 'cac_no_patients' : 'cac_no_spend')}</ChartEmptyNote>}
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
            <dt className="text-sm text-muted-foreground">{t('cac')}</dt>
            <dd className={cn('break-words text-xl font-bold tabular-nums', TEXT_TONES[tone])}>
              <FitAmount amount={cost} />
            </dd>
            <dd className="mt-1 text-xs text-muted-foreground">{t('period_cac_formula')}</dd>
          </div>
          <div className="min-w-0">
            <dt className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
              {t('cac_average')}
              <HelpTip label={t('cac_average')}>{t('cac_average_help')}</HelpTip>
            </dt>
            <dd className="break-words text-xl font-bold tabular-nums">
              <FitAmount amount={averageCents > 0 ? format(averageCents) : tCommon('notAvailable')} />
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  )
}
