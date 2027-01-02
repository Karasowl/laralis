import { Clock, Percent, Tag } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { ActionDropdown, type ActionItem } from '@/components/ui/ActionDropdown'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { ServiceCostPopover } from './ServiceCostPopover'
import { PROFIT_STRIP, ProfitText, ServicePricePopover } from './ServicePricePopover'
import { markupText, type ListedService, type ProfitStatus, type ServiceRow } from './service-row'

const MARKUP_BADGE: Record<ProfitStatus, string> = {
  loss: 'border-destructive/50 text-red-700 dark:text-red-300',
  low: 'border-amber-500/50 text-amber-700 dark:text-amber-300',
  ok: 'border-emerald-500/50 text-emerald-700 dark:text-emerald-300',
}

const LABEL = 'text-xs text-muted-foreground uppercase tracking-wide font-medium'

interface ServiceMobileCardProps {
  row: ServiceRow<ListedService>
  actions: ActionItem[]
}

/** One service of the list on a phone. */
export function ServiceMobileCard({ row: { service, category, figures }, actions }: ServiceMobileCardProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const { status, markup, discount } = figures

  return (
    <div className="p-4 space-y-3 bg-card border-b border-border last:border-b-0" data-testid="service-card">
      <div className="space-y-1.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-base text-foreground break-words">{service.name}</h3>
            {service.family_name && (
              <p className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">{t('family')} · {service.family_name}</p>
            )}
            {service.description && (
              <p className="text-sm text-muted-foreground break-words mt-0.5">{service.description}</p>
            )}
          </div>
          {actions.length > 0 && (
            <div className="-m-1.5 [&>button]:h-11 [&>button]:w-11">
              <ActionDropdown actions={actions} triggerLabel={`${tCommon('actions')}: ${service.name}`} />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="outline" className="max-w-full rounded-2xl text-xs [overflow-wrap:anywhere]">
            <Tag className="h-3 w-3 mr-1 shrink-0" />
            {category}
          </Badge>
          <Badge variant="secondary" className="text-xs">
            <Clock className="h-3 w-3 mr-1" />
            {t('minutesCount', { count: figures.minutes })}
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

      {/* Two columns, unless the amounts need the whole width */}
      <div className="flex flex-wrap gap-3">
        <div className="flex-1 min-w-fit">
          <span className={LABEL}>{t('price_label')}</span>
          <ServicePricePopover figures={figures} large />
        </div>
        <div className="flex-1 min-w-fit">
          <span className={LABEL}>{t('base_cost')}</span>
          <ServiceCostPopover figures={figures} large />
        </div>
      </div>

      {figures.hasPrice && (
        <div className={cn('flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg', PROFIT_STRIP[status])}>
          <span className="font-bold text-base"><ProfitText figures={figures} /></span>
          <Badge variant="outline" className={cn('text-xs', MARKUP_BADGE[status])}>
            {markup === null ? tCommon('notAvailable') : `${markupText(markup, 0)} ${t('margin_label_short')}`}
          </Badge>
        </div>
      )}
    </div>
  )
}
