'use client'

import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { Card } from '@/components/ui/card'
import { formatNumber } from '@/lib/format'

export interface FileContent {
  workspaceName?: string
  exportDate?: string
  clinicNames: string[]
  recordCounts: Record<string, number>
}

// What a person recognizes of their clinic. The rest goes in the total.
const MAIN_TABLES = ['patients', 'treatments', 'services', 'supplies', 'expenses', 'quotes'] as const

/** What a file has and what importing it does, before doing it. */
export function FileSummary({ workspaceName, exportDate, clinicNames, recordCounts }: FileContent) {
  const t = useTranslations('export.file')
  const format = useFormatter()
  const locale = useLocale() as 'en' | 'es'
  const total = Object.values(recordCounts).reduce((sum, count) => sum + count, 0)
  const date = exportDate ? new Date(exportDate) : null

  return (
    <Card className="space-y-4 p-4 sm:p-6">
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">{t('place')}</dt>
        <dd className="break-words font-medium">{workspaceName}</dd>
        {date && !Number.isNaN(date.getTime()) && (
          <>
            <dt className="text-muted-foreground">{t('date')}</dt>
            <dd className="font-medium">{format.dateTime(date, { dateStyle: 'long', timeStyle: 'short' })}</dd>
          </>
        )}
        <dt className="text-muted-foreground">{t('clinics')}</dt>
        <dd className="break-words font-medium">{format.list(clinicNames)}</dd>
      </dl>
      <dl className="grid grid-cols-2 gap-4 border-t pt-4 sm:grid-cols-4">
        {MAIN_TABLES.map((table) => (
          <div key={table}>
            <dt className="text-xs text-muted-foreground">{t(table)}</dt>
            <dd className="text-xl font-semibold tabular-nums">{formatNumber(recordCounts[table] ?? 0, locale)}</dd>
          </div>
        ))}
        <div>
          <dt className="text-xs text-muted-foreground">{t('total')}</dt>
          <dd className="text-xl font-semibold tabular-nums">{formatNumber(total, locale)}</dd>
        </div>
      </dl>
      <div className="space-y-2 border-t pt-4 text-sm text-muted-foreground">
        <p>{t('creates')}</p>
        <p>{t('leavesOut')}</p>
      </div>
    </Card>
  )
}
