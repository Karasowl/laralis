'use client'

import { useTranslations } from 'next-intl'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { ServiceROI } from '@/app/api/analytics/service-roi/route'
import { MIN_SALES_TO_CLASSIFY } from '@/lib/calc/service-roi'
import { usePanelCurrency } from '../panel/PanelCurrency'
import { CATEGORY_STYLES, SERVICE_CATEGORIES, categoryOf } from './service-category'

const TEXT_KEYS = {
  star: 'stars', gem: 'gems', volume: 'volume', review: 'review', losing: 'losing', few_sales: 'fewSales',
} as const

/** Services in groups, by what each treatment leaves and how often it is done. */
export function ServiceMatrix({ services, byFamily }: { services: ServiceROI[]; byFamily?: boolean }) {
  const t = useTranslations('dashboardComponents.serviceROI')
  const { format, formatPercent } = usePanelCurrency()

  const details = (service: ServiceROI): string => {
    const count = t('treatmentCount', { count: service.total_sales })
    const each = t('perTreatment', { amount: format(service.avg_profit_per_sale_cents) })
    switch (categoryOf(service)) {
      case 'star':
      case 'few_sales': return `${count} • ${format(service.total_profit_cents)}`
      case 'gem': return `${each} • ${count}`
      case 'volume':
      case 'losing': return `${count} • ${each}`
      case 'review': return `${count} • ${service.roi_percentage === null
        ? t('noCostBasis')
        : t('roiValue', { value: formatPercent(service.roi_percentage) })}`
    }
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {SERVICE_CATEGORIES.map((category) => {
        const group = services.filter((service) => categoryOf(service) === category)
        if (group.length === 0) return null
        const { icon: Icon, border, title } = CATEGORY_STYLES[category]

        return (
          <Card key={category} className={cn('border-2', border)}>
            <CardHeader className="pb-3">
              <CardTitle className={cn('flex items-center gap-2 text-base', title)}>
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {byFamily && category === 'losing' ? t('family.losing') : t(`matrix.${TEXT_KEYS[category]}`)}
              </CardTitle>
              <CardDescription className="text-xs">{t(`matrix.${TEXT_KEYS[category]}Desc`, { min: MIN_SALES_TO_CLASSIFY })}</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {group.map((service) => (
                  <li key={service.service_id} className="text-sm">
                    <p className="break-words font-semibold">{service.service_name}</p>
                    <p className="text-xs tabular-nums text-muted-foreground">{details(service)}</p>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
