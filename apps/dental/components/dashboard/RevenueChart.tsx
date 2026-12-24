'use client'

import { useTranslations } from 'next-intl'
import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { AXIS_TICK, ChartEmptyNote, ChartLegend, ChartTooltip, unbrokenLabel } from './panel/ChartTooltip'
import { KeyboardChart } from './panel/KeyboardChart'
import { usePanelCurrency } from './panel/PanelCurrency'

export type ChartGranularity = 'day' | 'week' | 'biweek' | 'month'

interface RevenueChartProps {
  /** Amounts in cents. */
  data: Array<{ month: string; revenue: number; expenses: number }>
  granularity: ChartGranularity
  onGranularityChange: (granularity: ChartGranularity) => void
  /** The numbers on screen are being replaced. */
  refreshing?: boolean
}

const GRANULARITIES: ChartGranularity[] = ['day', 'week', 'biweek', 'month']
const REVENUE_COLOR = 'hsl(221, 83%, 53%)'
const EXPENSES_COLOR = 'hsl(0, 84%, 60%)'

export function RevenueChart({ data, granularity, onGranularityChange, refreshing = false }: RevenueChartProps) {
  const t = useTranslations('dashboard')
  const tChart = useTranslations('dashboardComponents.revenueChart')
  const { format, formatCompact, axisWidth } = usePanelCurrency()

  const series = [
    { key: 'revenue', name: t('chart_revenue'), color: REVENUE_COLOR, fill: 'url(#colorRevenue)' },
    { key: 'expenses', name: t('chart_expenses'), color: EXPENSES_COLOR, fill: 'url(#colorExpenses)' },
  ]
  const isEmpty = !data.some((point) => point.revenue !== 0 || point.expenses !== 0)

  return (
    <Card data-testid="revenue-chart-card" className="flex flex-col transition-all duration-200 hover:shadow-lg">
      <CardHeader className="p-4 pb-2 sm:p-6 sm:pb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-start lg:justify-between lg:gap-x-4">
          <div className="min-w-0">
            <CardTitle className="text-base sm:text-lg">{tChart('title')}</CardTitle>
            <CardDescription className="text-xs sm:text-sm">{tChart(`description.${granularity}`)}</CardDescription>
          </div>
          <div className="grid grid-cols-4 gap-1 lg:flex" role="group" aria-label={tChart('groupBy')}>
            {GRANULARITIES.map((option) => (
              <Button
                key={option}
                variant={granularity === option ? 'default' : 'outline'}
                size="sm"
                onClick={() => onGranularityChange(option)}
                aria-pressed={granularity === option}
                className={cn('h-11 px-1 text-xs sm:px-2 [@media(pointer:fine)]:h-8', granularity === option && 'font-semibold')}
              >
                {t(option)}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent
        data-testid="revenue-chart"
        className={cn('flex flex-1 flex-col p-4 pt-0 transition-opacity sm:p-6 sm:pt-0', refreshing && 'opacity-50')}
        aria-busy={refreshing}
      >
        <ChartLegend items={series} />
        {/* The chart takes the height of the card next to it instead of leaving a gap below */}
        <div className="relative min-h-[200px] flex-1 sm:min-h-[260px] lg:min-h-[300px]">
          <div className="absolute inset-0">
            <KeyboardChart>
              <AreaChart
                data={data}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                accessibilityLayer
                aria-label={tChart('title')}
              >
                <defs>
                  <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={REVENUE_COLOR} stopOpacity={0.8} />
                    <stop offset="95%" stopColor={REVENUE_COLOR} stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorExpenses" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={EXPENSES_COLOR} stopOpacity={0.8} />
                    <stop offset="95%" stopColor={EXPENSES_COLOR} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="month" tick={AXIS_TICK} tickFormatter={unbrokenLabel} minTickGap={16} />
                <YAxis tick={AXIS_TICK} tickFormatter={formatCompact} width={axisWidth} />
                <Tooltip
                  content={({ active, payload, label }) => (
                    active && payload?.length ? (
                      <ChartTooltip
                        testId="revenue-chart-tooltip"
                        title={label}
                        rows={payload.map((entry) => ({
                          name: String(entry.name),
                          value: format(Number(entry.value)),
                          color: entry.color,
                        }))}
                      />
                    ) : null
                  )}
                />
                {series.map((item) => (
                  <Area
                    key={item.key}
                    type="monotone"
                    dataKey={item.key}
                    name={item.name}
                    stroke={item.color}
                    fill={item.fill}
                    fillOpacity={1}
                    // An area with a single point draws nothing without its dot
                    dot={data.length === 1 ? { r: 4, fill: item.color, fillOpacity: 1 } : false}
                  />
                ))}
              </AreaChart>
            </KeyboardChart>
          </div>
          {isEmpty && <ChartEmptyNote>{tChart('empty')}</ChartEmptyNote>}
        </div>
      </CardContent>
    </Card>
  )
}
