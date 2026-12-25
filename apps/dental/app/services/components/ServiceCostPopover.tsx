import { Info } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { BreakdownLine, BreakdownPopover } from './BreakdownPopover'
import type { PriceFigures } from './service-row'

interface ServiceCostPopoverProps {
  figures: PriceFigures
  /** Bigger, for the card of the phone */
  large?: boolean
}

export function ServiceCostPopover({ figures, large = false }: ServiceCostPopoverProps) {
  const t = useTranslations('services')
  const cost = formatCurrency(figures.costCents)

  return (
    <BreakdownPopover
      title={t('cost_breakdown')}
      label={t('base_cost')}
      amount={cost}
      align="end"
      className={cn(
        'items-center text-orange-700 dark:text-orange-400 hover:text-orange-800 dark:hover:text-orange-300',
        large ? 'gap-1 font-semibold text-lg' : 'gap-1.5 font-medium'
      )}
      trigger={
        <>
          {cost}
          <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </>
      }
    >
      <div>
        <BreakdownLine className="mb-1" label={t('fixed_cost_label')} value={formatCurrency(figures.fixedCostCents)} />
        <div className="text-xs text-muted-foreground space-y-0.5">
          <div>
            {t('fixedPerMinute')}: {formatCurrency(figures.costPerMinuteCents)} x {t('minutesCount', { count: figures.minutes })}
          </div>
          <div className="italic">{t('fixed_cost_includes')}</div>
        </div>
      </div>
      <div>
        <BreakdownLine
          label={t('variable_cost_label')}
          value={figures.withoutSupplies ? t('no_supplies_added') : formatCurrency(figures.variableCostCents)}
        />
        {figures.withoutSupplies && <p className="mt-1 text-xs text-muted-foreground">{t('no_supplies_added_hint')}</p>}
      </div>
      <div className="border-t pt-2 mt-2 flex justify-between gap-4 font-bold text-base">
        <span>{t('base_cost')}:</span>
        <span>{cost}</span>
      </div>
    </BreakdownPopover>
  )
}
