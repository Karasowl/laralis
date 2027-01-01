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
  monthly_profit_goal_cents?: number | null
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
  /**
   * Reads again when the person comes back to the tab, with the figures on screen meanwhile. Only for a
   * screen whose open windows keep what is being typed when these figures change.
   */
  refreshOnReturn?: boolean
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
// The same pause as the other costs screens, which read with SWR
const RETURN_PAUSE_MS = 5000
// Texts of the browsers when a request does not reach the server
const NO_CONNECTION = /failed to fetch|load failed|networkerror/i

/** The role cannot see the data, which is not a failure. useApi gives the answer of the API, or its translation. */
const isForbidden = (error: string | undefined, t: ReturnType<typeof useTranslations>) =>
  error === 'Forbidden' || (t.has?.('connection.forbidden') && error === t('connection.forbidden'))

const toSettings = (row?: TimeSettings | null): TimeSettings | null =>
  row
    ? {
        work_days: row.work_days || 0,
        hours_per_day: row.hours_per_day || 0,
        real_pct: row.real_pct || 0,
        monthly_goal_cents: row.monthly_goal_cents ?? null,
        monthly_profit_goal_cents: row.monthly_profit_goal_cents ?? null,
        working_days_config: row.working_days_config ?? null,
      }
    : null

export function useTimeSettings(options: UseTimeSettingsOptions = {}) {
  const { clinicId, autoLoad = true, refreshOnReturn = false } = options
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
  const lastReadEnd = useRef(0)
  // Readings and saves without an answer yet
  const waiting = useRef(0)
  // Saves that ended well
  const saves = useRef(0)

  // Never mix the figures of two clinics
  const data = loaded && loaded.clinicId === resolvedClinicId ? loaded : null

  const readAll = useCallback(async (inSilence: boolean): Promise<boolean> => {
    if (!resolvedClinicId) return false
    const read = ++lastRead.current
    const savesBefore = saves.current
    waiting.current += 1
    if (!inSilence) setPending(count => count + 1)
    const [time, costs, assets] = await Promise.all([
      readSettings(SILENT),
      readFixedCosts(SILENT),
      readAssets(SILENT),
    ])
    waiting.current -= 1
    lastReadEnd.current = Date.now()
    if (!inSilence) setPending(count => count - 1)
    if (read !== lastRead.current) return true

    // When a save ended in the meantime, this reading may bring the settings from before it
    const savedMeanwhile = saves.current !== savesBefore
    setLoaded(previous => {
      const last = previous?.clinicId === resolvedClinicId ? previous : null
      const newSettings = time.success && !(savedMeanwhile && last)
      return {
        clinicId: resolvedClinicId,
        settingsRead: time.success || Boolean(last?.settingsRead),
        settings: newSettings ? toSettings(time.data?.data) : last?.settings ?? null,
        fixedCosts: costs.success ? costs.data?.data ?? [] : last?.fixedCosts ?? null,
        depreciationCents: assets.success
          ? assets.data?.data?.monthly_depreciation_cents ?? 0
          : last?.depreciationCents ?? null,
      }
    })
    const failed = [time, costs, assets].find(result => !result.success && !isForbidden(result.error, t))
    if (!failed || !inSilence) setError(failed?.error ?? null)
    return !failed
  }, [resolvedClinicId, readSettings, readFixedCosts, readAssets, t])

  /** Reads everything again. What fails keeps its last value. Returns false when something failed. */
  const refreshData = useCallback(() => readAll(false), [readAll])

  // Only the clinic matters: useApi gives new functions whenever the texts change, and that would
  // read everything again
  useEffect(() => {
    if (autoLoad && resolvedClinicId) void refreshData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLoad, resolvedClinicId])

  useEffect(() => {
    if (!refreshOnReturn) return
    const onReturn = () => {
      const rested = Date.now() - lastReadEnd.current >= RETURN_PAUSE_MS
      if (document.visibilityState !== 'hidden' && waiting.current === 0 && rested) void readAll(true)
    }
    window.addEventListener('focus', onReturn)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [refreshOnReturn, readAll])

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

    waiting.current += 1
    setPending(count => count + 1)
    const result = await postSettings({ ...changes, clinic_id: resolvedClinicId }, SILENT)
    waiting.current -= 1
    setPending(count => count - 1)

    if (!result.success) {
      const reason = result.error ?? ''
      toast.error(NO_CONNECTION.test(reason) ? t('time.messages.noConnection') : reason || t('time.messages.saveError'))
      return false
    }

    const saved = toSettings(result.data?.data)
    if (saved) saves.current += 1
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
