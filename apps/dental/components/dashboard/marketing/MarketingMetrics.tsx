'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { DollarSign, Target, TrendingUp, Users, type LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import type { MarketingMetrics as MarketingMetricsData } from '@/hooks/use-marketing-metrics'
import { FitAmount } from '../panel/FitAmount'
import { HelpTip } from '../panel/HelpTip'
import { usePanelCurrency } from '../panel/PanelCurrency'
import { BADGE_TONES, type Tone } from '../panel/tones'
import { costPerNewPatient } from './marketing-view'

interface MarketingMetricsProps {
  data: MarketingMetricsData
  /** Pesos that the campaigns brought for each peso spent, null without spending and undefined when unknown. */
  roas?: number | null
}

const RATIO_TONES: Record<string, Tone> = { excellent: 'good', good: 'info', acceptable: 'warning', critical: 'bad' }

export const MARKETING_GRID = 'grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5'

function Metric({ icon: Icon, color, label, help, value, badge, note }: {
  icon: LucideIcon
  color: string
  label: string
  help: ReactNode
  value: string
  badge?: { label: string; tone: Tone }
  note?: string
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className={`rounded-lg p-2 text-white ${color}`}>
            <Icon className="h-4 w-4" aria-hidden="true" />
          </div>
          {badge && <Badge variant="outline" className={BADGE_TONES[badge.tone]}>{badge.label}</Badge>}
        </div>
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-1.5 sm:justify-start">
            <h3 className="text-xs text-muted-foreground sm:text-sm">{label}</h3>
            <HelpTip label={label} className="mt-0.5">{help}</HelpTip>
          </div>
          <p className="break-words text-lg font-bold tabular-nums sm:text-xl"><FitAmount amount={value} /></p>
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>
      </CardContent>
    </Card>
  )
}

export function MarketingMetrics({ data, roas }: MarketingMetricsProps) {
  const t = useTranslations('dashboard.marketing')
  const tCommon = useTranslations('common')
  const { format } = usePanelCurrency()

  const { metrics, rawData } = data
  const cacCents = costPerNewPatient(rawData.marketingExpensesCents, rawData.newPatientsCount)
  const hasSpend = rawData.marketingExpensesCents > 0
  // With nothing billed yet the value of a patient is still unknown, not zero
  const hasRatio = hasSpend && cacCents !== null && metrics.ltv.cents > 0
  // The value of a patient may come from the whole history of the clinic or only from the period
  const isLifetime = 'lifetimePatients' in rawData
  const quality = metrics.ltvCacRatio.quality.label
  // Without leads the route sends another number: patients seen out of every one registered
  const conversion = rawData.conversionSource === 'leads' ? metrics.conversionRate.value : null
  const hasRoas = roas !== null && roas !== undefined
  const roasTone: Tone = !hasRoas ? 'neutral' : roas >= 4 ? 'good' : roas >= 2 ? 'info' : 'warning'

  return (
    <div className={MARKETING_GRID}>
      <Metric
        icon={DollarSign}
        color="bg-blue-600"
        label={t('cac')}
        help={t('cac_tooltip')}
        value={cacCents === null ? tCommon('notAvailable') : format(cacCents)}
        note={!hasSpend ? t('cac_no_spend') : cacCents === null ? t('cac_no_patients') : t('cac_description')}
      />
      <Metric
        icon={TrendingUp}
        color="bg-emerald-600"
        label={t('ltv')}
        help={t(isLifetime ? 'ltv_tooltip' : 'ltv_tooltip_period')}
        value={format(metrics.ltv.cents)}
        note={t('ltv_description')}
      />
      <Metric
        icon={Target}
        color="bg-purple-600"
        label={t('ltv_cac_ratio')}
        help={t('ratio_tooltip')}
        value={hasRatio ? `${metrics.ltvCacRatio.value.toFixed(1)}x` : tCommon('notAvailable')}
        badge={hasRatio && RATIO_TONES[quality] ? { label: t(quality), tone: RATIO_TONES[quality] } : undefined}
        note={hasRatio && RATIO_TONES[quality] ? t(`ratio_${quality}_desc`) : t('ratio_no_data')}
      />
      <Metric
        icon={Users}
        color="bg-orange-600"
        label={t('conversion_rate')}
        help={t('conversion_tooltip')}
        value={conversion === null ? tCommon('notAvailable') : `${conversion.toFixed(1)}%`}
        badge={conversion === null
          ? undefined
          : conversion >= 15
            ? { label: t('high'), tone: 'good' }
            : conversion >= 8 ? { label: t('average'), tone: 'info' } : { label: t('low'), tone: 'warning' }}
        note={conversion === null ? t('conversion_no_leads') : t('conversion_description')}
      />
      <Metric
        icon={TrendingUp}
        color="bg-indigo-600"
        label={t('roas')}
        help={
          <div className="space-y-2">
            <p>{t('roas_tooltip')}</p>
            <p className="text-xs text-muted-foreground">{t('ltv_cac_vs_roas')}</p>
          </div>
        }
        value={hasRoas ? `${roas.toFixed(1)}x` : tCommon('notAvailable')}
        badge={hasRoas ? {
          label: t(roasTone === 'good' ? 'roas_excellent' : roasTone === 'info' ? 'roas_good' : 'roas_needs_improvement'),
          tone: roasTone,
        } : undefined}
        note={hasRoas ? t('roas_benchmark') : roas === null ? t('roas_no_spend') : undefined}
      />
    </div>
  )
}
