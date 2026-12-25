'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Activity, Calendar, Clock, List } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Patient } from '@/hooks/use-treatments'
import { cn } from '@/lib/utils'
import { useBookingRequests } from '../calendar/use-booking-requests'
import type { TreatmentTypeFilter } from '../list-query'

/** Lower only for who has a mouse: a tablet is as wide as a laptop, and is used with the finger */
const TAB = 'flex min-h-[44px] items-center gap-1.5 rounded-md px-3 text-sm transition-colors [@media(pointer:fine)]:min-h-[36px]'
const TAB_ON = 'bg-background font-medium text-foreground shadow-sm'
const TAB_OFF = 'text-muted-foreground hover:bg-background/50 hover:text-foreground'

const TYPE_TABS = [
  { type: 'all', label: 'treatments.tabs.all', icon: null },
  { type: 'appointments', label: 'treatments.tabs.appointments', icon: Clock },
  { type: 'treatments', label: 'treatments.tabs.treatments', icon: Activity },
] as const

interface TreatmentTabsProps {
  type: TreatmentTypeFilter
  onTypeChange: (type: TreatmentTypeFilter) => void
}

/** List or calendar, and what the list shows */
export function TreatmentTabs({ type, onTypeChange }: TreatmentTabsProps) {
  const t = useTranslations()
  // Whoever asked on the public page waits for an answer, and only the calendar has the requests
  const waiting = useBookingRequests().requests?.length ?? 0

  return (
    <div className="flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
      <div className="flex w-fit items-center gap-1 rounded-lg bg-muted p-1">
        <span aria-current="page" className={cn(TAB, TAB_ON, 'px-4')}>
          <List className="h-4 w-4" />
          <span className="sr-only sm:not-sr-only">{t('treatments.views.list')}</span>
        </span>
        <Link href="/treatments/calendar" className={cn(TAB, TAB_OFF, 'px-4')}>
          <Calendar className="h-4 w-4 shrink-0" />
          <span className={cn(waiting === 0 && 'sr-only sm:not-sr-only')}>
            {waiting === 0 ? t('treatments.views.calendar') : t('treatments.views.calendarWaiting', { count: waiting })}
          </span>
        </Link>
      </div>

      <div className="flex max-w-full items-center gap-1 rounded-lg bg-muted p-1">
        {TYPE_TABS.map(({ type: option, label, icon: Icon }) => (
          <button
            key={option}
            type="button"
            aria-pressed={type === option}
            onClick={() => onTypeChange(option)}
            // On a phone the three names only fit without their signs
            className={cn(TAB, 'px-2 sm:px-3', type === option ? TAB_ON : TAB_OFF)}
          >
            {Icon && <Icon className="hidden h-3.5 w-3.5 sm:block" />}
            <span>{t(label)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** What to do with the appointments that nobody closed, for who comes from the Panel or from the card to do it */
export function UnclosedGuide() {
  const t = useTranslations('treatments')

  return (
    <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
      {t('unclosedGuide')}
    </p>
  )
}

interface PatientBannerProps {
  /** Missing until it is known who it is */
  patient: Patient | undefined
  /** It is of another clinic, or somebody deleted it */
  isNotHere: boolean
  /** Missing until it arrives */
  count: number | undefined
}

/** Whose treatments these are, when the list was opened from a patient */
export function PatientBanner({ patient, isNotHere, count }: PatientBannerProps) {
  const t = useTranslations()

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
        {patient ? (
          // In one piece: on a page translated by the browser, taking a loose text out makes the whole screen go away
          <span>
            <span>{t('treatments.showingTreatmentsFor')}</span>{' '}
            <span className="font-semibold">{`${patient.first_name} ${patient.last_name ?? ''}`.trim()}</span>{' '}
            {count !== undefined && <span className="text-muted-foreground">{`(${count})`}</span>}
          </span>
        ) : t(isNotHere ? 'treatments.patientNotHere' : 'treatments.showingOnePatient')}
      </p>
      <div className="flex w-full gap-2 sm:w-auto sm:shrink-0">
        {patient && (
          <Button asChild variant="outline" className="flex-1 px-4 text-xs sm:flex-none sm:text-sm">
            <Link href={`/patients?view_id=${patient.id}`}>{t('treatments.viewPatient')}</Link>
          </Button>
        )}
        <Button asChild variant="outline" className="flex-1 px-4 text-xs sm:flex-none sm:text-sm">
          <Link href="/treatments">{t('treatments.removeFilter')}</Link>
        </Button>
      </div>
    </div>
  )
}
