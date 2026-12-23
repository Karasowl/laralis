'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Activity, Calendar, Clock, List } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SearchInput } from '@/components/ui/search-input'
import type { Patient } from '@/hooks/use-treatments'
import { cn } from '@/lib/utils'
import type { TreatmentTypeFilter } from '../list-query'

const TAB = 'flex min-h-[44px] items-center gap-1.5 rounded-md px-3 text-sm transition-colors sm:min-h-[36px]'
const TAB_ON = 'bg-background font-medium text-foreground shadow-sm'
const TAB_OFF = 'text-muted-foreground hover:bg-background/50 hover:text-foreground'

const TYPE_TABS = [
  { type: 'all', label: 'settings.calendar.filterAll', icon: null },
  { type: 'appointments', label: 'settings.calendar.filterAppointments', icon: Clock },
  { type: 'treatments', label: 'settings.calendar.filterTreatments', icon: Activity },
] as const

interface TreatmentTabsProps {
  type: TreatmentTypeFilter
  onTypeChange: (type: TreatmentTypeFilter) => void
}

/** List or calendar, and what the list shows */
export function TreatmentTabs({ type, onTypeChange }: TreatmentTabsProps) {
  const t = useTranslations()

  return (
    <div className="flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
      <div className="flex w-fit items-center gap-1 rounded-lg bg-muted p-1">
        <span aria-current="page" className={cn(TAB, TAB_ON, 'px-4')}>
          <List className="h-4 w-4" />
          <span className="sr-only sm:not-sr-only">{t('treatments.views.list')}</span>
        </span>
        <Link href="/treatments/calendar" className={cn(TAB, TAB_OFF, 'px-4')}>
          <Calendar className="h-4 w-4" />
          <span className="sr-only sm:not-sr-only">{t('treatments.views.calendar')}</span>
        </Link>
      </div>

      <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
        {TYPE_TABS.map(({ type: option, label, icon: Icon }) => (
          <button
            key={option}
            type="button"
            aria-pressed={type === option}
            onClick={() => onTypeChange(option)}
            className={cn(TAB, type === option ? TAB_ON : TAB_OFF)}
          >
            {Icon && <Icon className="h-3.5 w-3.5" />}
            {t(label)}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Whose treatments these are, when the list was opened from a patient */
export function PatientBanner({ patient, count }: { patient: Patient; count: number }) {
  const t = useTranslations()

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
        {t('treatments.showingTreatmentsFor')}{' '}
        <span className="font-semibold">{`${patient.first_name} ${patient.last_name ?? ''}`.trim()}</span>{' '}
        <span className="text-muted-foreground">({count})</span>
      </p>
      <div className="flex w-full gap-2 sm:w-auto">
        <Button asChild variant="outline" className="flex-1 px-4 text-xs sm:flex-none sm:text-sm">
          <Link href={`/patients?view_id=${patient.id}`}>{t('treatments.viewPatient')}</Link>
        </Button>
        <Button asChild variant="outline" className="flex-1 px-4 text-xs sm:flex-none sm:text-sm">
          <Link href="/treatments">{t('treatments.removeFilter')}</Link>
        </Button>
      </div>
    </div>
  )
}

interface TreatmentSearchProps {
  search: string
  onSearch: (search: string) => void
  /** Undefined while the list has not arrived */
  total: number | undefined
}

export function TreatmentSearch({ search, onSearch, total }: TreatmentSearchProps) {
  const t = useTranslations()
  // Kept here so that typing repaints this box and not the whole table
  const [text, setText] = useState(search)

  // Going back or clearing the address changes the search from outside
  useEffect(() => {
    setText((current) => (current.trim() === search ? current : search))
  }, [search])

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <SearchInput
        value={text}
        onChange={setText}
        onSearch={onSearch}
        placeholder={t('treatments.searchBy')}
        containerClassName="max-w-md flex-1"
      />
      <p className="shrink-0 text-sm text-muted-foreground" aria-live="polite">
        {total !== undefined && (
          <>
            <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">
              {total}
            </span>{' '}
            {t('treatments.title').toLowerCase()}
          </>
        )}
      </p>
    </div>
  )
}
