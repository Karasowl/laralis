'use client'

import { useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Clock, Calendar, Settings, RefreshCw, TrendingUp } from 'lucide-react'
import { categoryNamer } from '@/app/fixed-costs/category-breakdown'
import { useWorkspace } from '@/contexts/workspace-context'
import { PermissionGate } from '@/components/auth/PermissionGate'
import { AppLayout } from '@/components/layouts/AppLayout'
import { useAccess } from '@/components/pricing/use-access'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { LoadFailed } from '@/components/pricing/LoadFailed'
import { Skeleton } from '@/components/ui/skeleton'
import { useCategories } from '@/hooks/use-categories'
import { useTimeSettings, type TimeSettings } from '@/hooks/use-time-settings'
import { formatCurrency, formatNumber, getCategoryDisplayName } from '@/lib/format'
import { cn } from '@/lib/utils'
import { TimeMetricCard } from './components/TimeMetricCard'
import { CostBreakdown } from './components/CostBreakdown'
import { TimeSettingsDialog } from './components/TimeSettingsDialog'

const NO_VALUE = '-'

export default function TimeSettingsPage() {
  const t = useTranslations('time')
  const tRoot = useTranslations()
  const locale = useLocale() === 'en' ? 'en' : 'es'
  const { currentClinic, clinics, setCurrentClinic, workspace, loading: workspaceLoading } = useWorkspace()
  const { allowed, loading: permissionsLoading } = useAccess()
  const canEdit = allowed('settings.edit')
  const router = useRouter()

  const {
    settings,
    calculations,
    fixedCosts,
    assetsDepreciation,
    totalFixedCosts,
    hasRecord,
    costsAvailable,
    settingsRead,
    ready,
    loading,
    error,
    saveSettings,
    refreshData
  } = useTimeSettings({
    clinicId: currentClinic?.id,
    refreshOnReturn: true
  })

  const [settingsModalOpen, setSettingsModalOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const handleRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    const updated = await refreshData()
    setRefreshing(false)
    if (updated) toast.success(t('refreshed'))
    else toast.error(t('refresh_error'))
  }

  const handleSave = async (changes: Partial<TimeSettings>) => {
    const success = await saveSettings(changes)
    if (!success) return false

    const fromSetup = (typeof window !== 'undefined' && sessionStorage.getItem('return_to_setup') === '1')
    const inOnboarding = (workspace?.onboarding_completed === false) || (workspace?.onboarding_completed === undefined && fromSetup)
    if (inOnboarding) {
      try {
        if (typeof window !== 'undefined') {
          window.localStorage?.setItem('setup_time_done', 'true')
        }
      } catch {}
      try { if (typeof window !== 'undefined') sessionStorage.removeItem('return_to_setup') } catch {}
      router.push('/setup')
    }
    return true
  }

  useEffect(() => {
    if (!currentClinic && clinics?.length) {
      try {
        setCurrentClinic(clinics[0])
      } catch {}
    }
  }, [currentClinic, clinics, setCurrentClinic])

  // A dash instead of a zero for what is not known yet
  const amount = (value: number) =>
    hasRecord ? formatNumber(value, locale, { maximumFractionDigits: 2 }) : NO_VALUE
  const cost = (cents: number) => (hasRecord && costsAvailable ? formatCurrency(cents) : NO_VALUE)

  // The same names as the Fixed costs screen
  const { categories } = useCategories('fixed_costs')
  const nameOf = categoryNamer(categories, locale, (code) => getCategoryDisplayName(code, tRoot))

  // The gate shows nothing while it reads the permissions, so it only comes in when they are missing
  if (!permissionsLoading && !allowed('settings.view')) {
    return (
      <AppLayout>
        <div className="p-4 lg:p-8 max-w-7xl mx-auto">
          <PermissionGate permission="settings.view" fallbackType="message">{null}</PermissionGate>
        </div>
      </AppLayout>
    )
  }

  if (!ready && (loading || workspaceLoading)) {
    return (
      <AppLayout>
        <div className="p-4 lg:p-8 max-w-7xl mx-auto">
          <PageHeader
            title={t('title')}
            subtitle={t('subtitle')}
          />
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 mt-6">
            {[1, 2, 3, 4].map(i => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
        </div>
      </AppLayout>
    )
  }

  if (ready && !settingsRead) {
    return (
      <AppLayout>
        <div className="p-4 lg:p-8 max-w-7xl mx-auto">
          <PageHeader title={t('title')} subtitle={t('subtitle')} />
          <LoadFailed title={t('loadFailed')} onRetry={refreshData} />
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="p-4 lg:p-8 max-w-7xl mx-auto space-y-6">
        <PageHeader
          title={t('title')}
          subtitle={t('subtitle')}
          actions={
            <div className="flex flex-wrap justify-end gap-2">
              {(permissionsLoading || canEdit) && (
                <Button
                  variant="outline"
                  onClick={() => setSettingsModalOpen(true)}
                  disabled={!canEdit}
                >
                  <Settings className="h-4 w-4 mr-2" />
                  {t('adjust_settings')}
                </Button>
              )}
              <Button
                variant="outline"
                onClick={handleRefresh}
                // Disabled would take the keyboard away from it, and it would not come back
                aria-disabled={refreshing}
                className="aria-disabled:opacity-50"
              >
                <RefreshCw className={cn('h-4 w-4 mr-2', refreshing && 'animate-spin')} />
                {t('refresh')}
              </Button>
            </div>
          }
        />

        {/* Current Settings */}
        <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          <TimeMetricCard
            icon={Calendar}
            title={t('work_days')}
            value={amount(settings.work_days)}
            subtitle={t('per_month')}
            variant="primary"
          />
        
          <TimeMetricCard
            icon={Clock}
            title={t('hours_per_day')}
            value={amount(settings.hours_per_day)}
            subtitle={t('scheduled')}
            variant="primary"
          />
        
          <TimeMetricCard
            icon={TrendingUp}
            title={t('productivity')}
            value={hasRecord ? `${amount(settings.real_pct)}%` : NO_VALUE}
            subtitle={t('real_time')}
            variant="success"
          />
        </div>

        {/* Time Calculations */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">{t('time_calculations')}</CardTitle>
            <CardDescription className="text-xs sm:text-sm">{t('based_on_settings')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <p className="text-xs sm:text-sm text-muted-foreground">{t('hours_month')}</p>
                <p className="text-lg sm:text-xl lg:text-2xl font-bold tabular-nums">{amount(calculations.hoursMonth)}</p>
              </div>

              <div className="space-y-1">
                <p className="text-xs sm:text-sm text-muted-foreground">{t('hours_year')}</p>
                <p className="text-lg sm:text-xl lg:text-2xl font-bold tabular-nums">{amount(calculations.hoursYear)}</p>
              </div>

              <div className="space-y-1">
                <p className="text-xs sm:text-sm text-muted-foreground">{t('productive_hours_month')}</p>
                <p className="text-lg sm:text-xl lg:text-2xl font-bold text-green-700 dark:text-green-400 tabular-nums">{amount(calculations.realHoursMonth)}</p>
              </div>

              <div className="space-y-1">
                <p className="text-xs sm:text-sm text-muted-foreground">{t('productive_hours_year')}</p>
                <p className="text-lg sm:text-xl lg:text-2xl font-bold text-green-700 dark:text-green-400 tabular-nums">{amount(calculations.realHoursYear)}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Cost Analysis */}
        <div className="grid gap-4 grid-cols-1 md:grid-cols-2">
          <CostBreakdown
            costs={fixedCosts}
            depreciation={assetsDepreciation}
            total={totalFixedCosts}
            nameOf={nameOf}
            unavailableText={costsAvailable ? undefined : t(error ? 'costs_failed' : 'costs_hidden')}
          />

          <Card>
            <CardHeader>
              <CardTitle className="text-base sm:text-lg">{t('cost_per_time')}</CardTitle>
              <CardDescription className="text-xs sm:text-sm">{t('fixed_cost_allocation')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 sm:space-y-4">
              {costsAvailable && totalFixedCosts === 0 && (
                <p className="text-xs sm:text-sm text-amber-700 dark:text-amber-400">{t('fixed_costs_missing')}</p>
              )}

              <div className="p-3 sm:p-4 bg-primary/10 dark:bg-primary/20/30 border border-primary/30 dark:border-blue-900/50 rounded-lg transition-colors">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-medium text-foreground">{t('cost_per_minute')}</p>
                    <p className="text-[10px] sm:text-xs text-foreground/70">{t('productive_minute')}</p>
                  </div>
                  <p className="text-lg sm:text-xl lg:text-2xl font-bold text-blue-700 dark:text-blue-300 tabular-nums shrink-0">{cost(calculations.fixedCostPerMinuteCents)}</p>
                </div>
              </div>

              <div className="p-3 sm:p-4 bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-900/50 rounded-lg transition-colors">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-medium text-foreground">{t('cost_per_hour')}</p>
                    <p className="text-[10px] sm:text-xs text-foreground/70">{t('productive_hour')}</p>
                  </div>
                  <p className="text-lg sm:text-xl lg:text-2xl font-bold text-green-700 dark:text-green-400 tabular-nums shrink-0">{cost(calculations.fixedCostPerHourCents)}</p>
                </div>
              </div>

              <div className="pt-3 border-t">
                <p className="text-xs sm:text-sm text-muted-foreground">
                  {t('cost_explanation')}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Minutes Summary */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">{t('minutes_summary')}</CardTitle>
            <CardDescription className="text-xs sm:text-sm">{t('total_productive_time')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
              <div className="text-center p-2 sm:p-3 rounded-lg bg-muted/50">
                <p className="text-xs sm:text-sm text-muted-foreground">{t('minutes_month')}</p>
                <p className="text-base sm:text-lg lg:text-xl font-semibold tabular-nums">{amount(calculations.minutesMonth)}</p>
              </div>

              <div className="text-center p-2 sm:p-3 rounded-lg bg-muted/50">
                <p className="text-xs sm:text-sm text-muted-foreground">{t('minutes_year')}</p>
                <p className="text-base sm:text-lg lg:text-xl font-semibold tabular-nums">{amount(calculations.minutesYear)}</p>
              </div>

              <div className="text-center p-2 sm:p-3 rounded-lg bg-green-50 dark:bg-green-950/30">
                <p className="text-xs sm:text-sm text-muted-foreground">{t('productive_minutes_month')}</p>
                <p className="text-base sm:text-lg lg:text-xl font-semibold text-green-700 dark:text-green-400 tabular-nums">
                  {amount(calculations.realMinutesMonth)}
                </p>
              </div>

              <div className="text-center p-2 sm:p-3 rounded-lg bg-green-50 dark:bg-green-950/30">
                <p className="text-xs sm:text-sm text-muted-foreground">{t('productive_minutes_year')}</p>
                <p className="text-base sm:text-lg lg:text-xl font-semibold text-green-700 dark:text-green-400 tabular-nums">
                  {amount(calculations.realMinutesYear)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <TimeSettingsDialog
          open={settingsModalOpen}
          onOpenChange={setSettingsModalOpen}
          settings={settings}
          clinicId={currentClinic?.id}
          canDetectDays={allowed('break_even.view')}
          onSave={handleSave}
        />
      </div>
    </AppLayout>
  )
}
