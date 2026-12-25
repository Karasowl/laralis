'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Database, Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useCurrentWorkspace } from '@/hooks/use-current-workspace'
import { formatNumber } from '@/lib/format'
import { AiExportCard } from './AiExportCard'
import { downloadJson } from './download'
import { Notice } from './Notice'
import { TransferCard } from './TransferCard'

type Result = { error: string } | { records: number; bytes: number; skippedClinics: number }

/** Downloads everything the person can see of the workspace. */
export function ExportSection() {
  const t = useTranslations('export')
  const locale = useLocale() as 'en' | 'es'
  const { workspace } = useCurrentWorkspace()
  const [exporting, setExporting] = useState(false)
  const [result, setResult] = useState<Result | null>(null)

  const exportAll = async () => {
    if (!workspace) return
    setExporting(true)
    setResult(null)
    try {
      const response = await fetch('/api/export/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId: workspace.id }),
      })
      if (!response.ok) {
        setResult({ error: t(response.status === 403 ? 'errors.notAllowed' : 'errors.exportFailed') })
        return
      }
      const { bundle, stats } = await response.json()
      const bytes = downloadJson(bundle, 'laralis', bundle.metadata.workspaceName)
      setResult({ records: stats.totalRecords, bytes, skippedClinics: bundle.metadata.skippedClinics ?? 0 })
    } catch {
      setResult({ error: t('errors.exportFailed') })
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <TransferCard
        icon={Database}
        tone="from-blue-500 to-blue-600"
        title={t('all.title')}
        description={t('all.description')}
      >
        <Button onClick={exportAll} disabled={exporting || !workspace} className="w-full sm:w-auto" size="lg">
          {exporting ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Download className="mr-2 h-4 w-4" aria-hidden />
          )}
          <span>{t(exporting ? 'actions.exporting' : 'actions.export')}</span>
        </Button>
        {result && 'error' in result && <Notice kind="error" title={result.error} />}
        {result && 'records' in result && (
          <Notice kind="success" title={t('success.title')}>
            <p>
              {t('success.summary', {
                count: result.records,
                records: formatNumber(result.records, locale),
                size: formatNumber(Math.max(result.bytes / 1024 / 1024, 0.1), locale, { maximumFractionDigits: 1 }),
              })}
            </p>
            {result.skippedClinics > 0 && <p>{t('success.skippedClinics', { count: result.skippedClinics })}</p>}
          </Notice>
        )}
      </TransferCard>

      <AiExportCard />

      <Card className="bg-muted/30 p-4 sm:p-6">
        <h2 className="mb-3 text-sm font-medium text-foreground">{t('info.title')}</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground marker:text-primary">
          {(['private', 'connections', 'team', 'newPlace'] as const).map((point) => (
            <li key={point}>{t(`info.${point}`)}</li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
