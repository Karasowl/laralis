'use client';

import { Suspense } from 'react';
import { useTranslations } from 'next-intl';
import { PanelDenied, PanelError } from '@/components/dashboard/panel/PanelNotices';
import { usePanelAccess } from '@/components/dashboard/panel/use-panel-access';
import { AppLayout } from '@/components/layouts/AppLayout';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import MarketingSettingsClient from '@/app/settings/marketing/MarketingSettingsClient';

export default function MarketingPage() {
  const t = useTranslations('settings.marketing');
  const { access, loading, failed } = usePanelAccess();
  const skeleton = <Skeleton className="h-64 w-full" />;

  return (
    <AppLayout>
      <div className="p-4 lg:p-8 max-w-[1600px] mx-auto space-y-6" data-testid="marketing-page">
        <PageHeader title={t('title')} subtitle={t('subtitle')} />
        {/* It waits for the clinic, so its lists are asked for once and never look empty meanwhile */}
        {failed && <PanelError onRetry={() => window.location.reload()} />}
        {loading && skeleton}
        {!failed && !loading && !access.marketing && <PanelDenied />}
        {!failed && !loading && access.marketing && (
          <Suspense fallback={skeleton}>
            <MarketingSettingsClient />
          </Suspense>
        )}
      </div>
    </AppLayout>
  );
}

