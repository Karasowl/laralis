'use client'

import { useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { ChartOptions } from './panel/ChartOptions'
import { usePanelCurrency } from './panel/PanelCurrency'
import { ServiceGrouping } from './panel/ServiceGrouping'
import { ServicePie } from './panel/ServicePie'
import { buildLosses, familyAmounts, type ServiceAmount, type ServiceMetric } from './panel/service-slices'
import { TEXT_TONES } from './panel/tones'

interface CategoryBreakdownProps {
  data: ServiceAmount[]
  /** What was collected, so each service keeps its color with every measure. */
  colorsOf?: ServiceAmount[]
  /** What the person chose. */
  metric: ServiceMetric
  /** What `data` has. It stays behind the choice until the new numbers arrive. */
  drawn: ServiceMetric
  onMetricChange: (metric: ServiceMetric) => void
  /** Takes the place of the chart when the chosen numbers could not be read. */
  error?: ReactNode
}

const METRICS: ServiceMetric[] = ['collected', 'profit', 'count']

export function CategoryBreakdown({ data, colorsOf = data, metric, drawn, onMetricChange, error }: CategoryBreakdownProps) {
  const t = useTranslations('dashboardComponents.serviceBreakdown')
  const tMetrics = useTranslations('dashboard.metrics')
  const tServices = useTranslations('reports.advanced.services')
  const { format } = usePanelCurrency()

  const metricName = (option: ServiceMetric) => (option === 'collected' ? t('collected') : tMetrics(option))
  const refreshing = metric !== drawn && !error
  const [byFamily, setByFamily] = useState(false)
  const displayed = byFamily ? familyAmounts(data) : data
  const losses = drawn === 'profit' ? buildLosses(displayed) : []

  return (
    <Card className="flex flex-col transition-all duration-200 hover:shadow-lg">
      <CardHeader className="p-4 pb-2 sm:p-6 sm:pb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-start lg:justify-between lg:gap-x-4">
          <div className="min-w-0">
            <CardTitle className="text-base sm:text-lg">{t(byFamily ? 'familyTitle' : 'title')}</CardTitle>
            <CardDescription className="text-xs sm:text-sm">{t(`${byFamily ? 'familyDescriptions' : 'descriptions'}.${error ? metric : drawn}`)}</CardDescription>
          </div>
          <ServiceGrouping byFamily={byFamily} onChange={setByFamily} />
          <ChartOptions
            label={t('measure')}
            options={METRICS.map((option) => ({ value: option, label: metricName(option) }))}
            value={metric}
            onChange={onMetricChange}
            className="grid-cols-3"
          />
        </div>
      </CardHeader>
      <CardContent
        className={cn('flex flex-1 flex-col p-4 pt-0 transition-opacity sm:p-6 sm:pt-0', refreshing && 'opacity-50')}
        aria-busy={refreshing}
      >
        {error ?? (
          <>
            {displayed.some((item) => item.value > 0) ? (
              <ServicePie
                key={drawn + byFamily}
                data={displayed}
                colorsOf={byFamily ? familyAmounts(colorsOf) : colorsOf}
                write={drawn === 'count' ? (count) => tServices('treatmentCount', { count }) : format}
                valueLabel={metricName(drawn)}
                shareLabel={drawn === 'profit' ? t('shareOfProfit') : t('share')}
              />
            ) : (
              <p className="flex min-h-[200px] flex-1 items-center justify-center text-center text-sm text-muted-foreground">
                {t(`emptyTexts.${drawn}`)}
              </p>
            )}
            {losses.length > 0 && (
              <div className="mt-4 border-t pt-3 text-xs sm:text-sm">
                <h4 className="font-medium">{t(byFamily ? 'familiesWithoutProfit' : 'withoutProfit')}</h4>
                <dl className="mt-1 space-y-1">
                  {losses.map((item, index) => (
                    <div key={index} className="flex items-start justify-between gap-3">
                      <dt className="min-w-0 break-words text-muted-foreground">
                        {item.services > 1 ? t('others', { count: item.services }) : item.name}
                      </dt>
                      <dd className={cn('shrink-0 tabular-nums', item.value < 0 && TEXT_TONES.bad)}>{format(item.value)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
