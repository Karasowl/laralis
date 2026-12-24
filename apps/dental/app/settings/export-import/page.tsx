import { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { Download, Upload } from 'lucide-react'
import { AppLayout } from '@/components/layouts/AppLayout'
import { PageHeader } from '@/components/ui/PageHeader'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ExportSection } from './components/ExportSection'
import { ImportSection } from './components/ImportSection'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('export')
  return { title: `${t('pageTitle')} - Laralis` }
}

export default async function ExportImportPage() {
  const t = await getTranslations('export')

  return (
    <AppLayout>
      <div className="container mx-auto max-w-5xl px-4 py-8">
        <PageHeader title={t('pageTitle')} description={t('pageDescription')} backHref="/settings" />

        <Tabs defaultValue="export" className="mt-8">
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
      </div>
    </AppLayout>
  )
}
