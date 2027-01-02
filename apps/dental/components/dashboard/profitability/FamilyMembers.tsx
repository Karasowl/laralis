'use client'

import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import type { ServiceROI } from '@/lib/calc/service-roi'
import { usePanelCurrency } from '../panel/PanelCurrency'

export function ServiceAmounts({ service, showProfit }: { service: ServiceROI; showProfit?: boolean }) {
  const t = useTranslations('dashboardComponents.serviceROI.family')
  const { format } = usePanelCurrency()
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm tabular-nums">
      <div>
        <dt className="text-xs text-muted-foreground">{t('revenue')}</dt>
        <dd>{format(service.total_revenue_cents)}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">{t('cost')}</dt>
        <dd>{format(service.total_cost_cents)}</dd>
      </div>
      {showProfit && (
        <div>
          <dt className="text-xs text-muted-foreground">{t('profit')}</dt>
          <dd className="font-semibold">{format(service.total_profit_cents)}</dd>
        </div>
      )}
    </dl>
  )
}

export function FamilyMembers({ members }: { members: ServiceROI[] }) {
  const t = useTranslations('dashboardComponents.serviceROI')
  return (
    <details className="rounded-lg bg-muted/50 px-3 text-sm">
      <summary className="cursor-pointer py-3 font-medium">
        {t('family.members', { count: members.length })}
      </summary>
      <ul className="divide-y border-t">
        {members.map((service) => (
          <li key={service.service_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="break-words font-medium">{service.service_name}</span>
                {service.is_active === false && <Badge variant="outline">{t('family.archived')}</Badge>}
              </div>
              <p className="text-xs text-muted-foreground">{t('treatmentCount', { count: service.total_sales })}</p>
            </div>
            <ServiceAmounts service={service} showProfit />
          </li>
        ))}
      </ul>
    </details>
  )
}
