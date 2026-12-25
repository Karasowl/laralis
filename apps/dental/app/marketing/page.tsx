'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { NoClinics, PanelDenied, PanelError } from '@/components/dashboard/panel/PanelNotices';
import { usePanelAccess } from '@/components/dashboard/panel/use-panel-access';
import { usePanelQuery } from '@/components/dashboard/panel/use-panel-query';
import { AppLayout } from '@/components/layouts/AppLayout';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import MarketingSettingsClient from '@/app/settings/marketing/MarketingSettingsClient';

/**
 * The list of permissions puts the role in the clinic above what was granted by hand, and the
 * routes of the campaigns do not. Before closing the door it asks with the rule of the routes.
 */
function useCampaignsAccess() {
  const { clinic, access, loading, failed, noClinics } = usePanelAccess();
  const asks = clinic !== null && !loading && !failed && !access.marketing;
  const answer = usePanelQuery<{ allowed: boolean }>(
    asks ? `/api/permissions/check?permission=campaigns.view&clinicId=${clinic.id}` : null,
    { hasNoCard: true }
  );

  return { failed, noClinics, loading: loading || answer.loading, denied: answer.data?.allowed === false, seesResults: access.marketing && access.reports };
}

export default function MarketingPage() {
  const t = useTranslations('settings.marketing');
  const { loading, failed, noClinics, denied, seesResults } = useCampaignsAccess();
  const skeleton = <Skeleton className="h-64 w-full" />;

  return (
    <AppLayout>
      <div className="p-4 lg:p-8 max-w-[1600px] mx-auto space-y-6" data-testid="marketing-page">
        <PageHeader
          title={t('title')}
          subtitle={t('subtitle')}
          actions={seesResults && !loading ? (
            <Button asChild variant="outline" className="min-h-11">
              <Link href="/?tab=marketing">{t('seeResults')}</Link>
            </Button>
          ) : undefined}
        />
        {/* It waits for the clinic, so its lists are asked for once and never look empty meanwhile */}
        {failed && <PanelError onRetry={() => window.location.reload()} />}
        {noClinics && <NoClinics />}
        {loading && skeleton}
        {denied && <PanelDenied />}
        {!failed && !noClinics && !loading && !denied && (
          <Suspense fallback={skeleton}>
            <MarketingSettingsClient />
          </Suspense>
        )}
      </div>
    </AppLayout>
  );
}

