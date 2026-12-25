import { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { AppLayout } from '@/components/layouts/AppLayout'
import { PageHeader } from '@/components/ui/PageHeader'
import { TransferTabs } from './components/TransferTabs'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('export')
  return { title: `${t('pageTitle')} - Laralis` }
}

export default async function ExportImportPage() {
  const t = await getTranslations('export')

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl space-y-8 p-4 lg:p-8">
        <PageHeader title={t('pageTitle')} subtitle={t('pageDescription')} backHref="/settings" />
        <TransferTabs />
      </div>
    </AppLayout>
  )
}
