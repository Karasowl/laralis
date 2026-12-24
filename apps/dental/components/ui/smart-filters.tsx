'use client'

import * as React from 'react'
import { useTranslations } from 'next-intl'
import { Filter, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { Badge } from './badge'
import { FilterControl } from './filter-controls'
import { isFilterActive, type FilterConfig, type FilterValues } from './filter-data'

// Re-export for convenience
export type { DatePreset, DateRange } from './date-range'
export { detectPreset, getPresetRange } from './date-range'
export type { ComparisonPeriod, FilterConfig, FilterOption, FilterType, FilterValues, Granularity } from './filter-data'
export { useSmartFilter } from './filter-data'

interface SmartFiltersProps {
  filters: FilterConfig[]
  values: FilterValues
  onChange: (values: FilterValues) => void
  className?: string
}

export function SmartFilters({ filters, values, onChange, className }: SmartFiltersProps) {
  const tFilters = useTranslations('filters')
  const bar = React.useRef<HTMLDivElement>(null)

  const activeFiltersCount = React.useMemo(
    () => filters.filter((filter) => isFilterActive(filter, values[filter.key])).length,
    [values, filters]
  )

  // Reset all filters to their default values
  const clearAll = () => {
    const defaults: FilterValues = {}
    filters.forEach(f => {
      switch (f.type) {
        case 'date-range':
          // Signal reset to parent - empty range means "use default"
          defaults[f.key] = { from: '', to: '' }
          break
        case 'number-range':
          defaults[f.key] = { from: '', to: '' }
          break
        case 'multi-select':
          defaults[f.key] = []
          break
        case 'granularity':
          defaults[f.key] = 'day' // Default granularity
          break
        case 'comparison':
          defaults[f.key] = 'none' // Default comparison
          break
        case 'boolean':
          defaults[f.key] = false
          break
        case 'select':
        default:
          defaults[f.key] = ''
          break
      }
    })
    onChange(defaults)
    // This button goes away, and the keyboard would start again from the top of the page
    bar.current?.querySelector('button')?.focus()
  }

  const updateFilter = (key: string, value: any) => {
    onChange({ ...values, [key]: value })
  }

  return (
    <div ref={bar} className={cn('flex flex-wrap items-center gap-2', className)}>
      {/* Filter Icon with Count */}
      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Filter className="h-4 w-4" />
        <span>{tFilters('title')}</span>
        {activeFiltersCount > 0 && (
          <Badge variant="secondary" className="h-5 px-1.5 text-xs">
            {activeFiltersCount}
          </Badge>
        )}
      </div>

      {/* Individual Filters */}
      {filters.map((filter) => (
        <FilterControl
          key={filter.key}
          config={filter}
          value={values[filter.key]}
          onChange={(v) => updateFilter(filter.key, v)}
        />
      ))}

      {/* Clear All Button */}
      {activeFiltersCount > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={clearAll}
          className="h-8 px-2 text-muted-foreground hover:text-foreground"
        >
          <X className="h-3.5 w-3.5 mr-1" />
          {tFilters('clearAll')}
        </Button>
      )}
    </div>
  )
}
