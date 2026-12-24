'use client'

import * as React from 'react'
import { useTranslations } from 'next-intl'
import { ChevronDown, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { DateRangePicker } from './date-range-picker'
import { Input } from './input'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { isBlank, isFilterActive, type ComparisonPeriod, type FilterConfig, type Granularity, type NumberRange } from './filter-data'

// Individual Filter Control
interface FilterControlProps {
  config: FilterConfig
  value: any
  onChange: (value: any) => void
}

export function FilterControl({ config, value, onChange }: FilterControlProps) {
  switch (config.type) {
    case 'date-range':
      return <DateRangeFilter config={config} value={value} onChange={onChange} />
    case 'select':
      return <SelectFilter config={config} value={value} onChange={onChange} />
    case 'multi-select':
      return <MultiSelectFilter config={config} value={value} onChange={onChange} />
    case 'number-range':
      return <NumberRangeFilter config={config} value={value} onChange={onChange} />
    case 'granularity':
      return <GranularityFilter config={config} value={value} onChange={onChange} />
    case 'comparison':
      return <ComparisonFilter config={config} value={value} onChange={onChange} />
    case 'boolean':
      return <BooleanFilter config={config} value={value} onChange={onChange} />
    default:
      return null
  }
}

// Date Range Filter - Using new DateRangePicker with presets
function DateRangeFilter({ config, value, onChange }: FilterControlProps) {
  const handleChange = (range: { from: string; to: string }) => {
    onChange(range)
  }

  return (
    <DateRangePicker
      name={config.label}
      value={value || { from: '', to: '' }}
      onChange={handleChange}
      clearsTo={config.clearsTo}
      showPresetLabel={true}
    />
  )
}

interface FilterPopoverProps {
  label: string
  /** What is chosen, next to the name of the filter: "No" alone does not say of what. */
  chosen?: string
  /** The button shows only what is chosen. A screen reader still hears of what. */
  showsOnlyChosen?: boolean
  active: boolean
  className?: string
  children: (close: () => void) => React.ReactNode
}

// The button of a filter and the window with its options
function FilterPopover({ label, chosen, showsOnlyChosen = false, active, className, children }: FilterPopoverProps) {
  const [open, setOpen] = React.useState(false)
  const fullLabel = chosen ? `${label}: ${chosen}` : label

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={showsOnlyChosen ? fullLabel : undefined}
          className={cn('h-8 border-dashed', active && 'border-primary bg-primary/5')}
        >
          <span className="max-w-[200px] truncate">{showsOnlyChosen && chosen ? chosen : fullLabel}</span>
          <ChevronDown className="h-3.5 w-3.5 ml-1 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={label}
        className={cn('w-[280px] p-1 sm:w-48', className)}
        align="start"
        side="bottom"
        collisionPadding={16}
      >
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  )
}

function OptionButton({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors touch:min-h-11',
        selected ? 'bg-primary/10 text-primary' : 'hover:bg-muted'
      )}
    >
      {children}
      {selected && <Check className="h-4 w-4 flex-shrink-0" />}
    </button>
  )
}

function ClearOption({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <div className="mt-1 border-t pt-1">
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted touch:min-h-11"
      >
        {children}
      </button>
    </div>
  )
}

// Select Filter (single)
function SelectFilter({ config, value, onChange }: FilterControlProps) {
  const tFilters = useTranslations('filters')
  const chosen = config.options?.find((option) => option.value === value)?.label

  return (
    <FilterPopover label={config.label} chosen={chosen} active={Boolean(value)}>
      {(close) => {
        const choose = (next: string) => {
          onChange(next)
          close()
        }
        return (
          <>
            {config.options?.map((option) => (
              <OptionButton
                key={option.value}
                selected={option.value === value}
                onClick={() => choose(option.value === value ? '' : option.value)}
              >
                {option.label}
              </OptionButton>
            ))}
            {value && <ClearOption onClick={() => choose('')}>{tFilters('clear')}</ClearOption>}
          </>
        )
      }}
    </FilterPopover>
  )
}

// Multi-Select Filter
function MultiSelectFilter({ config, value, onChange }: FilterControlProps) {
  const tFilters = useTranslations('filters')
  const chosen: string[] = Array.isArray(value) ? value : []

  const toggleOption = (option: string) =>
    onChange(chosen.includes(option) ? chosen.filter((other) => other !== option) : [...chosen, option])

  return (
    <FilterPopover
      label={chosen.length > 0 ? `${config.label} (${chosen.length})` : config.label}
      active={chosen.length > 0}
    >
      {() => (
        <>
          <div className="max-h-[260px] overflow-y-auto overscroll-contain">
            {config.options?.map((option) => (
              <OptionButton
                key={option.value}
                selected={chosen.includes(option.value)}
                onClick={() => toggleOption(option.value)}
              >
                {option.label}
              </OptionButton>
            ))}
          </div>
          {chosen.length > 0 && <ClearOption onClick={() => onChange([])}>{tFilters('clearAll')}</ClearOption>}
        </>
      )}
    </FilterPopover>
  )
}

const WAIT_WHILE_TYPING_MS = 400

// The list follows what is typed after a short pause: some lists ask the server for every change
function NumberRangeFields({ value, onChange }: { value?: Partial<NumberRange>; onChange: (value: NumberRange) => void }) {
  const tFilters = useTranslations('filters')
  const id = React.useId()
  const [draft, setDraft] = React.useState<NumberRange>({ from: String(value?.from ?? ''), to: String(value?.to ?? '') })
  const pending = React.useRef<NumberRange | null>(null)
  const send = React.useRef(onChange)
  send.current = onChange

  const flush = React.useCallback(() => {
    if (pending.current) send.current(pending.current)
    pending.current = null
  }, [])

  React.useEffect(() => {
    const timer = setTimeout(flush, WAIT_WHILE_TYPING_MS)
    return () => clearTimeout(timer)
  }, [draft, flush])

  // Closing the window right after typing does not lose the last number
  React.useEffect(() => flush, [flush])

  const change = (next: NumberRange) => {
    pending.current = next
    setDraft(next)
  }
  const upsideDown = draft.from !== '' && draft.to !== '' && Number(draft.from) > Number(draft.to)

  return (
    <div className="space-y-3 p-2">
      {(['from', 'to'] as const).map((side) => (
        <div key={side} className="space-y-1">
          <label htmlFor={`${id}-${side}`} className="text-xs font-medium text-muted-foreground">
            {tFilters(side === 'from' ? 'min' : 'max')}
          </label>
          <Input
            id={`${id}-${side}`}
            type="number"
            min={0}
            value={draft[side]}
            onChange={(event) => change({ ...draft, [side]: event.target.value })}
            placeholder={side === 'from' ? '0' : '∞'}
            aria-describedby={upsideDown ? `${id}-error` : undefined}
            className="h-9 touch:h-11"
          />
        </div>
      ))}
      {upsideDown && (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{tFilters('minOverMax')}</p>
      )}
      {(draft.from !== '' || draft.to !== '') && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-full"
          onClick={() => change({ from: '', to: '' })}
        >
          {tFilters('clear')}
        </Button>
      )}
    </div>
  )
}

// Number Range Filter
function NumberRangeFilter({ config, value, onChange }: FilterControlProps) {
  const active = isFilterActive(config, value)
  // Only the filters of money convert to cents. The rest are minutes, patients, pieces
  const unit = config.multiplier ? '$' : ''
  const chosen = active ? `${unit}${value?.from || '0'} - ${isBlank(value?.to) ? '∞' : `${unit}${value.to}`}` : undefined

  return (
    <FilterPopover label={config.label} chosen={chosen} active={active}>
      {() => <NumberRangeFields value={value} onChange={onChange} />}
    </FilterPopover>
  )
}

// One choice that always has a value: how to group the chart, what to compare with
function ChoiceFilter({ label, options, value, onChange }: {
  label: string
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
}) {
  const current = options.find((option) => option.value === value)

  return (
    <FilterPopover label={label} chosen={current?.label} showsOnlyChosen active={value !== options[0].value}>
      {(close) => options.map((option) => (
        <OptionButton
          key={option.value}
          selected={option.value === value}
          onClick={() => {
            onChange(option.value)
            close()
          }}
        >
          {option.label}
        </OptionButton>
      ))}
    </FilterPopover>
  )
}

// Granularity Filter
function GranularityFilter({ config, value, onChange }: FilterControlProps) {
  // The same names as the buttons of the chart, which choose the same thing
  const t = useTranslations('dashboard')
  const options = (['day', 'week', 'biweek', 'month'] as const satisfies readonly Granularity[]).map((option) => ({ value: option, label: t(option) }))
  return <ChoiceFilter label={config.label} options={options} value={value || 'day'} onChange={onChange} />
}

// Comparison Filter
function ComparisonFilter({ config, value, onChange }: FilterControlProps) {
  const t = useTranslations('dashboardComponents.dateFilter')
  const options = (['none', 'previous', 'lastYear'] as ComparisonPeriod[]).map((option) => ({ value: option, label: t(`comparison.${option}`) }))
  return <ChoiceFilter label={config.label} options={options} value={value || 'none'} onChange={onChange} />
}

// Boolean Filter (toggle)
function BooleanFilter({ config, value, onChange }: FilterControlProps) {
  const isActive = Boolean(value)

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={isActive}
      onClick={() => onChange(!isActive)}
      className={cn(
        'h-8 border-dashed',
        isActive && 'border-primary bg-primary/5 text-primary'
      )}
    >
      {isActive && <Check className="h-3.5 w-3.5 mr-1.5" />}
      <span className="max-w-[150px] truncate">{config.label}</span>
    </Button>
  )
}

