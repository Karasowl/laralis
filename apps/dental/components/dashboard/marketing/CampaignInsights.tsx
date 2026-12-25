import { useTranslations } from 'next-intl'
import type { CampaignROI } from '@/hooks/use-campaign-roi'
import { backPerPeso } from '@/lib/calc/ad-verdict'
import { cn } from '@/lib/utils'
import { usePanelCurrency } from '../panel/PanelCurrency'
import { NOTE_TONES } from '../panel/tones'
import { compareCampaigns } from './marketing-view'

/** Best and worst campaign. Nothing to say with a single one or with a tie. */
export function CampaignInsights({ campaigns }: { campaigns: CampaignROI[] }) {
  const t = useTranslations('dashboardComponents.marketingROI')
  const { format } = usePanelCurrency()
  const comparison = compareCampaigns(campaigns)
  if (!comparison) return null

  // The best one may be losing money and the last one earning it, the color follows the money
  const boxes = [
    { key: 'best', campaign: comparison.best, tone: comparison.best.roi > 0 ? NOTE_TONES.good : 'bg-muted/50' },
    { key: 'worst', campaign: comparison.worst, tone: comparison.worst.roi < 0 ? NOTE_TONES.warning : 'bg-muted/50' },
  ]

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
      {boxes.map(({ key, campaign, tone }) => (
        <div key={key} className={cn('min-w-0 rounded-lg border p-3', tone)}>
          <p className="mb-1 text-xs font-medium">{t(`insights.${key}`)}</p>
          <p className="break-words text-sm font-semibold">{campaign.name}</p>
          <p className="flex flex-wrap gap-x-4 text-xs tabular-nums">
            <span>{campaign.platform_name}</span>
            <span>{t('table.roi')}: {format(backPerPeso(campaign.revenueCents, campaign.investmentCents) ?? 0)}</span>
          </p>
        </div>
      ))}
    </div>
  )
}
