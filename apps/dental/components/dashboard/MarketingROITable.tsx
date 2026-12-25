'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { DollarSign, Megaphone, Target, TrendingUp, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { CampaignROI } from '@/hooks/use-campaign-roi'
import { backPerPeso } from '@/lib/calc/ad-verdict'
import { totalCampaigns } from '@/lib/calc/channel-roi'
import { cn } from '@/lib/utils'
import { CampaignInsights } from './marketing/CampaignInsights'
import { CampaignSpendButton } from './marketing/CampaignSpendButton'
import { CampaignSpendDialog, type CampaignSpendProps } from './marketing/CampaignSpendDialog'
import { FitAmount } from './panel/FitAmount'
import { usePanelCurrency } from './panel/PanelCurrency'
import { BADGE_TONES, TEXT_TONES, roiTone, type Tone } from './panel/tones'

const STATUS: Record<CampaignROI['status'], { key: 'active' | 'paused' | 'completed'; tone: Tone }> = {
  active: { key: 'active', tone: 'good' },
  inactive: { key: 'paused', tone: 'warning' },
  archived: { key: 'completed', tone: 'neutral' },
}

/** Without the clinic and the period the table only shows, and nothing can be linked from it. */
interface MarketingROITableProps extends Partial<CampaignSpendProps> {
  campaigns: CampaignROI[]
  /** Marketing money of the period that was not linked to any campaign. */
  withoutCampaignCents?: number
  /** The clinic never had a campaign, which is not the same as none in this period. */
  isNew?: boolean
}

export function MarketingROITable({
  campaigns,
  withoutCampaignCents = 0,
  isNew = false,
  clinicId,
  period,
  onSpendChanged,
}: MarketingROITableProps) {
  const t = useTranslations('dashboardComponents.marketingROI')
  const tMarketing = useTranslations('dashboard.marketing')
  const { format } = usePanelCurrency()
  const totals = totalCampaigns(campaigns, withoutCampaignCents)
  const [isSpendOpen, setIsSpendOpen] = useState(false)
  const spend = clinicId && period && { clinicId, period, onSpendChanged }
  const linkButton = spend && (
    <CampaignSpendButton onClick={() => setIsSpendOpen(true)}>{t('linkToCampaign')}</CampaignSpendButton>
  )

  const backText = (cents: number | null) => (cents === null ? t('noInvestmentBasis') : format(cents))
  const totalNote = () => {
    if (withoutCampaignCents > 0) {
      return t(totals.roi === null ? 'unknownReturn' : 'allTheMoney', {
        investment: format(totals.investmentCents),
        revenue: format(totals.revenueCents),
        withoutCampaign: format(withoutCampaignCents),
      })
    }
    // The return leaves out what a free campaign brought, so it says its two amounts
    return totals.roi !== null && totals.paidRevenueCents !== totals.revenueCents && t('paidCampaignsOnly', {
      investment: format(totals.paidInvestmentCents),
      revenue: format(totals.paidRevenueCents),
    })
  }
  const backBadge = ({ roi, revenueCents, investmentCents }: CampaignROI) => (
    <Badge variant="outline" className={cn('whitespace-normal tabular-nums', BADGE_TONES[roiTone(roi)])}>
      {backText(backPerPeso(revenueCents, investmentCents))}
    </Badge>
  )
  const statusBadge = (status: CampaignROI['status']) => (
    <Badge variant="outline" className={cn('shrink-0', BADGE_TONES[STATUS[status].tone])}>
      {t(`status.${STATUS[status].key}`)}
    </Badge>
  )

  return (
    <Card>
      <CardHeader className="p-4 sm:p-6">
        <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
          <Megaphone className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          {t('campaign_roi_analysis')}
        </CardTitle>
        <CardDescription>{t('individual_campaign_performance')}</CardDescription>
      </CardHeader>

      {campaigns.length === 0 && withoutCampaignCents === 0 ? (
        <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
          <div className="py-8 text-center text-muted-foreground">
            <Megaphone className="mx-auto mb-3 h-12 w-12 opacity-20" aria-hidden="true" />
            <p className="text-sm">{isNew ? tMarketing('no_campaigns_message') : t('noCampaigns')}</p>
          </div>
        </CardContent>
      ) : (
        <CardContent className="space-y-6 p-4 pt-0 sm:p-6 sm:pt-0">
          <dl className="grid grid-cols-1 gap-3 rounded-lg bg-muted/30 p-3 sm:grid-cols-3 sm:gap-4 sm:p-4">
            {[
              { icon: DollarSign, label: t('totalInvestment'), value: format(totals.investmentCents), tone: 'neutral' as const },
              { icon: Target, label: t('totalRevenue'), value: format(totals.revenueCents), tone: 'neutral' as const },
              {
                icon: TrendingUp,
                label: t('totalROI'),
                value: totals.roi === null && withoutCampaignCents > 0 ? t('notKnownYet') : backText(totals.backPerPesoCents),
                tone: roiTone(totals.roi),
                note: totalNote(),
              },
            ].map(({ icon: Icon, label, value, tone, note }) => (
              <div key={label} className="min-w-0">
                <dt className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {label}
                </dt>
                <dd className={cn('break-words text-lg font-bold tabular-nums', TEXT_TONES[tone])}>
                  <FitAmount amount={value} />
                </dd>
                {note && <dd className="mt-1 text-xs text-muted-foreground">{note}</dd>}
              </div>
            ))}
          </dl>

          <div className="hidden rounded-md border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('table.campaign')}</TableHead>
                  <TableHead className="text-right">{t('table.investment')}</TableHead>
                  <TableHead className="text-right">{t('table.revenue')}</TableHead>
                  <TableHead className="text-right">{t('table.patients')}</TableHead>
                  <TableHead className="text-right">{t('table.roi')}</TableHead>
                  <TableHead>{t('table.status')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.map((campaign) => (
                  <TableRow key={campaign.id}>
                    <TableCell>
                      <p className="break-words font-medium">{campaign.name}</p>
                      <p className="text-xs text-muted-foreground">{campaign.platform_name}</p>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{format(campaign.investmentCents)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{format(campaign.revenueCents)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                        {campaign.patientsCount}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">{backBadge(campaign)}</TableCell>
                    <TableCell>{statusBadge(campaign.status)}</TableCell>
                  </TableRow>
                ))}
                {withoutCampaignCents > 0 && (
                  <TableRow>
                    <TableCell className="font-medium">{t('withoutCampaign')}</TableCell>
                    <TableCell className="text-right tabular-nums">{format(withoutCampaignCents)}</TableCell>
                    <TableCell colSpan={4} className="text-xs text-muted-foreground">
                      <div className="flex items-center justify-between gap-3">
                        {t('withoutCampaignHint')}
                        {linkButton}
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <ul className="space-y-3 md:hidden">
            {campaigns.map((campaign) => (
              <li key={campaign.id} className="space-y-2 rounded-lg border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium">{campaign.name}</p>
                    <p className="text-xs text-muted-foreground">{campaign.platform_name}</p>
                  </div>
                  {statusBadge(campaign.status)}
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">{t('table.investment')}</dt>
                    <dd className="break-words font-medium tabular-nums">
                      <FitAmount amount={format(campaign.investmentCents)} />
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">{t('table.revenue')}</dt>
                    <dd className="break-words font-medium tabular-nums">
                      <FitAmount amount={format(campaign.revenueCents)} />
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">{t('table.patients')}</dt>
                    <dd className="font-medium tabular-nums">{campaign.patientsCount}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">{t('table.roi')}</dt>
                    <dd>{backBadge(campaign)}</dd>
                  </div>
                </dl>
              </li>
            ))}
            {withoutCampaignCents > 0 && (
              <li className="space-y-2 rounded-lg border p-3 text-xs">
                <p className="text-sm font-medium">{t('withoutCampaign')}</p>
                <dl>
                  <dt className="text-muted-foreground">{t('table.investment')}</dt>
                  <dd className="font-medium tabular-nums"><FitAmount amount={format(withoutCampaignCents)} /></dd>
                </dl>
                <p className="text-muted-foreground">{t('withoutCampaignHint')}</p>
                {linkButton}
              </li>
            )}
          </ul>

          {spend && totals.investmentCents > 0 && (
            <CampaignSpendButton variant="ghost" className="text-muted-foreground" onClick={() => setIsSpendOpen(true)}>
              {t('reviewSpend')}
            </CampaignSpendButton>
          )}

          <CampaignInsights campaigns={campaigns} />
        </CardContent>
      )}
      {spend && <CampaignSpendDialog open={isSpendOpen} onOpenChange={setIsSpendOpen} {...spend} />}
    </Card>
  )
}
