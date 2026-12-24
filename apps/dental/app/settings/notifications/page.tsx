'use client';

import { useTranslations } from 'next-intl';
import { AppLayout } from '@/components/layouts/AppLayout';
import { PageHeader } from '@/components/ui/PageHeader';
import { NotificationsClient } from './NotificationsClient';

export default function NotificationsPage() {
  const t = useTranslations('settings.notifications');

  return (
    <AppLayout>
      <div className="p-4 lg:p-8 max-w-[1200px] mx-auto space-y-6" data-testid="notifications-settings-page">
        <PageHeader title={t('title')} subtitle={t('description')} backHref="/settings" />

        <NotificationsClient />
      </div>
    </AppLayout>
  );
}
