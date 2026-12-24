'use client';

import { Suspense } from 'react';
import { useTranslations } from 'next-intl';
import MarketingSettingsClient from './MarketingSettingsClient';
import { AppLayout } from '@/components/layouts/AppLayout';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';

export default function MarketingSettingsPage() {
  const t = useTranslations('settings.marketing');

  return (
    <AppLayout>
      <div className="p-4 lg:p-8 max-w-[1600px] mx-auto space-y-6">
        <PageHeader
          title={t('pageTitle')}
          subtitle={t('subtitle')}
          backHref="/settings"
        />
        <Suspense fallback={<Skeleton className="h-64 w-full" />}> 
          <MarketingSettingsClient />
        </Suspense>
      </div>
    </AppLayout>
  );
}