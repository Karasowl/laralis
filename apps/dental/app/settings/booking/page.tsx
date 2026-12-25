'use client';

import { useTranslations } from 'next-intl';
import { AppLayout } from '@/components/layouts/AppLayout';
import { PageHeader } from '@/components/ui/PageHeader';
import { BookingSettingsClient } from './BookingSettingsClient';

export default function BookingSettingsPage() {
  const t = useTranslations('settings.booking');

  return (
    <AppLayout>
      <div className="p-4 lg:p-8 max-w-[1200px] mx-auto space-y-6">
        <PageHeader title={t('title')} subtitle={t('description')} backHref="/settings" />
        <BookingSettingsClient />
      </div>
    </AppLayout>
  );
}
