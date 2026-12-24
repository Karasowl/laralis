'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useBackgroundRefresh } from '@/hooks/use-analytics-query'
import { useParallelApi } from '@/hooks/use-api'
import { EquilibriumCalculator } from '@/lib/calc/equilibrium'
import {
  calculateWorkingDaysInRange,
  estimateConfiguredWorkingDaysInRange,
  getEffectivePattern,
  type WorkingDaysConfig
} from '@/lib/calc/dates'
import { clinicToday, parseLocalDate } from '@/lib/date-utils'
import { prorateMonthlyAmountForRange } from '@/lib/calc/metrics'

export { EquilibriumCalculator }

export interface EquilibriumData {
  fixedCostsCents: number
  variableCostPercentage: number
  autoVariableCostPercentage: number
  autoVariableCostSampleSize: number
  autoVariableCostPeriod?: { from: string; to: string; days: number }
  variableCostSource: 'calculated' | 'fallback'
  contributionMargin: number
  breakEvenRevenueCents: number
  dailyTargetCents: number
  safetyMarginCents: number
  safetyMarginPercentage: number
  customSafetyMarginPercentage: number
  workDays: number
  baseWorkDays: number
  baseSafetyMarginPercentage: number
  monthlyTargetCents: number
  manualMonthlyTargetCents: number
  /** Goal saved in the settings, to return to it after a simulation. */
  baseManualTargetCents: number
  baseMonthlyTargetCents: number
  currentRevenueCents: number
  revenueGapCents: number
  daysToBreakEven: number
  progressPercentage: number
  // New fields for smart working days
  actualDaysWorked: number
  totalWorkDaysInPeriod: number
  elapsedDays: number
  remainingWorkingDays: number
}

interface UseEquilibriumOptions {
  clinicId?: string
  defaultWorkDays?: number
  defaultVariableCostPercentage?: number
  safetyMarginPercentage?: number
  /** Start date for the period filter (YYYY-MM-DD) */
  startDate?: string
  /** End date for the period filter (YYYY-MM-DD) */
  endDate?: string
}

interface SimulationSettings {
  workDays?: number
  variableCostPercentage?: number
  safetyMarginPercentage?: number
  manualMonthlyTargetPesos?: number | null
}

/** Goal and progress after changing one of the assumptions. */
function recalculate(
  prev: EquilibriumData,
  changes: Pick<
    EquilibriumData,
    'workDays' | 'variableCostPercentage' | 'customSafetyMarginPercentage' | 'manualMonthlyTargetCents'
  >
): EquilibriumData {
  const targets = EquilibriumCalculator.calculate(
    prev.fixedCostsCents,
    changes.variableCostPercentage,
    changes.workDays,
    changes.customSafetyMarginPercentage,
    changes.manualMonthlyTargetCents
  )
  const progress = EquilibriumCalculator.calculateProgress(
    prev.currentRevenueCents,
    targets.monthlyTargetCents,
    targets.dailyTargetCents,
    prev.actualDaysWorked
  )
  return { ...prev, ...changes, ...targets, ...progress }
}

/** Before the first answer, and when the numbers of the clinic could not be loaded. */
function emptyEquilibrium(
  workDays: number,
  variableCostPercentage: number,
  safetyMarginPercentage: number
): EquilibriumData {
  return {
    fixedCostsCents: 0,
    variableCostPercentage,
    autoVariableCostPercentage: variableCostPercentage,
    autoVariableCostSampleSize: 0,
    variableCostSource: 'fallback',
    contributionMargin: 65,
    breakEvenRevenueCents: 0,
    dailyTargetCents: 0,
    safetyMarginCents: 0,
    safetyMarginPercentage,
    customSafetyMarginPercentage: safetyMarginPercentage,
    workDays,
    baseWorkDays: workDays,
    baseSafetyMarginPercentage: safetyMarginPercentage,
    monthlyTargetCents: 0,
    manualMonthlyTargetCents: 0,
    baseManualTargetCents: 0,
    baseMonthlyTargetCents: 0,
    currentRevenueCents: 0,
    revenueGapCents: 0,
    daysToBreakEven: 0,
    progressPercentage: 0,
    actualDaysWorked: 0,
    totalWorkDaysInPeriod: workDays,
    elapsedDays: 0,
    remainingWorkingDays: workDays
  }
}

interface IEquilibriumOperations<Data = EquilibriumData> {
  data: Data
  loading: boolean
  error: string | null
  simulate: (settings: Partial<SimulationSettings>) => void
  resetSimulation: () => void
  refreshData: () => Promise<void>
}

/** With dates (the dashboard) there is no data when they could not be loaded. */
export function useEquilibrium(
  options: UseEquilibriumOptions & { startDate: string }
): IEquilibriumOperations<EquilibriumData | null>
export function useEquilibrium(options?: UseEquilibriumOptions): IEquilibriumOperations
export function useEquilibrium(
  options: UseEquilibriumOptions = {}
): IEquilibriumOperations<EquilibriumData | null> {
  const {
    clinicId,
    defaultWorkDays = 20,
    defaultVariableCostPercentage = 35,
    safetyMarginPercentage = 20,
    startDate,
    endDate
  } = options

  const [data, setData] = useState(() =>
    emptyEquilibrium(defaultWorkDays, defaultVariableCostPercentage, safetyMarginPercentage))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const { fetchAll } = useParallelApi()
  // A slow answer of the previous period must not replace the selected one
  const lastRequest = useRef(0)
  // A refresh must not replace the answer that the person is waiting for
  const waiting = useRef(false)

  const loadData = useCallback(async ({ background = false } = {}) => {
    if (background && waiting.current) return
    const request = ++lastRequest.current
    waiting.current = !background && Boolean(clinicId)
    if (!clinicId) {
      setError('common.noClinicContext')
      setLoading(false)
      return
    }

    try {
      if (!background) {
        setLoading(true)
        setError(null)
      }

      // Build date params for APIs that support them
      const dateParams = startDate && endDate
        ? `&from=${startDate}&to=${endDate}`
        : '&period=month'

      const loadParts = () => fetchAll<unknown[]>([
        // Without a limit the route answers only the 50 newest, and the rent is the oldest
        { endpoint: `/api/fixed-costs?clinicId=${clinicId}&limit=1000` },
        { endpoint: `/api/assets/summary?clinicId=${clinicId}` },
        { endpoint: `/api/settings/time?clinicId=${clinicId}` },
        { endpoint: `/api/reports/revenue?clinicId=${clinicId}${dateParams}` },
        { endpoint: `/api/equilibrium/variable-cost?clinicId=${clinicId}${startDate && endDate ? dateParams : ''}` }
      ])
      // A request that failed comes back as {}. Taken as a zero, it would show a
      // break-even point without the rent or a goal that nobody reached.
      const isComplete = (parts: unknown[]) =>
        parts.every(part => typeof part === 'object' && part !== null && 'data' in part)

      let responses = await loadParts()
      if (request !== lastRequest.current) return
      if (!isComplete(responses)) {
        responses = await loadParts()
        if (request !== lastRequest.current) return
        if (!isComplete(responses)) throw new Error('Some break-even data could not be loaded')
      }
      const [fixedCostsRes, assetsRes, timeRes, revenueRes, variableCostRes] = responses

      const toArray = (input: any): any[] => {
        if (Array.isArray(input)) return input
        if (Array.isArray(input?.data)) return input.data
        if (Array.isArray(input?.data?.data)) return input.data.data
        return []
      }

      const toObject = (input: any): Record<string, any> => {
        if (!input || Array.isArray(input)) return {}
        if (input.data && !Array.isArray(input.data)) return input.data
        return input
      }

      const fixedCosts = toArray(fixedCostsRes).map((cost: any) => ({
        amount_cents: Number(cost?.amount_cents || cost?.amount || 0)
      }))

      const assetsSummary = toObject(assetsRes)

      const manualFixedCents = fixedCosts.reduce(
        (sum, cost) => sum + Number(cost.amount_cents || 0),
        0
      )

      const assetsDepreciation = Number(
        assetsSummary?.monthly_depreciation_cents ??
          assetsSummary?.data?.monthly_depreciation_cents ??
          0
      )

      const monthlyFixedCents = manualFixedCents + assetsDepreciation
      const revenuePayload = toObject(revenueRes)
      // "All time" does not pay the rent of the years before the clinic had records
      const activeFrom: string | undefined = startDate && (revenuePayload?.active_from || startDate)
      const totalFixedCents = activeFrom && endDate
        ? prorateMonthlyAmountForRange(monthlyFixedCents, activeFrom, endDate)
        : monthlyFixedCents
      const timeSettings = toObject(timeRes)
      const workDays =
        Number(timeSettings?.work_days ?? defaultWorkDays) || defaultWorkDays

      // Calculate real working days based on config
      // IMPORTANT: If working_days_config is not set, use the user's work_days setting
      // instead of a default pattern, to respect their configured value
      const workingDaysConfig: WorkingDaysConfig | null =
        timeSettings?.working_days_config || null

      // The month of the clinic: a device in another time zone can be in the one before
      const now = clinicToday()
      const rangeStart = activeFrom ? parseLocalDate(activeFrom) : new Date(now.getFullYear(), now.getMonth(), 1)
      const rangeEnd = endDate ? parseLocalDate(endDate) : new Date(now.getFullYear(), now.getMonth() + 1, 0)
      const countWorkingDays = (from: Date, to: Date) => workingDaysConfig
        ? calculateWorkingDaysInRange(from, to, getEffectivePattern(workingDaysConfig))
        : estimateConfiguredWorkingDaysInRange(from, to, workDays)

      const { workingDays } = countWorkingDays(rangeStart, rangeEnd)
      // A clinic that opened on the 17th did not work the days before, and today still
      // is a day to work until the first treatment is done
      const elapsedFrom = revenuePayload?.elapsed_from ? parseLocalDate(revenuePayload.elapsed_from) : rangeStart
      const elapsedTo = revenuePayload?.elapsed_to ? parseLocalDate(revenuePayload.elapsed_to) : now
      const elapsed = countWorkingDays(elapsedFrom, elapsedTo)
      // A clinic can open more days than its settings say, and they were days of work
      const elapsedWorkingDays = Math.max(elapsed.workingDays, Number(revenuePayload?.worked_days) || 0)
      const remainingWorkingDays = workingDays - countWorkingDays(rangeStart, elapsedTo).workingDays

      // API returns { data: { total_cents: ... } } - extract the correct field
      const currentRevenueCents = Number(revenuePayload?.total_cents ?? 0)

      const variableCostData = toObject(variableCostRes)
      const calculatedVariableCostPercentage = Number(variableCostData?.variableCostPercentage ?? 0)
      const sampleSize = Number(variableCostData?.sampleSize ?? 0)
      const autoVariableCostPercentage =
        sampleSize > 0
          ? calculatedVariableCostPercentage
          : defaultVariableCostPercentage

      // The goal that the person saved. The dashboard, which asks with dates, adds it
      // in its own card.
      const configuredGoalCents = startDate ? 0 : Math.max(0, Number(timeSettings?.monthly_goal_cents) || 0)

      const calculations = EquilibriumCalculator.calculate(
        totalFixedCents,
        autoVariableCostPercentage,
        workingDays,
        safetyMarginPercentage,
        configuredGoalCents
      )

      const progress = EquilibriumCalculator.calculateProgress(
        currentRevenueCents,
        calculations.monthlyTargetCents ?? 0,
        calculations.dailyTargetCents ?? 0,
        elapsedWorkingDays
      )

      setError(null)
      setData({
        fixedCostsCents: totalFixedCents,
        variableCostPercentage: autoVariableCostPercentage,
        autoVariableCostPercentage,
        autoVariableCostSampleSize: sampleSize,
        autoVariableCostPeriod: variableCostData?.period,
        variableCostSource: sampleSize > 0 ? 'calculated' : 'fallback',
        contributionMargin: calculations.contributionMargin ?? 0,
        breakEvenRevenueCents: calculations.breakEvenRevenueCents ?? 0,
        dailyTargetCents: calculations.dailyTargetCents ?? 0,
        safetyMarginCents: calculations.safetyMarginCents ?? 0,
        safetyMarginPercentage: calculations.safetyMarginPercentage ?? 0,
        customSafetyMarginPercentage: safetyMarginPercentage,
        workDays: workingDays,
        baseWorkDays: workingDays,
        baseSafetyMarginPercentage: safetyMarginPercentage,
        monthlyTargetCents: calculations.monthlyTargetCents ?? 0,
        manualMonthlyTargetCents: configuredGoalCents,
        baseManualTargetCents: configuredGoalCents,
        baseMonthlyTargetCents: calculations.monthlyTargetCents ?? 0,
        currentRevenueCents,
        revenueGapCents: progress.revenueGapCents,
        daysToBreakEven: progress.daysToBreakEven,
        progressPercentage: progress.progressPercentage,
        actualDaysWorked: elapsedWorkingDays,
        totalWorkDaysInPeriod: elapsedWorkingDays + remainingWorkingDays,
        elapsedDays: elapsed.totalDays,
        remainingWorkingDays
      })
    } catch (err) {
      // When a refresh fails, what is on screen is still true
      if (request !== lastRequest.current || background) return
      const errorMsg =
        err instanceof Error ? err.message : 'Error loading equilibrium data'
      setError(errorMsg)
      // What was loaded belongs to other dates, or to another clinic
      setData(emptyEquilibrium(defaultWorkDays, defaultVariableCostPercentage, safetyMarginPercentage))
      console.error('Error loading equilibrium:', err)
    } finally {
      if (request === lastRequest.current) {
        waiting.current = false
        setLoading(false)
      }
    }
  }, [
    clinicId,
    defaultVariableCostPercentage,
    defaultWorkDays,
    safetyMarginPercentage,
    startDate,
    endDate,
    fetchAll
  ])

  const simulate = useCallback((settings: Partial<SimulationSettings>) => {
    setData(prev => recalculate(prev, {
      workDays: settings.workDays ?? prev.workDays,
      // The form shows one decimal: the same number coming back rounded is not a change
      variableCostPercentage: Math.abs((settings.variableCostPercentage ?? Infinity) - prev.variableCostPercentage) > 0.05
        ? settings.variableCostPercentage ?? prev.variableCostPercentage
        : prev.variableCostPercentage,
      customSafetyMarginPercentage: settings.safetyMarginPercentage ?? prev.customSafetyMarginPercentage,
      manualMonthlyTargetCents: settings.manualMonthlyTargetPesos !== undefined
        ? Math.max(0, Math.round((settings.manualMonthlyTargetPesos || 0) * 100))
        : prev.manualMonthlyTargetCents,
    }))
  }, [])

  const resetSimulation = useCallback(() => {
    setData(prev => recalculate(prev, {
      workDays: prev.baseWorkDays,
      variableCostPercentage: prev.autoVariableCostPercentage,
      customSafetyMarginPercentage: prev.baseSafetyMarginPercentage,
      manualMonthlyTargetCents: prev.baseManualTargetCents,
    }))
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Only on the dashboard. In its own page it would undo the simulation.
  useBackgroundRefresh(() => loadData({ background: true }), Boolean(clinicId && startDate))

  return {
    // A zero would say that the goal was reached, so the dashboard hides its cards
    data: error && startDate ? null : data,
    loading,
    error,
    simulate,
    resetSimulation,
    refreshData: () => loadData()
  }
}
