'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { ServiceROI } from '@/app/api/analytics/service-roi/route'
import { usePanelCurrency } from '../panel/PanelCurrency'
import { TEXT_TONES } from '../panel/tones'
import { FamilyMembers, ServiceAmounts } from './FamilyMembers'
import { CATEGORY_STYLES, categoryOf, type ServiceCategory } from './service-category'

function CategoryBadge({ category }: { category: ServiceCategory }) {
  const t = useTranslations('dashboardComponents.serviceROI')
  const { icon: Icon, badge } = CATEGORY_STYLES[category]
  return (
    <Badge variant="outline" className={cn('mt-1 gap-1 whitespace-normal text-xs', badge)}>
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {t(`category.${category}`)}
    </Badge>
  )
}

interface RankingProps {
  services: ServiceROI[]
  byFamily?: boolean
}

function RankedService({ position, accent, service, byFamily, badge, stats, footer }: {
  position: number
  accent: string
  service: ServiceROI
  byFamily?: boolean
  badge?: ReactNode
  stats: string
  footer: ReactNode
}) {
  const t = useTranslations('dashboardComponents.serviceROI.family')
  return (
    <li className="rounded-lg border bg-card p-4">
      <div className="flex items-start gap-3">
        <div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold', accent)}>
          {position}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <h4 className="break-words text-base font-semibold">{service.service_name}</h4>
            <div className="flex flex-wrap items-baseline gap-x-2">
              {badge}
              {service.is_active === false && <Badge variant="outline">{t('archived')}</Badge>}
              {byFamily && !service.members && <span className="text-xs text-muted-foreground">{t('unassigned')}</span>}
              {!byFamily && service.family_name && <span className="break-words text-xs text-muted-foreground">{service.family_name}</span>}
            </div>
          </div>
          <p className="break-words text-sm text-muted-foreground">{stats}</p>
          <ServiceAmounts service={service} />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2">
            {footer}
          </div>
          {service.members && <FamilyMembers members={service.members} />}
        </div>
      </div>
    </li>
  )
}

function profitTone(cents: number, positive: string) {
  return cents < 0 ? TEXT_TONES.bad : positive
}

/** Services by everything they earned in the period. */
export function ServicesByTotalProfit({ services, byFamily }: RankingProps) {
  const t = useTranslations('dashboardComponents.serviceROI')
  const { format, formatPercent } = usePanelCurrency()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg sm:text-2xl">{t(byFamily ? 'family.total' : 'totalProfit.title')}</CardTitle>
        <CardDescription>{t(byFamily ? 'family.description' : 'totalProfit.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="space-y-3">
          {services.map((service, index) => (
            <RankedService
              key={service.service_id}
              position={index + 1}
              accent={cn('bg-primary/10', TEXT_TONES.info)}
              service={service}
              byFamily={byFamily}
              badge={<CategoryBadge category={categoryOf(service)} />}
              stats={`${t('treatmentCount', { count: service.total_sales })} · ${t('perTreatment', { amount: format(service.avg_profit_per_sale_cents) })}`}
              footer={
                <>
                  <span className={cn('text-lg font-bold tabular-nums', profitTone(service.total_profit_cents, TEXT_TONES.good))}>
                    {format(service.total_profit_cents)}
                  </span>
                  <Badge variant="outline" className="text-xs tabular-nums">
                    {service.roi_percentage === null ? t('noCostBasis') : t('roiValue', { value: formatPercent(service.roi_percentage) })}
                  </Badge>
                </>
              }
            />
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}

/** Services by what each treatment leaves, which is where the ones that are done little show up. */
export function ServicesByUnitProfit({ services, byFamily }: RankingProps) {
  const t = useTranslations('dashboardComponents.serviceROI')
  const { format } = usePanelCurrency()
  const ranked = [...services].sort((a, b) => b.avg_profit_per_sale_cents - a.avg_profit_per_sale_cents)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg sm:text-2xl">{t(byFamily ? 'family.unit' : 'profitPerUnit.title')}</CardTitle>
        <CardDescription>{t(byFamily ? 'family.description' : 'profitPerUnit.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="space-y-3">
          {ranked.map((service, index) => (
            <RankedService
              key={service.service_id}
              position={index + 1}
              accent="bg-purple-100 text-purple-700 dark:bg-purple-950/30 dark:text-purple-400"
              service={service}
              byFamily={byFamily}
              badge={categoryOf(service) === 'few_sales' && <CategoryBadge category="few_sales" />}
              stats={`${t('treatmentCount', { count: service.total_sales })} · ${t('perHour', { amount: format(service.profit_per_hour_cents) })}`}
              footer={
                <>
                  <span className={cn(
                    'text-lg font-bold tabular-nums',
                    profitTone(service.avg_profit_per_sale_cents, 'text-purple-700 dark:text-purple-400')
                  )}>
                    {format(service.avg_profit_per_sale_cents)}
                  </span>
                  <span className="text-xs text-muted-foreground">{t('profitPerUnit.perTreatment')}</span>
                </>
              }
            />
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}
