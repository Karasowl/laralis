'use client'

import { useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Clock, Calendar, Settings, RefreshCw, Users } from 'lucide-react'
import { useSetupStep } from '@/app/assets/use-setup-step'
import { categoryNamer } from '@/app/fixed-costs/category-breakdown'
import { useWorkspace } from '@/contexts/workspace-context'
import { PermissionGate } from '@/components/auth/PermissionGate'
import { AppLayout } from '@/components/layouts/AppLayout'
import { useAccess } from '@/components/pricing/use-access'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { LoadFailed } from '@/components/pricing/LoadFailed'
import { Skeleton } from '@/components/ui/skeleton'
import { useCategories } from '@/hooks/use-categories'
import { useTimeSettings, type TimeSettings } from '@/hooks/use-time-settings'
import { formatCurrency, formatNumber, getCategoryDisplayName } from '@/lib/format'
import { cn } from '@/lib/utils'
import { TimeMetricCard } from './components/TimeMetricCard'
import { CostBreakdown } from './components/CostBreakdown'
import { CostPerTimeCard } from './components/CostPerTimeCard'
import { TimeSettingsDialog } from './components/TimeSettingsDialog'

const NO_VALUE = '-'

export default function TimeSettingsPage() {
  const t = useTranslations('time')
  const tRoot = useTranslations()
  const locale = useLocale() === 'en' ? 'en' : 'es'
  const { currentClinic, clinics, setCurrentClinic, loading: workspaceLoading } = useWorkspace()
  const { allowed, loading: permissionsLoading } = useAccess()
  const canEdit = allowed('settings.edit')
  const backToSetup = useSetupStep()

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
    const saved = await saveSettings(changes)
    if (saved) backToSetup()
    return saved
  }

  useEffect(() => {
    if (!currentClinic && clinics?.length) {
      try {
        setCurrentClinic(clinics[0])
      } catch {}
    }
  }, [currentClinic, clinics, setCurrentClinic])

  const hasSchedule = hasRecord && calculations.realHoursMonth > 0
  const costKnown = hasSchedule && costsAvailable && totalFixedCosts > 0
  // One step at a time, because without a schedule the fixed costs would not be enough
  const missingCosts = costsAvailable && totalFixedCosts === 0 ? 'costs' : null
  const missing = hasSchedule ? missingCosts : 'schedule'

  // A dash instead of a zero for what is not known yet
  const number = (value: number, decimals = 2) => formatNumber(value, locale, { maximumFractionDigits: decimals })
  const amount = (value: number) => (hasRecord ? number(value) : NO_VALUE)
  const cost = (cents: number) => (costKnown ? formatCurrency(cents) : NO_VALUE)
  const hours: Array<[string, number]> = [
    [t('open_hours_month'), calculations.hoursMonth],
    [t('open_hours_year'), calculations.hoursYear],
    [t('patient_hours_month'), calculations.realHoursMonth],
    [t('patient_hours_year'), calculations.realHoursYear],
  ]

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

        <CostPerTimeCard
          perMinute={cost(calculations.fixedCostPerMinuteCents)}
          perHour={cost(calculations.fixedCostPerHourCents)}
          shared={costKnown ? { total: formatCurrency(totalFixedCosts), hours: number(calculations.realHoursMonth) } : null}
          missing={missing}
          unavailableText={costsAvailable ? undefined : t(error ? 'costs_failed' : 'costs_hidden')}
          onSetSchedule={canEdit ? () => setSettingsModalOpen(true) : undefined}
          canSeeFixedCosts={allowed('fixed_costs.view')}
          days={{ written: settings.work_days, weekdays: settings.working_days_config }}
        />

        <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          <TimeMetricCard
            icon={Calendar}
            title={t('work_days')}
            value={amount(settings.work_days)}
            subtitle={t('per_month_for_cost')}
            variant="primary"
          />

          <TimeMetricCard
            icon={Clock}
            title={t('open_hours')}
            value={amount(settings.hours_per_day)}
            subtitle={t('per_day')}
            variant="primary"
          />

          <TimeMetricCard
            icon={Users}
            title={t('with_patients')}
            value={hasRecord ? `${amount(settings.real_pct)}%` : NO_VALUE}
            subtitle={hasSchedule
              ? t('with_patients_hours', {
                  hours: number(settings.hours_per_day * settings.real_pct / 100, 1),
                  total: number(settings.hours_per_day),
                })
              : undefined}
            variant="success"
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">{t('your_hours')}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 grid-cols-2 lg:grid-cols-4">
              {hours.map(([label, value]) => (
                <div key={label} className="flex flex-col justify-between gap-1">
                  <dt className="text-xs sm:text-sm text-muted-foreground">{label}</dt>
                  <dd className="text-lg sm:text-xl lg:text-2xl font-bold tabular-nums">{amount(value)}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        {costsAvailable && totalFixedCosts > 0 && (
          <CostBreakdown
            costs={fixedCosts}
            depreciation={assetsDepreciation}
            total={totalFixedCosts}
            nameOf={nameOf}
          />
        )}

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
