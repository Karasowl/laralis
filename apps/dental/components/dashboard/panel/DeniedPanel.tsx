'use client'

import { useTranslations } from 'next-intl'
import { Activity, DollarSign, Receipt, Users } from 'lucide-react'
import { MetricCard } from '../MetricCard'
import { KPI_GRID, MASKED } from './KpiCards'
import { PanelDenied } from './PanelNotices'

/** The panel for who may not see its numbers. */
export function DeniedPanel() {
  const t = useTranslations('dashboard')
  const tNav = useTranslations('navigation')
  const tPeriod = useTranslations('dashboardComponents.periodMetrics')

  return (
    <>
      <PanelDenied />
      <div className={KPI_GRID}>
        <MetricCard title={tPeriod('revenue.month')} value={MASKED} icon={DollarSign} color="text-green-600" />
        <MetricCard title={tPeriod('expenses.month')} value={MASKED} icon={Receipt} color="text-destructive" />
        <MetricCard title={t('attended_patients')} value={MASKED} icon={Users} />
        <MetricCard title={tNav('treatments')} value={MASKED} icon={Activity} color="text-purple-600" />
      </div>
    </>
  )
}
