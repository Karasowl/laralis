import { getTranslations } from 'next-intl/server'
import { CheckCircle } from 'lucide-react'
import { AppLayout } from '@/components/layouts/AppLayout'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/PageHeader'
import { AutoCompleteCard } from './AutoCompleteCard'
import { CalendarConnection } from './CalendarConnection'

export default async function CalendarSettingsPage() {
  const t = await getTranslations('settings.calendar')

  return (
    <AppLayout>
      <div className="mx-auto max-w-[1280px] space-y-6 p-4 lg:p-8">
        <PageHeader title={t('title')} subtitle={t('subtitle')} backHref="/settings" />
        <CalendarConnection />
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('syncSettings')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {(['syncOnCreate', 'syncOnUpdate', 'syncOnDelete'] as const).map((rule) => (
                <li key={rule} className="flex gap-2">
                  <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden />
                  {t(rule)}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <AutoCompleteCard />
      </div>
    </AppLayout>
  )
}
