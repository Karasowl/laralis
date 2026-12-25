'use client'

import { useTranslations } from 'next-intl'
import { ProfileClient } from '@/app/profile/ProfileClient'
import { AppLayout } from '@/components/layouts/AppLayout'
import { PageHeader } from '@/components/ui/PageHeader'
import { useWorkspace } from '@/contexts/workspace-context'
import { AccountSummary } from './AccountSummary'

export default function AccountSettingsPage() {
  const t = useTranslations('settings.account')
  const { user } = useWorkspace()

  return (
    <AppLayout>
      <div className="mx-auto max-w-[1200px] space-y-6 p-4 lg:p-8">
        <PageHeader title={t('title')} subtitle={t('subtitle')} backHref="/settings" />
        <div className="grid gap-6 lg:grid-cols-3">
          <AccountSummary user={user} />
          <div className="lg:col-span-2">
            <ProfileClient user={user} />
          </div>
        </div>
      </div>
    </AppLayout>
  )
}
