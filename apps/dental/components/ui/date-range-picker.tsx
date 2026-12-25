'use client'

import * as React from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Calendar as CalendarIcon, ChevronDown, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { Calendar } from './calendar'
import { useMediaQuery } from '@/hooks/use-media-query'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from './drawer'
import { detectPreset, formatRange, fromISODate, getPresetRange, toISODate, type DatePreset, type DateRange } from './date-range'

const PRESETS = [
  'today', 'yesterday', 'last7days', 'last30days', 'last90days', 'thisWeek',
  'lastWeek', 'thisMonth', 'lastMonth', 'thisYear', 'allTime',
] as const satisfies readonly DatePreset[]

const EMPTY: DateRange = { from: '', to: '' }

export interface DateRangePickerProps {
  /** Which date it is, like the first visit. The button shows it while no period is chosen */
  name?: string
  value?: DateRange
  onChange: (value: DateRange, preset?: DatePreset) => void
  /** What the X and "Clear" go back to. By default, every date. */
  clearsTo?: DatePreset
  /** By default, the language of the app. */
  locale?: 'es' | 'en'
  className?: string
  align?: 'start' | 'center' | 'end'
  showPresetLabel?: boolean
  /** Active preset for display purposes */
  activePreset?: DatePreset
  /** Callback when preset changes */
  onPresetChange?: (preset: DatePreset) => void
}

export function DateRangePicker({
  name,
  value = EMPTY,
  onChange,
  clearsTo = 'allTime',
  locale: givenLocale,
  className,
  align = 'start',
  showPresetLabel = true,
  activePreset,
  onPresetChange,
}: DateRangePickerProps) {
  const t = useTranslations('filters.datePresets')
  const tFilters = useTranslations('filters')
  const appLocale = useLocale()
  const locale = givenLocale ?? (appLocale === 'en' ? 'en' : 'es')
  // Also a phone held sideways: next to the list, the calendar had no room for the days
  const isMobile = useMediaQuery('(max-width: 768px), (max-height: 480px)')
  const [open, setOpen] = React.useState(false)
  // What is being chosen in the calendar. The list only changes with "Apply", and closing without it changes nothing.
  const [draft, setDraft] = React.useState<DateRange>(value)

  const preset = activePreset ?? detectPreset(value)
  const hasValue = preset !== 'allTime'

  const changeOpen = (next: boolean) => {
    if (next) setDraft(value)
    setOpen(next)
  }

  const choose = (range: DateRange, chosen: DatePreset) => {
    onPresetChange?.(chosen)
    onChange(range, chosen)
    setOpen(false)
  }

  const clear = () => choose(getPresetRange(clearsTo), clearsTo)

  // A single day is a range of one day
  const apply = () => choose({ from: draft.from, to: draft.to || draft.from }, 'custom')

  const windowTitle = name ?? tFilters('dateRange')
  const period = !hasValue
    ? (showPresetLabel ? t('allTime') : tFilters('dateRange'))
    : (preset !== 'custom' && showPresetLabel ? t(preset) : formatRange(value, locale)) || tFilters('dateRange')

  const isEmpty = !value.from && !value.to

  const selected = React.useMemo(() => {
    const from = fromISODate(draft.from)
    return from ? { from, to: fromISODate(draft.to) ?? undefined } : undefined
  }, [draft])

  const trigger = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-label={name && `${name}: ${period}`}
      className={cn(
        'h-8 justify-start border-dashed text-left font-normal',
        isMobile && 'h-9',
        hasValue && 'border-primary bg-primary/5',
        className
      )}
    >
      <CalendarIcon className="mr-1.5 h-3.5 w-3.5 shrink-0" />
      <span className="max-w-[180px] truncate">{(isEmpty && name) || period}</span>
      {isMobile && preset !== clearsTo ? (
        // A shortcut for the finger. With a keyboard or a screen reader, "Clear" is inside
        <span
          aria-hidden="true"
          className="-my-4 -mr-4 ml-auto p-4"
          onClick={(event) => {
            event.stopPropagation()
            clear()
          }}
        >
          <X className="h-3.5 w-3.5 opacity-50" />
        </span>
      ) : (
        <ChevronDown className="ml-1 h-3.5 w-3.5 shrink-0 opacity-50" />
      )}
    </Button>
  )

  const draftPreset = detectPreset(draft)
  const content = (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain md:flex-row">
      <div className="flex flex-wrap gap-1.5 border-b p-3 md:w-40 md:flex-shrink-0 md:flex-col md:flex-nowrap md:self-start md:border-b-0">
        {PRESETS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={draftPreset === option}
            onClick={() => choose(getPresetRange(option), option)}
            className={cn(
              'whitespace-nowrap rounded-md px-3 py-1.5 text-left text-sm transition-colors touch:min-h-11',
              'hover:bg-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              draftPreset === option && 'bg-primary text-primary-foreground hover:bg-primary/90'
            )}
          >
            {t(option)}
          </button>
        ))}
      </div>

      <div className="p-2 md:border-l">
        <div className="mb-2 px-1 text-xs font-medium text-muted-foreground">
          {t('customRange')}
        </div>
        <Calendar
          mode="range"
          selected={selected}
          onSelect={(range) => {
            if (!range || range instanceof Date) return
            setDraft({ from: range.from ? toISODate(range.from) : '', to: range.to ? toISODate(range.to) : '' })
          }}
          locale={locale}
          numberOfMonths={isMobile ? 1 : 2}
        />
      </div>
    </div>
  )

  const footer = (
    <div className="flex flex-shrink-0 items-center justify-between gap-2 border-t bg-muted/30 p-3">
      <Button type="button" variant="ghost" size="sm" onClick={clear} className="text-muted-foreground">
        {tFilters('clear')}
      </Button>
      <Button type="button" size="sm" onClick={apply} disabled={!draft.from}>
        {t('apply')}
      </Button>
    </div>
  )

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={changeOpen}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent className="max-h-[92dvh]" aria-describedby={undefined}>
          <DrawerHeader>
            <DrawerTitle>{windowTitle}</DrawerTitle>
          </DrawerHeader>
          {content}
          {footer}
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        aria-label={windowTitle}
        className="flex w-auto max-w-[calc(100vw-2rem)] flex-col overflow-hidden p-0"
        align={align}
        side="bottom"
        sideOffset={8}
        collisionPadding={16}
      >
        {content}
        {footer}
      </PopoverContent>
    </Popover>
  )
}
