'use client';

import { useTranslations } from 'next-intl';
import { AppLayout } from '@/components/layouts/AppLayout';
import { PageHeader } from '@/components/ui/PageHeader';
import { SecuritySettingsClient } from './SecuritySettingsClient';

export default function SecuritySettingsPage() {
  const t = useTranslations('settings.security');

  return (
    <AppLayout>
      <div className="p-4 lg:p-8 mx-auto max-w-[1200px] space-y-6">
        <PageHeader title={t('title')} subtitle={t('subtitle')} backHref="/settings" />
        <SecuritySettingsClient />
      </div>
    </AppLayout>
  );
}

