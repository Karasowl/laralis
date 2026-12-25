'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { CheckCircle, ChevronDown, ChevronUp, Database, Download, HardDrive, RotateCcw, Shield, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { SnapshotListItem } from '@/hooks/use-snapshots'
import { cn } from '@/lib/utils'

const TYPE_STYLES = {
  manual: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  scheduled: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
  'pre-restore': 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
}

// What the person knows by name. The rest of the tables are added up in one entry.
const NAMED_TABLES = [
  'patients',
  'treatments',
  'services',
  'supplies',
  'expenses',
  'fixed_costs',
  'assets',
  'patient_sources',
  'marketing_campaigns',
  'medications',
  'prescriptions',
  'quotes',
  'leads',
  'public_bookings',
] as const

function formatFileSize(bytes: number | null): string {
  if (!bytes) return '-'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

/** "Hoy, 9:05 a.m.", "Ayer, 11:40 p.m." or the full date, in the language of the app. */
export function useSnapshotDate() {
  const t = useTranslations('snapshots')
  const locale = useLocale() === 'es' ? 'es-MX' : 'en-US'
  return (createdAt: string) => {
    const date = new Date(createdAt)
    const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000)
    if (days > 1) return date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
    const time = date.toLocaleTimeString(locale, { timeStyle: 'short' })
    return `${t(days === 1 ? 'time.yesterday' : 'time.today')}, ${time}`
  }
}

interface SnapshotCardProps {
  snapshot: SnapshotListItem
  canManage: boolean
  onDownload: () => Promise<void>
  onDelete: () => void
  onRestore: () => void
}

export function SnapshotCard({ snapshot, canManage, onDownload, onDelete, onRestore }: SnapshotCardProps) {
  const t = useTranslations('snapshots')
  const describeDate = useSnapshotDate()
  const [expanded, setExpanded] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const date = describeDate(snapshot.createdAt)
  const total = Object.values(snapshot.recordCounts).reduce((sum, count) => sum + count, 0)
  const named = NAMED_TABLES.filter((table) => snapshot.recordCounts[table] > 0)
  const others = total - named.reduce((sum, table) => sum + snapshot.recordCounts[table], 0)

  const download = async () => {
    setDownloading(true)
    await onDownload()
    setDownloading(false)
  }

  return (
    <Card className="p-4 transition-shadow hover:shadow-md" data-testid="snapshot-card">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <CheckCircle className="h-4 w-4 text-green-500" aria-hidden />
            <span className="font-medium text-foreground">{date}</span>
            <Badge variant="secondary" className={cn('text-xs', TYPE_STYLES[snapshot.type])}>
              {t(`types.${snapshot.type === 'pre-restore' ? 'preRestore' : snapshot.type}`)}
            </Badge>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <Database className="h-3.5 w-3.5" aria-hidden />
              {t('records', { count: total })}
            </span>
            <span className="flex items-center gap-1">
              <HardDrive className="h-3.5 w-3.5" aria-hidden />
              {formatFileSize(snapshot.compressedSizeBytes)}
            </span>
            <span className="flex items-center gap-1">
              <Shield className="h-3.5 w-3.5" aria-hidden />v{snapshot.schemaVersion}
            </span>
          </div>
        </div>

        <div className="-mx-2 flex shrink-0 items-center gap-1 sm:mx-0">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            aria-label={`${t(expanded ? 'actions.collapse' : 'actions.expand')}: ${date}`}
            title={t(expanded ? 'actions.collapse' : 'actions.expand')}
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={download}
            disabled={downloading}
            aria-label={`${t('actions.download')}: ${date}`}
            title={t('actions.download')}
          >
            <Download className="h-4 w-4" />
          </Button>
          {canManage && (
            <>
              <Button
                variant="ghost"
                size="icon"
                onClick={onRestore}
                aria-label={`${t('actions.restore')}: ${date}`}
                title={t('actions.restore')}
                className="text-amber-600 hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-900/20"
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={onDelete}
                aria-label={`${t('actions.delete')}: ${date}`}
                title={t('actions.delete')}
                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-900/20"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </>
          )}
        </div>
      </div>

      {expanded && (
        <div className="mt-3 border-t border-border pt-3">
          <div className="mb-2 text-xs text-muted-foreground">{t('tablesIncluded')}:</div>
          <div className="flex flex-wrap gap-1.5">
            {named.map((table) => (
              <Badge key={table} variant="outline" className="text-xs font-normal">
                {t(`tables.${table}`)}: {snapshot.recordCounts[table]}
              </Badge>
            ))}
            {others > 0 && (
              <Badge variant="outline" className="text-xs font-normal">
                {t('tables.others')}: {others}
              </Badge>
            )}
          </div>
        </div>
      )}
    </Card>
  )
}
