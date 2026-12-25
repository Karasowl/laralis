'use client'

import * as React from 'react'
import { getLocalDateISO } from '@/lib/utils'
import type { DatePreset, DateRange } from './date-range'

// Filter types
export type FilterType = 'date-range' | 'select' | 'multi-select' | 'number-range' | 'granularity' | 'comparison' | 'boolean'

// Granularity and Comparison types
export type Granularity = 'day' | 'week' | 'biweek' | 'month'
export type ComparisonPeriod = 'none' | 'previous' | 'lastYear'

export interface FilterOption {
  value: string
  label: string
}

export interface FilterConfig {
  key: string
  label: string
  type: FilterType
  options?: FilterOption[] // For select/multi-select
  placeholder?: string
  multiplier?: number // For number-range: multiply user input by this value (e.g., 100 for cents)
  clearsTo?: DatePreset // For date-range: where clearing it goes back to. Without it, every date
}

export interface FilterValues {
  [key: string]: any
}

export interface NumberRange {
  from: string
  to: string
}

export const isBlank = (value: unknown) => value === null || value === undefined || value === ''

/** True when the filter leaves something out. The period is not counted: it always has one, and its own way to clear it. */
export function isFilterActive(filter: FilterConfig, value: any): boolean {
  switch (filter.type) {
    case 'date-range':
      return false
    case 'granularity':
      return !isBlank(value) && value !== 'day'
    case 'comparison':
      return !isBlank(value) && value !== 'none'
    case 'boolean':
      return Boolean(value)
    case 'multi-select':
      return Array.isArray(value) && value.length > 0
    case 'number-range':
      return !isBlank(value?.from) || !isBlank(value?.to)
    default:
      return !isBlank(value)
  }
}

/** Day of a stored date, as the person sees it. Some records have only the day and others the exact moment. */
function dayOf(value: unknown): string {
  const text = String(value)
  if (/^\d{4}-\d{2}-\d{2}($|T00:00:00(\.0+)?(Z|\+00:00)?$)/.test(text)) return text.slice(0, 10)
  const date = new Date(text)
  return Number.isNaN(date.getTime()) ? '' : getLocalDateISO(date)
}

export function isInDateRange(value: unknown, range: Partial<DateRange>): boolean {
  const day = isBlank(value) ? '' : dayOf(value)
  if (!day) return false
  return (!range.from || day >= range.from) && (!range.to || day <= range.to)
}

export function isInNumberRange(value: unknown, range: Partial<NumberRange>, multiplier = 1): boolean {
  const number = Number(value)
  if (Number.isNaN(number)) return false
  // 19.99 pesos are 1999 cents, not 1998.9999999999998
  const limit = (typed: string) => (multiplier === 1 ? Number(typed) : Math.round(Number(typed) * multiplier))
  return (isBlank(range.from) || number >= limit(range.from!)) && (isBlank(range.to) || number <= limit(range.to!))
}

// Hook to filter data based on filter values
export function useSmartFilter<T>(
  data: T[],
  filterValues: FilterValues,
  filterConfigs: FilterConfig[]
): T[] {
  return React.useMemo(() => {
    if (!data || !Array.isArray(data)) return []

    return data.filter(item => {
      return filterConfigs.every(config => {
        const filterValue = filterValues[config.key]

        // Skip if no filter value
        if (filterValue === null || filterValue === undefined || filterValue === '') return true
        if (Array.isArray(filterValue) && filterValue.length === 0) return true
        if (typeof filterValue === 'object' && !Array.isArray(filterValue)) {
          const hasValue = Object.values(filterValue).some(v => v !== null && v !== undefined && v !== '')
          if (!hasValue) return true
        }

        // Get item value (support dot notation)
        const itemValue = config.key.includes('.')
          ? config.key.split('.').reduce((obj: any, k) => obj?.[k], item)
          : (item as any)[config.key]

        switch (config.type) {
          case 'date-range':
            return isInDateRange(itemValue, filterValue)
          case 'number-range':
            return isInNumberRange(itemValue, filterValue, config.multiplier)
          case 'select': {
            return String(itemValue) === String(filterValue)
          }
          case 'multi-select': {
            return filterValue.includes(String(itemValue))
          }
          default:
            return true
        }
      })
    })
  }, [data, filterValues, filterConfigs])
}
