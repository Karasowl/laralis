import { getTranslations } from 'next-intl/server'
import { AppLayout } from '@/components/layouts/AppLayout'
import { PageHeader } from '@/components/ui/PageHeader'
import { AutoCompleteCard } from './AutoCompleteCard'
import { CalendarConnection } from './CalendarConnection'

export default async function CalendarSettingsPage() {
  const t = await getTranslations('settings.calendar')

  return (
    <AppLayout>
      <div className="mx-auto max-w-[1280px] space-y-6 p-4 lg:p-8">
        <PageHeader title={t('title')} subtitle={t('subtitle')} backHref="/settings" />
        <AutoCompleteCard />
        <CalendarConnection />
      </div>
    </AppLayout>
  )
}
