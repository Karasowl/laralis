import { Clock, Percent, Tag } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { ActionDropdown, type ActionItem } from '@/components/ui/ActionDropdown'
import { Badge } from '@/components/ui/badge'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { ServiceCostPopover } from './ServiceCostPopover'
import { PROFIT_STRIP, ServicePricePopover } from './ServicePricePopover'
import { priceFigures, type ListedService, type ProfitStatus } from './service-row'

const MARKUP_BADGE: Record<ProfitStatus, string> = {
  loss: 'border-destructive/50 text-destructive',
  low: 'border-amber-500/50 text-amber-700 dark:text-amber-300',
  ok: 'border-emerald-500/50 text-emerald-700 dark:text-emerald-300',
}

const LABEL = 'text-xs text-muted-foreground uppercase tracking-wide font-medium'

interface ServiceMobileCardProps {
  service: ListedService
  categoryLabel: string
  actions: ActionItem[]
}

/** One service of the list on a phone. */
export function ServiceMobileCard({ service, categoryLabel, actions }: ServiceMobileCardProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const figures = priceFigures(service)
  const { status, markup, discount } = figures

  return (
    <div className="p-4 space-y-3 bg-card border-b border-border last:border-b-0" data-testid="service-card">
      <div className="space-y-1.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-base text-foreground truncate">{service.name}</h3>
            {service.description && (
              <p className="text-sm text-muted-foreground line-clamp-2 mt-0.5">{service.description}</p>
            )}
          </div>
          {actions.length > 0 && (
            <ActionDropdown actions={actions} triggerLabel={`${tCommon('actions')}: ${service.name}`} />
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="outline" className="text-xs">
            <Tag className="h-3 w-3 mr-1" />
            {categoryLabel}
          </Badge>
          <Badge variant="secondary" className="text-xs">
            <Clock className="h-3 w-3 mr-1" />
            {figures.minutes} {tCommon('minutes')}
          </Badge>
          {discount && (
            <Badge
              variant="secondary"
              className="text-xs bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800"
            >
              <Percent className="h-3 w-3 mr-1" />
              {discount}
            </Badge>
          )}
        </div>
      </div>

      <div className="border-t border-border/50" />

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-0.5">
          <span className={LABEL}>{t('price_label')}</span>
          <ServicePricePopover figures={figures} large />
        </div>
        <div className="space-y-0.5">
          <span className={LABEL}>{t('base_cost')}</span>
          <ServiceCostPopover figures={figures} large />
        </div>
      </div>

      <div className={cn('flex items-center justify-between p-2.5 rounded-lg', PROFIT_STRIP[status])}>
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">{t('profit_label')}:</span>
          <span className="font-bold text-base">{formatCurrency(figures.profitCents)}</span>
        </div>
        <Badge variant="outline" className={cn('text-xs', MARKUP_BADGE[status])}>
          {markup === null ? tCommon('notAvailable') : `${markup.toFixed(0)}% ${t('margin_label_short')}`}
        </Badge>
      </div>
    </div>
  )
}
