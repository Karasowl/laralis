'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import { useApi } from '@/hooks/use-api'
import type { FixedCost } from '@/hooks/use-fixed-costs'
import type { WorkingDaysConfig } from '@/lib/calc/dates'
import {
  calculateEffectiveMinutesPerMonth,
  calculateFixedCostPerMinute,
  calculateTotalMinutesPerMonth,
} from '@/lib/calc/tiempo'

export interface TimeSettings {
  work_days: number
  hours_per_day: number
  real_pct: number
  monthly_goal_cents?: number | null
  working_days_config?: WorkingDaysConfig | null
  created_at?: string
  updated_at?: string
}

export interface TimeCalculations {
  hoursMonth: number
  hoursYear: number
  minutesMonth: number
  minutesYear: number
  realHoursMonth: number
  realHoursYear: number
  realMinutesMonth: number
  realMinutesYear: number
  fixedCostPerMinuteCents: number
  fixedCostPerHourCents: number
}

interface UseTimeSettingsOptions {
  clinicId?: string
  autoLoad?: boolean
}

/** What was read for one clinic. A null cost means that it could not be read. */
interface LoadedData {
  clinicId: string
  settingsRead: boolean
  settings: TimeSettings | null
  fixedCosts: FixedCost[] | null
  depreciationCents: number | null
}

const EMPTY_SETTINGS: TimeSettings = {
  work_days: 0,
  hours_per_day: 0,
  real_pct: 0,
  monthly_goal_cents: null,
  working_days_config: null,
}
const NO_COSTS: FixedCost[] = []
const SILENT = { updateState: false, showErrorToast: false }
// Answer of the API when the role cannot see the data. It is not a failure.
const FORBIDDEN = 'Forbidden'
// Texts of the browsers when a request does not reach the server
const NO_CONNECTION = /failed to fetch|load failed|networkerror/i

const toSettings = (row?: TimeSettings | null): TimeSettings | null =>
  row
    ? {
        work_days: row.work_days || 0,
        hours_per_day: row.hours_per_day || 0,
        real_pct: row.real_pct || 0,
        monthly_goal_cents: row.monthly_goal_cents ?? null,
        working_days_config: row.working_days_config ?? null,
      }
    : null

export function useTimeSettings(options: UseTimeSettingsOptions = {}) {
  const { clinicId, autoLoad = true } = options
  const t = useTranslations()

  // Resolve clinicId robustly: prop -> cookie -> localStorage
  const resolvedClinicId = useMemo(() => {
    if (clinicId) return clinicId
    try {
      if (typeof document !== 'undefined') {
        const m = document.cookie.match(/(?:^|; )clinicId=([^;]+)/)
        if (m) return decodeURIComponent(m[1])
      }
      if (typeof localStorage !== 'undefined') {
        const ls = localStorage.getItem('selectedClinicId')
        if (ls) return ls
      }
    } catch {}
    return undefined
  }, [clinicId])

  const query = resolvedClinicId ? `?clinicId=${resolvedClinicId}` : null
  const { execute: readSettings } = useApi<{ data: TimeSettings | null }>(query && `/api/settings/time${query}`)
  const { execute: readFixedCosts } = useApi<{ data: FixedCost[] }>(query && `/api/fixed-costs${query}`)
  const { execute: readAssets } = useApi<{ data: { monthly_depreciation_cents: number } }>(
    query && `/api/assets/summary${query}`
  )
  const { post: postSettings } = useApi<{ data?: TimeSettings }>('/api/settings/time')

  const [loaded, setLoaded] = useState<LoadedData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(0)
  const lastRead = useRef(0)

  // Never mix the figures of two clinics
  const data = loaded && loaded.clinicId === resolvedClinicId ? loaded : null

  /** Reads everything again. What fails keeps its last value. Returns false when something failed. */
  const refreshData = useCallback(async (): Promise<boolean> => {
    if (!resolvedClinicId) return false
    const read = ++lastRead.current
    setPending(count => count + 1)
    const [time, costs, assets] = await Promise.all([
      readSettings(SILENT),
      readFixedCosts(SILENT),
      readAssets(SILENT),
    ])
    setPending(count => count - 1)
    if (read !== lastRead.current) return true

    setLoaded(previous => {
      const last = previous?.clinicId === resolvedClinicId ? previous : null
      return {
        clinicId: resolvedClinicId,
        settingsRead: time.success || Boolean(last?.settingsRead),
        settings: time.success ? toSettings(time.data?.data) : last?.settings ?? null,
        fixedCosts: costs.success ? costs.data?.data ?? [] : last?.fixedCosts ?? null,
        depreciationCents: assets.success
          ? assets.data?.data?.monthly_depreciation_cents ?? 0
          : last?.depreciationCents ?? null,
      }
    })
    const failed = [time, costs, assets].find(result => !result.success && result.error !== FORBIDDEN)
    setError(failed?.error ?? null)
    return !failed
  }, [resolvedClinicId, readSettings, readFixedCosts, readAssets])

  // Only the clinic matters: useApi gives new functions whenever the texts change, and that would
  // read everything again
  useEffect(() => {
    if (autoLoad && resolvedClinicId) void refreshData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLoad, resolvedClinicId])

  const settings = data?.settings ?? EMPTY_SETTINGS
  const fixedCosts = data?.fixedCosts ?? NO_COSTS
  const assetsDepreciation = data?.depreciationCents ?? 0

  const totalFixedCosts = useMemo(
    () => fixedCosts.reduce((sum, cost) => sum + (cost.amount_cents || 0), 0) + assetsDepreciation,
    [fixedCosts, assetsDepreciation]
  )

  const calculations = useMemo((): TimeCalculations => {
    const minutesMonth = calculateTotalMinutesPerMonth(settings.work_days, settings.hours_per_day)
    const realPct = Math.max(0, Math.min(1, settings.real_pct / 100))
    const realMinutesMonth = calculateEffectiveMinutesPerMonth(minutesMonth, realPct)
    const fixedCostPerMinuteCents =
      realMinutesMonth > 0 ? calculateFixedCostPerMinute(totalFixedCosts, realMinutesMonth) : 0

    return {
      hoursMonth: minutesMonth / 60,
      hoursYear: (minutesMonth * 12) / 60,
      minutesMonth,
      minutesYear: minutesMonth * 12,
      realHoursMonth: realMinutesMonth / 60,
      realHoursYear: (realMinutesMonth * 12) / 60,
      realMinutesMonth,
      realMinutesYear: realMinutesMonth * 12,
      fixedCostPerMinuteCents,
      fixedCostPerHourCents: fixedCostPerMinuteCents * 60,
    }
  }, [settings, totalFixedCosts])

  /** Saves only the fields it receives. The API keeps the rest. */
  const saveSettings = useCallback(async (changes: Partial<TimeSettings>): Promise<boolean> => {
    if (!resolvedClinicId) {
      toast.error(t('time.messages.noClinic'))
      return false
    }

    setPending(count => count + 1)
    const result = await postSettings({ ...changes, clinic_id: resolvedClinicId }, SILENT)
    setPending(count => count - 1)

    if (!result.success) {
      const reason = result.error ?? ''
      toast.error(NO_CONNECTION.test(reason) ? t('time.messages.noConnection') : reason || t('time.messages.saveError'))
      return false
    }

    const saved = toSettings(result.data?.data)
    setLoaded(previous =>
      previous?.clinicId === resolvedClinicId && saved ? { ...previous, settings: saved, settingsRead: true } : previous
    )
    toast.success(t('time.messages.saved'))
    return true
  }, [resolvedClinicId, postSettings, t])

  return {
    // Data
    settings,
    calculations,
    fixedCosts,
    assetsDepreciation,
    totalFixedCosts,
    hasRecord: Boolean(data?.settings),
    /** False when the role cannot see the fixed costs or the assets, or when they could not be read */
    costsAvailable: Boolean(data?.fixedCosts && data.depreciationCents !== null),
    /** False when the saved settings could not be read, so nothing should be written over them */
    settingsRead: Boolean(data?.settingsRead),

    // State
    ready: Boolean(data),
    loading: pending > 0 || (autoLoad && Boolean(resolvedClinicId) && !data),
    error,

    // Operations
    saveSettings,
    refreshData,
  }
}
