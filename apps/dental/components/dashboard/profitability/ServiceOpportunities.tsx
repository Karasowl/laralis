'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, Gem, Info, Lightbulb, Search } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { ROIAnalysis, ServiceROI } from '@/app/api/analytics/service-roi/route'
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

/** Which services lose money, what the ones that leave a lot would add, and which ones need another look. */
export function ServiceOpportunities({ data, byFamily }: { data: ROIAnalysis; byFamily?: boolean }) {
  const t = useTranslations('dashboardComponents.serviceROI')
  const { format, formatPercent } = usePanelCurrency()
  const period = { from: data.period_start, to: data.period_end }
  const gems = data.services.filter((service) => categoryOf(service) === 'gem')
  const losing = data.services.filter((service) => categoryOf(service) === 'losing')
  const toReview = data.services.filter((service) => categoryOf(service) === 'review')
  const fewSales = data.services.filter((service) => categoryOf(service) === 'few_sales').length
  const roiOf = (service: ServiceROI) => (
    service.roi_percentage === null ? t('noCostBasis') : t('roiValue', { value: formatPercent(service.roi_percentage) })
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg sm:text-2xl">{t('opportunities.title')}</CardTitle>
        <CardDescription>{t(byFamily ? 'family.review' : 'opportunities.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {gems.length + losing.length + toReview.length === 0 && fewSales < data.services.length && (
          <p className="py-4 text-center text-sm text-muted-foreground">{t(byFamily ? 'family.empty' : 'opportunities.empty')}</p>
        )}

        {losing.length > 0 && (
          <Group
            icon={<AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />}
            title={t(byFamily ? 'family.losing' : 'opportunities.losing')}
          >
            {losing.map((service) => (
              <div key={service.service_id} className="rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/20">
                <p className="mb-2 break-words font-semibold text-red-900 dark:text-red-300">{service.service_name}</p>
                <ul className="list-inside list-disc space-y-1 text-sm text-red-800 dark:text-red-300">
                  <li>{t('opportunities.profitPerTreatment', { amount: format(service.avg_profit_per_sale_cents) })}</li>
                  <li>{roiOf(service)}</li>
                </ul>
                <p className="mt-2 flex items-start gap-2 text-sm font-semibold text-red-800 dark:text-red-300">
                  <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  {t('opportunities.suggestion')}: {t('opportunities.reviewPricing')}
                </p>
              </div>
            ))}
          </Group>
        )}

        {gems.length > 0 && (
          <Group
            icon={<Gem className="h-4 w-4 shrink-0 text-purple-600 dark:text-purple-400" aria-hidden="true" />}
            title={t('opportunities.hiddenGems')}
          >
            {gems.map((service) => {
              const { yearCents } = gainFromDoubling(service.total_profit_cents, period)
              return (
                <div key={service.service_id} className="rounded-lg border border-purple-200 bg-purple-50 p-4 dark:border-purple-900 dark:bg-purple-950/20">
                  <p className="mb-2 break-words font-semibold text-purple-900 dark:text-purple-300">{service.service_name}</p>
                  <ul className="list-inside list-disc space-y-1 text-sm text-purple-800 dark:text-purple-300">
                    <li>{t('opportunities.current')}: {format(service.total_profit_cents)} ({t('treatmentCount', { count: service.total_sales })})</li>
                    {yearCents !== null && (
                      <li className="font-semibold">{t('opportunities.ifDoubled', { amount: format(yearCents) })}</li>
                    )}
                  </ul>
                </div>
              )
            })}
          </Group>
        )}

        {toReview.length > 0 && (
          <Group
            icon={<Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
            title={t('opportunities.toReview')}
          >
            {toReview.map((service) => (
              <div key={service.service_id} className="rounded-lg border bg-muted/40 p-4">
                <p className="mb-2 break-words font-semibold">{service.service_name}</p>
                <p className="text-sm">{t(byFamily ? 'family.neutral' : 'opportunities.notLosing')}</p>
                <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-muted-foreground">
                  <li>{t('opportunities.profitPerTreatment', { amount: format(service.avg_profit_per_sale_cents) })}</li>
                  <li>{roiOf(service)}</li>
                </ul>
              </div>
            ))}
          </Group>
        )}

        {fewSales > 0 && (
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {t(byFamily ? 'family.fewSales' : 'opportunities.fewSales', { count: fewSales, min: MIN_SALES_TO_CLASSIFY })}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
