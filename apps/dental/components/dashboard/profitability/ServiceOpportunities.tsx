'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, Gem, Info, Lightbulb } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { ROIAnalysis } from '@/app/api/analytics/service-roi/route'
import { MIN_SALES_TO_CLASSIFY } from '@/lib/calc/service-roi'
import { gainFromDoubling } from '../panel/period-text'
import { usePanelCurrency } from '../panel/PanelCurrency'
import { categoryOf } from './service-category'

function Group({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="mb-3 flex items-center gap-2 font-semibold">
        {icon}
        {title}
      </h4>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

/** What each hidden gem would add, and which services need another look. */
export function ServiceOpportunities({ data }: { data: ROIAnalysis }) {
  const t = useTranslations('dashboardComponents.serviceROI')
  const { format, formatPercent } = usePanelCurrency()
  const period = { from: data.period_start, to: data.period_end }
  const gems = data.services.filter((service) => categoryOf(service) === 'gem')
  const toReview = data.services.filter((service) => categoryOf(service) === 'review')
  const fewSales = data.services.filter((service) => categoryOf(service) === 'few_sales').length

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg sm:text-2xl">{t('opportunities.title')}</CardTitle>
        <CardDescription>{t('opportunities.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {gems.length === 0 && toReview.length === 0 && fewSales < data.services.length && (
          <p className="py-4 text-center text-sm text-muted-foreground">{t('opportunities.empty')}</p>
        )}

        {gems.length > 0 && (
          <Group
            icon={<Gem className="h-4 w-4 shrink-0 text-purple-600 dark:text-purple-400" aria-hidden="true" />}
            title={t('opportunities.hiddenGems')}
          >
            {gems.map((service) => {
              const gain = gainFromDoubling(service.total_profit_cents, period)
              return (
                <div key={service.service_id} className="rounded-lg border border-purple-200 bg-purple-50 p-4 dark:border-purple-900 dark:bg-purple-950/20">
                  <p className="mb-2 break-words font-semibold text-purple-900 dark:text-purple-300">{service.service_name}</p>
                  <ul className="list-inside list-disc space-y-1 text-sm text-purple-800 dark:text-purple-300">
                    <li>{t('opportunities.current')}: {format(service.total_profit_cents)} ({t('treatmentCount', { count: service.total_sales })})</li>
                    <li>{t('opportunities.ifDoubled', { amount: format(gain.periodCents) })}</li>
                    {gain.yearCents !== null && (
                      <li className="font-semibold">{t('opportunities.yearAtThisPace', { amount: format(gain.yearCents) })}</li>
                    )}
                  </ul>
                </div>
              )
            })}
          </Group>
        )}

        {toReview.length > 0 && (
          <Group
            icon={<AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />}
            title={t('opportunities.needsAction')}
          >
            {toReview.map((service) => (
              <div key={service.service_id} className="rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/20">
                <p className="mb-2 break-words font-semibold text-red-900 dark:text-red-300">{service.service_name}</p>
                <ul className="list-inside list-disc space-y-1 text-sm text-red-800 dark:text-red-300">
                  <li>{service.roi_percentage === null ? t('noCostBasis') : t('roiValue', { value: formatPercent(service.roi_percentage) })}</li>
                  <li>{t('opportunities.profitPerTreatment', { amount: format(service.avg_profit_per_sale_cents) })}</li>
                </ul>
                <p className="mt-2 flex items-start gap-2 text-sm font-semibold text-red-800 dark:text-red-300">
                  <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  {t('opportunities.suggestion')}: {t('opportunities.reviewPricing')}
                </p>
              </div>
            ))}
          </Group>
        )}

        {fewSales > 0 && (
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {t('opportunities.fewSales', { count: fewSales, min: MIN_SALES_TO_CLASSIFY })}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
