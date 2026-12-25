'use client'

import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslations } from 'next-intl'
import { AppLayout } from '@/components/layouts/AppLayout'
import { DeniedPanel } from '@/components/dashboard/panel/DeniedPanel'
import { lazyPiece } from '@/components/dashboard/panel/LazyPiece'
import { OverviewTab } from '@/components/dashboard/panel/OverviewTab'
import { PanelCurrencyProvider } from '@/components/dashboard/panel/PanelCurrency'
import { NoClinics, PanelDenied, PanelError } from '@/components/dashboard/panel/PanelNotices'
import { TabSkeleton } from '@/components/dashboard/panel/PanelSkeletons'
import { PanelTab } from '@/components/dashboard/panel/PanelTab'
import { usePanelAccess } from '@/components/dashboard/panel/use-panel-access'
import { usePanelEntry } from '@/components/dashboard/panel/use-panel-entry'
import { usePanelFilters } from '@/components/dashboard/panel/use-panel-filters'
import { PageHeader } from '@/components/ui/PageHeader'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { SmartFilters } from '@/components/ui/smart-filters'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

const loadCharts = () => import('@/components/dashboard/panel/OverviewCharts')

// The panel opens on the summary, the other tabs download when somebody opens them
const ProfitabilityTab = lazyPiece(
  () => import('@/components/dashboard/panel/ProfitabilityTab').then((module) => module.ProfitabilityTab),
  <TabSkeleton />
)
const PatientsCapacityTab = lazyPiece(
  () => import('@/components/dashboard/panel/PatientsCapacityTab').then((module) => module.PatientsCapacityTab),
  <TabSkeleton />
)
const MarketingTab = lazyPiece(
  () => import('@/components/dashboard/panel/MarketingTab').then((module) => module.MarketingTab),
  <TabSkeleton />
)

const TABS = [
  { value: 'overview', label: 'tabs.overview' },
  { value: 'profitability', label: 'tabs.profitability' },
  { value: 'advanced', label: 'tabs.patientsCapacity' },
  { value: 'marketing', label: 'tabs.marketing' },
]

export default function DashboardPage() {
  const t = useTranslations('dashboard')
  const tReports = useTranslations('reports')
  const [tab, setTab] = useState('overview')
  const panel = usePanelAccess()
  const { clinic, access, loading, failed, noClinics } = panel
  const isOpen = usePanelEntry(panel)
  const { range, comparison, granularity, setGranularity, filters, values, onChange } = usePanelFilters({
    periodOnly: tab !== 'overview',
  })

  // The charts are the heaviest part. They download while the session is read, when the network is idle
  useEffect(() => { loadCharts().catch(() => undefined) }, [])

  // Another screen can send to one of its tabs, as the campaigns do
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get('tab')
    if (TABS.some(({ value }) => value === asked)) setTab(asked as string)
  }, [])

  // The summary has more filters, which take two or three rows on a phone. The other tabs
  // keep the height the bar had there, so the tabs stay under the finger.
  const filterBar = useRef<HTMLDivElement>(null)
  const [filterBarHeight, setFilterBarHeight] = useState(0)
  const openTab = (next: string) => {
    if (tab === 'overview') setFilterBarHeight(filterBar.current?.offsetHeight ?? 0)
    setTab(next)
  }

  const isDenied = !loading && !failed && !noClinics && !access.panel
  const clinicId = loading || failed ? undefined : clinic?.id
  const panelTab = {
    dataKey: clinicId ? `${clinicId}|${range.from}|${range.to}` : null,
    skeleton: <TabSkeleton />,
  }

  // Who works in the treatments never sees the panel go by
  if (!isOpen) return <AppLayout><PageSkeleton /></AppLayout>

  return (
    <AppLayout>
      <PanelCurrencyProvider>
        <div className="mx-auto max-w-[1600px] space-y-4 p-4 sm:space-y-6 lg:p-8">
          {/* The blank keeps the place of the clinic name while it loads */}
          <PageHeader title={t('title')} subtitle={clinic ? t('subtitle', { clinic: clinic.name }) : '\u00A0'} />

          {failed && <PanelError onRetry={() => window.location.reload()} />}
          {noClinics && <NoClinics />}
          {isDenied && <DeniedPanel />}

          {!failed && !noClinics && !isDenied && (
            <>
              <div
                ref={filterBar}
                className={tab === 'overview' ? 'max-sm:min-h-[76px]' : 'max-md:min-h-[var(--filter-bar)]'}
                style={{ '--filter-bar': `${filterBarHeight}px` } as CSSProperties}
              >
                <SmartFilters filters={filters} values={values} onChange={onChange} />
              </div>

              <Tabs value={tab} onValueChange={openTab} className="space-y-6">
                <TabsList className="grid h-auto w-full grid-cols-2 gap-2 p-2 md:max-w-2xl md:grid-cols-4">
                  {TABS.map(({ value, label }) => (
                    <TabsTrigger
                      key={value}
                      value={value}
                      className="h-auto min-h-11 whitespace-normal py-3 text-xs md:text-sm"
                    >
                      {tReports(label)}
                    </TabsTrigger>
                  ))}
                </TabsList>

                <Fragment key={clinicId}>
                  <PanelTab {...panelTab} value="overview" active={tab === 'overview'}>
                    {clinicId && (access.reports ? (
                      <OverviewTab
                        clinicId={clinicId}
                        range={range}
                        comparison={comparison}
                        granularity={granularity}
                        onGranularityChange={setGranularity}
                        access={access}
                      />
                    ) : <PanelDenied />)}
                  </PanelTab>
                  <PanelTab {...panelTab} value="profitability" active={tab === 'profitability'}>
                    {clinicId && (access.reports
                      ? <ProfitabilityTab clinicId={clinicId} range={range} />
                      : <PanelDenied />)}
                  </PanelTab>
                  <PanelTab {...panelTab} value="advanced" active={tab === 'advanced'}>
                    {clinicId && (access.reports
                      ? <PatientsCapacityTab clinicId={clinicId} range={range} canSeeServices={access.services} />
                      : <PanelDenied />)}
                  </PanelTab>
                  <PanelTab {...panelTab} value="marketing" active={tab === 'marketing'}>
                    {clinicId && (access.marketing
                      ? <MarketingTab clinicId={clinicId} range={range} />
                      : <PanelDenied />)}
                  </PanelTab>
                </Fragment>
              </Tabs>
            </>
          )}
        </div>
      </PanelCurrencyProvider>
    </AppLayout>
  )
}
