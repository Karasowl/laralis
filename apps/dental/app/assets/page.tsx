'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Calendar, DollarSign, Package, TrendingDown } from 'lucide-react';
import { toast } from 'sonner';
import { assetMonthlyDepreciation, summarizeAssets } from '@/app/api/assets/asset-record';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { AppLayout } from '@/components/layouts/AppLayout';
import { LoadFailed } from '@/components/pricing/LoadFailed';
import { useAccess } from '@/components/pricing/use-access';
import { ActionDropdown, createDeleteAction, createEditAction } from '@/components/ui/ActionDropdown';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CrudPageLayout } from '@/components/ui/crud-page-layout';
import { PageHeader } from '@/components/ui/PageHeader';
import { SummaryCards } from '@/components/ui/summary-cards';
import { useWorkspace } from '@/contexts/workspace-context';
import { useSwrCrud } from '@/hooks/use-swr-crud';
import { calculateMonthlyDepreciation } from '@/lib/calc/depreciacion';
import { formatNumber } from '@/lib/format';
import { formatCurrency } from '@/lib/money';
import { evaluateRequirements } from '@/lib/requirements';
import type { Asset } from '@/lib/types';
import { AssetFormModal, type AssetChanges } from './components/AssetFormModal';
import { reloadOnFailure } from './use-dialog-save';
import { useItemDialog } from './use-item-dialog';

const EXAMPLE_PRICE_CENTS = 100000;
const EXAMPLE_MONTHS = 36;
const NO_VALUE = '-';

export default function AssetsPage() {
  const t = useTranslations();
  const setupT = useTranslations('setupWizard');
  const locale = useLocale() === 'en' ? 'en' : 'es';
  const router = useRouter();
  const { currentClinic, workspace } = useWorkspace();
  const { allowed, loading: permissionsLoading } = useAccess();
  const canCreate = allowed('assets.create');
  const canEdit = allowed('assets.edit');
  const canDelete = allowed('assets.delete');

  const crud = useSwrCrud<Asset>({
    endpoint: '/api/assets',
    entityName: t('assets.entity'),
    includeClinicId: true,
  });
  const formDialog = useItemDialog<Asset>();
  const deleteDialog = useItemDialog<Asset>();
  const savingInSetup = useRef(false);

  // After changing clinic the list still holds the assets of the previous one for a moment
  const clinicId = currentClinic?.id;
  const assets = useMemo(
    () => (clinicId ? crud.items.filter((asset) => asset.clinic_id === clinicId) : crud.items),
    [crud.items, clinicId]
  );
  const firstLoad = crud.loading && assets.length === 0;
  const failed = !crud.loading && crud.response === undefined;
  const summary = useMemo(() => summarizeAssets(assets), [assets]);
  const averageYears = Math.round((summary.average_depreciation_months / 12) * 10) / 10;

  const handleSave = async (changes: AssetChanges, newId?: string) => {
    if (formDialog.item) {
      const { id, clinic_id } = formDialog.item;
      // The asset says its clinic, because the cookie may be the one of another open tab
      return reloadOnFailure(crud.handleUpdate(id, { ...changes, clinic_id }), crud.refresh);
    }

    const fromSetup = sessionStorage.getItem('return_to_setup') === '1';
    savingInSetup.current = workspace?.onboarding_completed === false
      || (workspace?.onboarding_completed === undefined && fromSetup);
    const created = await reloadOnFailure(crud.handleCreate({ ...changes, id: newId }), crud.refresh);
    if (created && savingInSetup.current) {
      try {
        sessionStorage.removeItem('return_to_setup');
      } catch {}
      toast.success(setupT('toasts.finishSuccess'));
      router.push('/setup');
    } else {
      savingInSetup.current = false;
    }
    return created;
  };

  const actionsColumn = {
    key: 'actions',
    label: t('common.actions'),
    sortable: false,
    render: (_value: unknown, asset: Asset) => {
      const actions = [
        ...(canEdit ? [createEditAction(() => formDialog.show(asset), t('common.edit'))] : []),
        ...(canDelete ? [createDeleteAction(() => deleteDialog.show(asset), t('common.delete'))] : []),
      ];
      return (
        // On a phone the button needs 44 px to be easy to touch
        <div className="[&>button]:h-11 [&>button]:w-11 md:[&>button]:h-8 md:[&>button]:w-8">
          <ActionDropdown actions={actions} triggerLabel={t('common.actions')} />
        </div>
      );
    },
  };
  const withActions = canEdit || canDelete ? [actionsColumn] : [];

  const columns = [
    {
      key: 'name',
      label: t('assets.table.name'),
      render: (_value: unknown, asset: Asset) => (
        // It fills its column but asks for little width, so a long name does not push the actions away
        <span className="block w-20 min-w-full xl:w-60 break-words">{asset.name}</span>
      ),
    },
    {
      key: 'purchase_price_cents',
      label: t('assets.table.purchasePrice'),
      render: (_value: unknown, asset: Asset) => formatCurrency(asset.purchase_price_cents),
    },
    {
      key: 'depreciation_months',
      label: t('assets.table.months'),
      render: (_value: unknown, asset: Asset) => asset.depreciation_months || NO_VALUE,
    },
    {
      key: 'monthly_dep',
      label: t('assets.table.monthlyDep'),
      sortable: false,
      render: (_value: unknown, asset: Asset) => formatCurrency(assetMonthlyDepreciation(asset)),
    },
    ...withActions,
  ];

  const mobileColumns = [
    {
      key: 'name',
      label: t('assets.table.asset'),
      render: (_value: unknown, asset: Asset) => (
        <span className="font-medium text-foreground break-words">{asset.name}</span>
      ),
    },
    {
      key: 'purchase_price_cents',
      label: t('assets.table.value'),
      render: (_value: unknown, asset: Asset) => (
        <span className="font-semibold text-foreground">{formatCurrency(asset.purchase_price_cents)}</span>
      ),
    },
    {
      key: 'monthly_dep',
      label: t('assets.table.depreciation'),
      sortable: false,
      render: (_value: unknown, asset: Asset) => (
        <span className="text-muted-foreground">
          {formatCurrency(assetMonthlyDepreciation(asset))}<wbr />/{t('businessSetup.assets.month')}
        </span>
      ),
    },
    ...withActions,
  ];

  // Zero would be a wrong number while the assets are not known
  const summaryCards = (
    <SummaryCards
      cards={[
        {
          label: t('businessSetup.assets.totalInvestment'),
          value: firstLoad ? NO_VALUE : formatCurrency(summary.total_investment_cents),
          subtitle: firstLoad ? undefined : t('assets.count', { count: summary.asset_count }),
          icon: DollarSign,
          color: 'primary'
        },
        {
          label: t('assets.averageLife'),
          value: firstLoad
            ? NO_VALUE
            : t('assets.yearsCount', { count: averageYears, years: formatNumber(averageYears, locale) }),
          subtitle: firstLoad ? undefined : t('assets.monthsCount', { count: summary.average_depreciation_months }),
          icon: Calendar,
          color: 'info'
        },
        {
          label: t('assets.monthlyDepreciationTotal'),
          value: firstLoad ? NO_VALUE : formatCurrency(summary.monthly_depreciation_cents),
          subtitle: t('businessSetup.assets.perMonth'),
          icon: TrendingDown,
          color: 'success'
        },
        {
          label: t('businessSetup.assets.yearlyDepreciation'),
          value: firstLoad ? NO_VALUE : formatCurrency(summary.monthly_depreciation_cents * 12),
          subtitle: t('businessSetup.assets.perYear'),
          icon: TrendingDown,
          color: 'warning'
        }
      ]}
      columns={4}
      // Next to the side menu, four cards at 1024 px cut the amounts over a million
      className="lg:grid-cols-2 xl:grid-cols-4"
    />
  );

  // Additional content - depreciation explanation
  const additionalContent = assets.length > 0 && (
    <Card className="p-6">
      <h3 className="text-lg font-semibold mb-4">{t('businessSetup.assets.depreciationExplanation')}</h3>
      <div className="bg-primary/10 dark:bg-primary/20/30 p-4 rounded-lg space-y-2">
        <p className="text-sm text-primary dark:text-primary/90">
          <strong>{t('businessSetup.assets.formula')}:</strong> {t('businessSetup.assets.formulaExplanation')}
        </p>
        <p className="text-xs text-primary dark:text-primary/80">
          {t('businessSetup.assets.exampleCalculation')} {formatCurrency(EXAMPLE_PRICE_CENTS)} ÷ {t('assets.monthsCount', { count: EXAMPLE_MONTHS })} = {formatCurrency(calculateMonthlyDepreciation(EXAMPLE_PRICE_CENTS, EXAMPLE_MONTHS))}/{t('businessSetup.assets.month')}
        </p>
      </div>
    </Card>
  );

  useEffect(() => {
    if (workspace?.onboarding_completed) return;
    if (!clinicId || crud.loading || assets.length === 0) return;
    // The save already says it and goes back
    if (savingInSetup.current) return;

    // Only go back by itself when the person came from the initial setup
    let shouldAutoRedirect = false;
    try {
      shouldAutoRedirect = sessionStorage.getItem('return_to_setup') === '1';
    } catch {}
    if (!shouldAutoRedirect) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await evaluateRequirements({ clinicId, cacheKeySuffix: Date.now().toString() }, ['depreciation']);
        if (!cancelled && !(res.missing || []).includes('depreciation')) {
          // Clear the flag so we don't redirect again
          try {
            sessionStorage.removeItem('return_to_setup');
          } catch {}

          toast.success(setupT('toasts.finishSuccess'));
          router.push('/setup');
        }
      } catch (error) {
        console.error('Failed to evaluate depreciation requirement', error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [crud.loading, assets.length, clinicId, workspace?.onboarding_completed, router, setupT]);

  if (!permissionsLoading && !allowed('assets.view')) {
    return (
      <AppLayout>
        <div className="p-4 lg:p-8 max-w-[1600px] mx-auto">
          <PermissionGate permission="assets.view" fallbackType="message">{null}</PermissionGate>
        </div>
      </AppLayout>
    );
  }

  if (failed) {
    return (
      <AppLayout>
        <div className="p-4 lg:p-8 max-w-[1600px] mx-auto space-y-6">
          <PageHeader title={t('assets.pageTitle')} subtitle={t('assets.pageSubtitle')} />
          <LoadFailed title={t('assets.loadFailed')} onRetry={crud.refresh} />
        </div>
      </AppLayout>
    );
  }

  return (
    <CrudPageLayout
      title={t('assets.pageTitle')}
      subtitle={t('assets.pageSubtitle')}
      items={assets}
      loading={firstLoad}
      columns={columns}
      mobileColumns={mobileColumns}
      onAdd={canCreate ? () => formDialog.show(null) : undefined}
      addButtonLabel={t('assets.addAssetButton')}
      emptyIcon={<Package className="h-8 w-8" />}
      emptyTitle={t('assets.emptyTitle')}
      emptyDescription={t('assets.emptyDescription')}
      summaryCards={summaryCards}
      additionalContent={additionalContent}
    >
      <AssetFormModal
        open={formDialog.open}
        asset={formDialog.item}
        onClose={formDialog.hide}
        onSave={handleSave}
      />

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => { if (!open) deleteDialog.hide(); }}
        title={t('assets.deleteTitle')}
        description={t('assets.deleteConfirm', { name: deleteDialog.item?.name ?? '' })}
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        variant="destructive"
        onConfirm={async () => {
          const asset = deleteDialog.item;
          if (asset) await reloadOnFailure(crud.handleDelete(`${asset.id}?clinicId=${asset.clinic_id}`), crud.refresh);
        }}
      />
    </CrudPageLayout>
  );
}
