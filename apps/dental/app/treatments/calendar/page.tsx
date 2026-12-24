'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Calendar, List } from 'lucide-react'
import { SWRConfig } from 'swr'
import { AppLayout } from '@/components/layouts/AppLayout'
import { PageHeader } from '@/components/ui/PageHeader'
import { TreatmentsCalendar } from './components/TreatmentsCalendar'

/**
 * Each visit asks again and remembers its months only while it lasts. With the shared memory, an
 * appointment just moved in the list came back at its old hour until the answer arrived.
 */
const VISIT_MEMORY = { provider: () => new Map(), keepPreviousData: false }

/** Lower only for who has a mouse, like the ones of the list */
const TAB = 'flex min-h-[44px] items-center gap-1.5 rounded-md px-4 text-sm transition-colors [@media(pointer:fine)]:min-h-[36px]'

export default function TreatmentsCalendarPage() {
  const t = useTranslations('treatments')

  return (
    <AppLayout>
      {/* The extra space at the end keeps the last appointments of today out of the floating button */}
      <div className="mx-auto max-w-[1600px] space-y-4 p-4 sm:pb-24 md:space-y-6 lg:p-8 lg:pb-24">
        <PageHeader title={t('title')} subtitle={t('subtitle')} />

        <div className="flex w-fit items-center gap-1 rounded-lg bg-muted p-1">
          <Link
            href="/treatments"
            className={`${TAB} text-muted-foreground hover:bg-background/50 hover:text-foreground`}
          >
            <List className="h-4 w-4" />
            <span className="sr-only sm:not-sr-only">{t('views.list')}</span>
          </Link>
          <span aria-current="page" className={`${TAB} bg-background font-medium text-foreground shadow-sm`}>
            <Calendar className="h-4 w-4" />
            <span className="sr-only sm:not-sr-only">{t('views.calendar')}</span>
          </span>
        </div>

        <SWRConfig value={VISIT_MEMORY}>
          <TreatmentsCalendar />
        </SWRConfig>
      </div>
    </AppLayout>
  )
}
