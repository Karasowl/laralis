'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Calendar, DollarSign, Package, TrendingDown } from 'lucide-react';
import { toast } from 'sonner';
import { assetMonthlyDepreciation, summarizeAssets } from '@/app/api/assets/asset-record';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { AppLayout } from '@/components/layouts/AppLayout';
import { ActionDropdown, createDeleteAction, createEditAction } from '@/components/ui/ActionDropdown';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CrudPageLayout } from '@/components/ui/crud-page-layout';
import { SummaryCards } from '@/components/ui/summary-cards';
import { useWorkspace } from '@/contexts/workspace-context';
import { useCrudOperations } from '@/hooks/use-crud-operations';
import { usePermissions } from '@/hooks/use-permissions';
import { calculateMonthlyDepreciation } from '@/lib/calc/depreciacion';
import { formatNumber } from '@/lib/format';
import { formatCurrency } from '@/lib/money';
import { evaluateRequirements } from '@/lib/requirements';
import type { Asset } from '@/lib/types';
import { AssetFormModal, type AssetChanges } from './components/AssetFormModal';

const EXAMPLE_PRICE_CENTS = 100000;
const EXAMPLE_MONTHS = 36;
const NO_VALUE = '—';

export default function AssetsPage() {
  const t = useTranslations();
  const setupT = useTranslations('setupWizard');
  const locale = useLocale() === 'en' ? 'en' : 'es';
  const router = useRouter();
  const { currentClinic, workspace } = useWorkspace();
  const { can, loading: permissionsLoading } = usePermissions();
  const canCreate = can('assets.create');
  const canEdit = can('assets.edit');
  const canDelete = can('assets.delete');

  const crud = useCrudOperations<Asset>({
    endpoint: '/api/assets',
    entityName: t('assets.entity'),
    includeClinicId: true,
  });
  const [assetToDelete, setAssetToDelete] = useState<Asset | null>(null);

  // After changing clinic the list still holds the assets of the previous one for a moment
  const clinicId = currentClinic?.id;
  const assets = useMemo(
    () => (clinicId ? crud.items.filter((asset) => asset.clinic_id === clinicId) : crud.items),
    [crud.items, clinicId]
  );
  const firstLoad = crud.loading && assets.length === 0;
  const summary = useMemo(() => summarizeAssets(assets), [assets]);
  const averageYears = Math.round((summary.average_depreciation_months / 12) * 10) / 10;

  const handleSave = async (changes: AssetChanges) => {
    if (crud.editingItem) {
      return crud.handleUpdate(crud.editingItem.id, { ...changes, clinic_id: crud.editingItem.clinic_id });
    }

    const created = await crud.handleCreate(changes);
    const fromSetup = typeof window !== 'undefined' && sessionStorage.getItem('return_to_setup') === '1';
    const inOnboarding = workspace?.onboarding_completed === false
      || (workspace?.onboarding_completed === undefined && fromSetup);
    if (created && inOnboarding) {
      toast.success(setupT('toasts.finishSuccess'));
      router.push('/setup');
    }
    return created;
  };

  const actionsColumn = {
    key: 'actions',
    label: t('common.actions'),
    sortable: false,
    render: (_value: unknown, asset: Asset) => {
      const actions = [
        ...(canEdit ? [createEditAction(() => crud.handleEdit(asset), t('common.edit'))] : []),
        ...(canDelete ? [createDeleteAction(() => setAssetToDelete(asset), t('common.delete'))] : []),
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
        <span className="block max-w-md break-words">{asset.name}</span>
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
          {formatCurrency(assetMonthlyDepreciation(asset))}/{t('businessSetup.assets.month')}
        </span>
      ),
    },
    ...withActions,
  ];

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
          label: t('businessSetup.assets.depreciationPeriod'),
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

  if (!permissionsLoading && !can('assets.view')) {
    return (
      <AppLayout>
        <div className="p-4 lg:p-8 max-w-[1600px] mx-auto">
          <PermissionGate permission="assets.view" fallbackType="message">{null}</PermissionGate>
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
      onAdd={canCreate ? crud.openDialog : undefined}
      addButtonLabel={t('assets.addAssetButton')}
      emptyIcon={<Package className="h-8 w-8" />}
      emptyTitle={t('assets.emptyTitle')}
      emptyDescription={t('assets.emptyDescription')}
      summaryCards={summaryCards}
      additionalContent={additionalContent}
    >
      <AssetFormModal
        open={crud.isDialogOpen}
        asset={crud.editingItem}
        onClose={crud.closeDialog}
        onSave={handleSave}
      />

      <ConfirmDialog
        open={!!assetToDelete}
        onOpenChange={(open) => { if (!open) setAssetToDelete(null); }}
        title={t('assets.deleteTitle')}
        description={t('assets.deleteConfirm', { name: assetToDelete?.name ?? '' })}
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        variant="destructive"
        onConfirm={async () => {
          if (assetToDelete) await crud.handleDelete(assetToDelete.id);
        }}
      />
    </CrudPageLayout>
  );
}
