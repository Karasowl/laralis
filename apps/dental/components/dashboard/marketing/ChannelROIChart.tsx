'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Megaphone } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, ResponsiveContainer, Text, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { CampaignROI } from '@/hooks/use-campaign-roi'
import { backPerPeso } from '@/lib/calc/ad-verdict'
import { cn } from '@/lib/utils'
import { AXIS_TICK, ChartTooltip } from '../panel/ChartTooltip'
import { usePanelCurrency } from '../panel/PanelCurrency'
import { BADGE_TONES, roiTone, type Tone } from '../panel/tones'
import { CampaignInsights } from './CampaignInsights'

const BAR_COLORS: Record<Tone, string> = {
  good: 'hsl(142 76% 36%)',
  info: 'hsl(217 91% 60%)',
  warning: 'hsl(38 92% 50%)',
  bad: 'hsl(0 84% 60%)',
  neutral: 'hsl(var(--muted-foreground))',
}
const ROW_HEIGHT = 44
const MIN_HEIGHT = 224

interface ChannelROIChartProps {
  campaigns: CampaignROI[]
  /** The clinic never had a campaign, which is not the same as none in this period. */
  isNew: boolean
}

export function ChannelROIChart({ campaigns, isNew }: ChannelROIChartProps) {
  const t = useTranslations('dashboard.marketing')
  const tRoi = useTranslations('dashboardComponents.marketingROI')
  const { format } = usePanelCurrency()

  const sorted = campaigns
    .map((campaign) => ({ ...campaign, back: backPerPeso(campaign.revenueCents, campaign.investmentCents) }))
    .sort((a, b) => (b.back ?? -Infinity) - (a.back ?? -Infinity))
  const backText = (cents: number | null) => (cents === null ? tRoi('noInvestmentBasis') : format(cents))
  const nameOf = (id: string) => sorted.find((campaign) => campaign.id === id)?.name ?? ''

  return (
    <Card data-testid="channel-roi-chart-card">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
          <Megaphone className="h-5 w-5 shrink-0" aria-hidden="true" />
          {t('channel_roi')}
        </CardTitle>
        <CardDescription>{t('channel_roi_description', { one: format(100) })}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6 p-4 pt-0 sm:p-6 sm:pt-0">
        {sorted.length === 0 ? (
          <div className="flex min-h-56 flex-col items-center justify-center text-muted-foreground">
            <Megaphone className="mb-4 h-12 w-12 text-muted-foreground/50" aria-hidden="true" />
            <p className="text-center text-sm">{isNew ? t('no_campaigns_message') : tRoi('noCampaigns')}</p>
            {isNew && (
              <Button asChild className="mt-4">
                <Link href="/marketing">{t('create_first_campaign')}</Link>
              </Button>
            )}
          </div>
        ) : (
          <>
            {sorted.some((campaign) => campaign.back !== null) ? (
              <div
                data-testid="channel-roi-chart"
                className="text-muted-foreground"
                style={{ height: Math.max(MIN_HEIGHT, sorted.length * ROW_HEIGHT + 48) }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sorted} layout="vertical" margin={{ top: 4, right: 52, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
                    <XAxis type="number" tick={AXIS_TICK} tickFormatter={(value: number) => format(value)} />
                    {/* Keyed by id, two campaigns may share a name */}
                    <YAxis
                      type="category"
                      dataKey="id"
                      width={104}
                      interval={0}
                      // It is cut where it no longer fits, and the bubble has the whole name
                      tick={({ x, y, payload }) => (
                        <Text
                          x={x}
                          y={y}
                          width={x}
                          maxLines={1}
                          breakAll
                          textAnchor="end"
                          verticalAnchor="middle"
                          fill={AXIS_TICK.fill}
                          style={{ fontSize: AXIS_TICK.fontSize }}
                        >
                          {nameOf(payload.value)}
                        </Text>
                      )}
                    />
                    {/* Where the money that was spent is back. A shorter bar lost some of it */}
                    <ReferenceLine x={100} ifOverflow="extendDomain" stroke="currentColor" strokeDasharray="5 5" />
                    <Tooltip
                      filterNull={false}
                      cursor={{ fill: 'hsl(var(--muted))', opacity: 0.4 }}
                      content={({ active, payload }) => {
                        const campaign = payload?.[0]?.payload as (typeof sorted)[number] | undefined
                        if (!active || !campaign) return null
                        return (
                          <ChartTooltip
                            testId="channel-roi-tooltip"
                            // The names of the axis take a third of a phone, and the bubble starts after them
                            className="max-sm:max-w-[170px]"
                            title={campaign.name}
                            rows={[
                              { name: tRoi('table.roi'), value: backText(campaign.back) },
                              { name: t('spent'), value: format(campaign.investmentCents) },
                              { name: t('revenue'), value: format(campaign.revenueCents) },
                              { name: tRoi('table.patients'), value: String(campaign.patientsCount) },
                            ]}
                          />
                        )
                      }}
                    />
                    <Bar dataKey="back" radius={4} maxBarSize={28}>
                      {sorted.map((campaign) => (
                        <Cell key={campaign.id} fill={BAR_COLORS[roiTone(campaign.roi)]} />
                      ))}
                      <LabelList
                        dataKey="back"
                        content={({ x, y, width, height, value }) => (
                          typeof value !== 'number' ? null : (
                            <text
                              x={Number(x) + Number(width) + 6}
                              y={Number(y) + Number(height) / 2}
                              dominantBaseline="central"
                              className="fill-foreground text-xs"
                            >
                              {format(value)}
                            </text>
                          )
                        )}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              // There are no bars to draw, and a note over the chart would cover the names
              <p className="rounded-lg border p-3 text-center text-sm text-muted-foreground">{t('roas_no_spend')}</p>
            )}

            <ul className="space-y-3">
              {sorted.map((campaign) => (
                <li key={campaign.id} className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
                  <div className="min-w-0">
                    <p className="break-words font-medium">{campaign.name}</p>
                    <p className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                      <span>{campaign.platform_name}</span>
                      <span>{t('new_patients_count', { count: campaign.patientsCount })}</span>
                      <span>{t('spent')}: {format(campaign.investmentCents)}</span>
                    </p>
                  </div>
                  <Badge variant="outline" className={cn('shrink-0 tabular-nums', BADGE_TONES[roiTone(campaign.roi)])}>
                    {campaign.back === null ? backText(null) : tRoi('backPerPeso', { amount: backText(campaign.back) })}
                  </Badge>
                </li>
              ))}
            </ul>

            <CampaignInsights campaigns={sorted} />
          </>
        )}
      </CardContent>
    </Card>
  )
}
