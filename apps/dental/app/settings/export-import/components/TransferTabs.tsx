'use client'

import { useTranslations } from 'next-intl'
import { Download, Upload } from 'lucide-react'
import { LoadProblem } from '@/components/settings/LoadProblem'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePermissions } from '@/hooks/use-permissions'
import { ExportSection } from './ExportSection'
import { ImportSection } from './ImportSection'

/** Only what the person can do. With one thing there is nothing to choose, so there are no tabs. */
export function TransferTabs() {
  const t = useTranslations('export')
  const { can, loading, error } = usePermissions()
  if (loading) return <Skeleton className="h-64 w-full rounded-lg" />

  const mayExport = can('export_import.export')
  const mayImport = can('export_import.import')
  if (!mayExport && !mayImport) {
    return <LoadProblem status={error ? undefined : 403} message={t('errors.permissions')} onRetry={() => window.location.reload()} />
  }
  if (!mayImport) return <ExportSection />
  if (!mayExport) return <ImportSection />

  return (
    <Tabs defaultValue="export">
      <TabsList className="grid h-auto w-full max-w-md grid-cols-2">
        <TabsTrigger value="export" className="flex min-h-11 items-center gap-2">
          <Download className="h-4 w-4" aria-hidden />
          {t('tabs.export')}
        </TabsTrigger>
        <TabsTrigger value="import" className="flex min-h-11 items-center gap-2">
          <Upload className="h-4 w-4" aria-hidden />
          {t('tabs.import')}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="export" className="mt-6">
        <ExportSection />
      </TabsContent>
      <TabsContent value="import" className="mt-6">
        <ImportSection />
      </TabsContent>
    </Tabs>
  )
}
