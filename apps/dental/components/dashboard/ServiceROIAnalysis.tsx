'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Activity, Clock, DollarSign, Gem, TrendingUp, type LucideIcon } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { groupRoiByFamily, type ROIAnalysis } from '@/lib/calc/service-roi'
import { ServiceGrouping } from './panel/ServiceGrouping'
import { FitAmount } from './panel/FitAmount'
import { FormulaHelp, HelpTip } from './panel/HelpTip'
import { usePanelCurrency } from './panel/PanelCurrency'
import { formatPeriod } from './panel/period-text'
import { TEXT_TONES } from './panel/tones'
import { ServiceMatrix } from './profitability/ServiceMatrix'
import { ServiceOpportunities } from './profitability/ServiceOpportunities'
import { ServicesByTotalProfit, ServicesByUnitProfit } from './profitability/ServiceRanking'

const VIEWS: { value: string; label: string; icon: LucideIcon }[] = [
  { value: 'total', label: 'tabs.total', icon: DollarSign },
  { value: 'unit', label: 'tabs.unit', icon: Gem },
  { value: 'matrix', label: 'tabs.matrix', icon: Activity },
  { value: 'opportunities', label: 'tabs.opportunities', icon: TrendingUp },
]

function SummaryCard({ icon: Icon, iconClass, label, help, children }: {
  icon: LucideIcon
  iconClass: string
  label: string
  help?: ReactNode
  children: ReactNode
}) {
  return (
    <Card>
      <CardContent className="p-3 sm:p-4">
        <div className={cn('mb-2 flex h-8 w-8 items-center justify-center rounded-lg sm:h-10 sm:w-10', iconClass)}>
          <Icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
        </div>
        <div className="mb-1 flex items-start justify-between gap-1.5 sm:justify-start">
          <h3 className="text-xs uppercase tracking-wide text-muted-foreground">{label}</h3>
          {help && <HelpTip label={label}>{help}</HelpTip>}
        </div>
        {children}
      </CardContent>
    </Card>
  )
}

interface ServiceROIAnalysisProps {
  data: ROIAnalysis
  /** Goes right under the summary, to explain its numbers. */
  children?: ReactNode
}

export function ServiceROIAnalysis({ data: byService, children }: ServiceROIAnalysisProps) {
  const [byFamily, setByFamily] = useState(false)
  const data = useMemo(() => byFamily ? groupRoiByFamily(byService) : byService, [byFamily, byService])
  const t = useTranslations('dashboardComponents.serviceROI')
  const locale = useLocale()
  const { format, formatPercent } = usePanelCurrency()

  if (data.services.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg sm:text-2xl">
            <TrendingUp className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            {t('title')}
          </CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </CardHeader>
        <CardContent className="py-8 text-center text-muted-foreground">
          <Activity className="mx-auto mb-3 h-12 w-12 opacity-20" aria-hidden="true" />
          <p className="text-sm">{t('noData')}</p>
          <p className="mt-2 text-xs">{t('noDataHint')}</p>
        </CardContent>
      </Card>
    )
  }

  const { totals } = data
  const value = 'break-words text-base font-bold tabular-nums sm:text-lg lg:text-2xl'

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <SummaryCard
          icon={DollarSign}
          iconClass="bg-emerald-100 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-400"
          label={t('summary.totalProfit')}
          help={
            <FormulaHelp
              formula={t('summary.tooltips.totalProfit.formula')}
              explanation={t('summary.tooltips.totalProfit.explanation')}
            />
          }
        >
          <p className={cn(value, totals.total_profit_cents < 0 ? TEXT_TONES.bad : TEXT_TONES.good)}>
            <FitAmount amount={format(totals.total_profit_cents)} />
          </p>
        </SummaryCard>
        <SummaryCard
          icon={Activity}
          iconClass="bg-blue-100 text-blue-600 dark:bg-blue-950/30 dark:text-blue-400"
          label={t('summary.totalTreatments')}
        >
          <p className={value}>{totals.total_sales}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t('summary.totalTreatmentsNote')}</p>
        </SummaryCard>
        <SummaryCard
          icon={TrendingUp}
          iconClass="bg-purple-100 text-purple-600 dark:bg-purple-950/30 dark:text-purple-400"
          label={t('summary.avgROI')}
          help={
            <FormulaHelp
              formula={t('summary.tooltips.avgROI.formula')}
              explanation={t('summary.tooltips.avgROI.explanation')}
            />
          }
        >
          <p className={value}>{totals.avg_roi_percentage === null ? t('noCostBasis') : formatPercent(totals.avg_roi_percentage)}</p>
        </SummaryCard>
        <SummaryCard
          icon={Clock}
          iconClass="bg-amber-100 text-amber-600 dark:bg-amber-950/30 dark:text-amber-400"
          label={t('summary.period')}
        >
          <p className="text-xs font-semibold sm:text-sm">
            {formatPeriod({ from: data.period_start, to: data.period_end }, locale)}
          </p>
        </SummaryCard>
      </div>

      {children}

      <Tabs defaultValue="total" className="space-y-4">
        <ServiceGrouping byFamily={byFamily} onChange={setByFamily} />
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
          {VIEWS.map(({ value: view, label, icon: Icon }) => (
            <TabsTrigger key={view} value={view} className="min-h-11 min-w-0 gap-2 whitespace-normal px-2 sm:px-3">
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t(label)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="total"><ServicesByTotalProfit services={data.services} byFamily={byFamily} /></TabsContent>
        <TabsContent value="unit"><ServicesByUnitProfit services={data.services} byFamily={byFamily} /></TabsContent>
        <TabsContent value="matrix"><ServiceMatrix services={data.services} byFamily={byFamily} /></TabsContent>
        <TabsContent value="opportunities"><ServiceOpportunities data={data} byFamily={byFamily} /></TabsContent>
      </Tabs>
    </div>
  )
}
