import { Info } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { BreakdownLine, BreakdownPopover } from './BreakdownPopover'
import { markupText, type PriceFigures, type ProfitStatus } from './service-row'

const PRICE_COLOR: Record<ProfitStatus, string> = {
  loss: 'text-red-700 dark:text-red-400',
  low: 'text-amber-700 dark:text-amber-400',
  ok: 'text-emerald-700 dark:text-emerald-400',
}

/** The strip with the profit, here and in the card of the phone */
export const PROFIT_STRIP: Record<ProfitStatus, string> = {
  loss: 'bg-destructive/10 dark:bg-destructive/20 text-red-700 dark:text-red-300',
  low: 'bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300',
  ok: 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300',
}

interface ServicePricePopoverProps {
  figures: PriceFigures
  /** Bigger, for the card of the phone */
  large?: boolean
}

export function ServicePricePopover({ figures, large = false }: ServicePricePopoverProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const { status, markup, configuredMarkup, suggestedPriceCents } = figures
  const price = formatCurrency(figures.priceCents)
  const before = figures.discount === null ? null : formatCurrency(figures.priceBeforeDiscountCents)
  const advice = before ? 'suggested_price_before_discount' : 'suggested_price_for_margin'

  return (
    <BreakdownPopover
      title={t('profit_breakdown')}
      label={t('price_label')}
      amount={price}
      align={large ? 'start' : 'end'}
      className={cn('flex-col font-bold', PRICE_COLOR[status], large ? 'items-start text-lg' : 'items-end gap-0.5')}
      trigger={
        <>
          {before && <span className="text-xs line-through text-muted-foreground font-normal">{before}</span>}
          <span className={cn('flex items-center', large ? 'gap-1' : 'gap-1.5', before && !large && 'text-base')}>
            {price}
            <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </span>
        </>
      }
    >
      <BreakdownLine label={t('base_cost')} value={formatCurrency(figures.costCents)} />
      {before && <BreakdownLine label={t('price_before_discount')} value={before} valueClassName="line-through" />}
      <BreakdownLine label={before ? t('final_price_with_discount') : t('price_with_margin')} value={price} />
      <div className="border-t" />
      <BreakdownLine
        label={t('real_margin')}
        value={markup === null ? tCommon('notAvailable') : markupText(markup, 1)}
        valueClassName={cn('font-bold', PRICE_COLOR[status])}
      />
      {configuredMarkup !== null && (
        <BreakdownLine
          className="text-xs"
          label={t('configured_margin')}
          value={`${Number(configuredMarkup.toFixed(2))}%`}
          valueClassName="font-normal text-muted-foreground"
        />
      )}
      <div className={cn('flex justify-between gap-4 p-2 rounded', PROFIT_STRIP[status])}>
        <span className="font-semibold">{t('profit_label')}:</span>
        <span className="font-bold">{formatCurrency(figures.profitCents)}</span>
      </div>
      {status === 'loss' && (
        <div className="bg-destructive/10 dark:bg-destructive/20 border border-destructive/30 dark:border-destructive/40 p-3 rounded-md space-y-2 text-xs text-red-700 dark:text-red-300">
          <p className="font-semibold">{t('margin_warning')}</p>
          {configuredMarkup !== null && suggestedPriceCents !== null && (
            <p>
              {t(advice, { margin: Number(configuredMarkup.toFixed(2)) })}:{' '}
              <span className="font-bold">{formatCurrency(suggestedPriceCents)}</span>
            </p>
          )}
        </div>
      )}
      {status === 'low' && (
        <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 p-2 rounded-md text-xs text-amber-700 dark:text-amber-300">
          {t('low_margin_warning')}
        </div>
      )}
    </BreakdownPopover>
  )
}
