'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Package } from 'lucide-react';
import { reloadOnFailure } from '@/app/assets/use-dialog-save';
import { useItemDialog } from '@/app/assets/use-item-dialog';
import { withExistingOptions } from '@/app/services/components/existing-options';
import { matchesSearch } from '@/app/services/components/matches-search';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { AppLayout } from '@/components/layouts/AppLayout';
import { LoadFailed } from '@/components/pricing/LoadFailed';
import { useAccess } from '@/components/pricing/use-access';
import { CrudPageLayout } from '@/components/ui/crud-page-layout';
import { PageHeader } from '@/components/ui/PageHeader';
import { SmartFilters, useSmartFilter, type FilterConfig, type FilterValues } from '@/components/ui/smart-filters';
import { useWorkspace } from '@/contexts/workspace-context';
import { useSwrCrud } from '@/hooks/use-swr-crud';
import type { Supply } from '@/lib/types';
import { DeleteSupplyDialog } from './components/DeleteSupplyDialog';
import { SupplyFormModal, type SupplyChanges } from './components/SupplyFormModal';
import { supplyRow, type SupplyRow } from './components/supply-row';
import { useSupplyCategories } from './components/use-supply-categories';
import { useSupplyColumns } from './components/use-supply-columns';

export default function SuppliesPage() {
  const t = useTranslations();
  const router = useRouter();
  const { currentClinic, workspace } = useWorkspace();
  const { allowed, loading: permissionsLoading } = useAccess();
  const canCreate = allowed('supplies.create');
  const canEdit = allowed('supplies.edit');

  const crud = useSwrCrud<Supply>({
    endpoint: '/api/supplies',
    entityName: t('supplies.entity'),
    includeClinicId: true,
  });
  const categories = useSupplyCategories();
  const formDialog = useItemDialog<Supply>();
  const openForm = formDialog.show;
  const deleteDialog = useItemDialog<Supply>();
  const [search, setSearch] = useState('');
  const [chosenFilters, setChosenFilters] = useState<FilterValues>({});

  // After changing clinic the list still holds the supplies of the previous one for a moment
  const clinicId = currentClinic?.id;
  const { nameOf } = categories;
  const supplies = useMemo<SupplyRow[]>(
    () =>
      crud.items
        .filter((supply) => !clinicId || !supply.clinic_id || supply.clinic_id === clinicId)
        .map((supply) => supplyRow(supply, nameOf(supply.category ?? ''))),
    [crud.items, clinicId, nameOf]
  );

  const filters = useMemo<FilterConfig[]>(() => {
    const categoryNames = Array.from(new Set(supplies.map((supply) => supply.category_name).filter(Boolean)));
    return [
      {
        key: 'category_name',
        label: t('filters.category'),
        type: 'multi-select',
        options: categoryNames.map((name) => ({ value: name, label: name })),
      },
      {
        key: 'price_pesos',
        label: t('filters.priceRange'),
        type: 'number-range',
      },
      {
        key: 'stock_status',
        label: t('supplies.inventory.title'),
        type: 'multi-select',
        options: [
          { value: 'out', label: t('supplies.inventory.outOfStock') },
          { value: 'low', label: t('supplies.inventory.lowStock') },
          { value: 'ok', label: t('supplies.inventory.inStock') },
        ],
      },
    ];
  }, [supplies, t]);
  const filterValues = useMemo(() => withExistingOptions(chosenFilters, filters), [chosenFilters, filters]);
  const filtered = useSmartFilter(supplies, filterValues, filters);
  const shown = useMemo(() => filtered.filter((supply) => matchesSearch(search, supply.name)), [filtered, search]);

  const failed = !crud.loading && crud.response === undefined;
  const emptyTexts = supplies.length > 0
    ? [t('supplies.noSearchResults'), t('supplies.tryDifferentSearch')]
    : [t('supplies.emptyTitle'), canCreate ? t('supplies.emptyDescription') : ''];

  const { wide, phone } = useSupplyColumns({
    onEdit: canEdit ? openForm : undefined,
    onDelete: allowed('supplies.delete') ? deleteDialog.show : undefined,
  });

  // The dashboard links here to see what is running out
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('filter');
    if (wanted === 'low-stock') setChosenFilters({ stock_status: ['out', 'low'] });
  }, []);

  // The setup sends the person here to add the first supply
  useEffect(() => {
    if (!canCreate) return;
    try {
      if (!sessionStorage.getItem('auto_open_supplies_importer')) return;
      sessionStorage.removeItem('auto_open_supplies_importer');
    } catch {
      return;
    }
    openForm(null);
  }, [canCreate, openForm]);

  // Whoever is still setting up the clinic goes back to the steps
  const returnToSetup = () => {
    let fromSetup = false;
    try {
      localStorage.setItem('setup_supplies_done', 'true');
      fromSetup = sessionStorage.getItem('return_to_setup') === '1';
    } catch {}
    const setupDone = workspace?.onboarding_completed ?? !fromSetup;
    if (setupDone) return;
    try {
      sessionStorage.removeItem('return_to_setup');
    } catch {}
    router.push('/setup');
  };

  const save = async (changes: Partial<SupplyChanges>, newId?: string) => {
    if (formDialog.item) {
      const { id, clinic_id } = formDialog.item;
      // The supply says its clinic, because the cookie may be the one of another open tab
      return reloadOnFailure(crud.handleUpdate(id, { ...changes, clinic_id }), crud.refresh);
    }
    const created = await reloadOnFailure(crud.handleCreate({ ...changes, id: newId }), crud.refresh);
    if (created) returnToSetup();
    return created;
  };

  // The gate shows nothing while it reads the permissions, so it only comes in when they are missing
  if (!permissionsLoading && !allowed('supplies.view')) {
    return (
      <AppLayout>
        <div className="p-4 lg:p-8 max-w-[1600px] mx-auto">
          <PermissionGate permission="supplies.view" fallbackType="message">{null}</PermissionGate>
        </div>
      </AppLayout>
    );
  }

  if (failed) {
    return (
      <AppLayout>
        <div className="p-4 lg:p-8 max-w-[1600px] mx-auto space-y-6">
          <PageHeader title={t('supplies.title')} subtitle={t('supplies.subtitle')} />
          <LoadFailed title={t('supplies.loadFailed')} onRetry={crud.refresh} />
        </div>
      </AppLayout>
    );
  }

  return (
    <CrudPageLayout
      testId="supplies-page"
      title={t('supplies.title')}
      subtitle={t('supplies.subtitle')}
      items={shown}
      loading={crud.loading && supplies.length === 0}
      columns={wide}
      mobileColumns={phone}
      onAdd={canCreate ? () => openForm(null) : undefined}
      addButtonLabel={t('supplies.addSupply')}
      searchable
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder={t('supplies.search_supply')}
      emptyIcon={<Package className="h-8 w-8" />}
      emptyTitle={emptyTexts[0]}
      emptyDescription={emptyTexts[1]}
      beforeTable={<SmartFilters filters={filters} values={filterValues} onChange={setChosenFilters} />}
    >
      <SupplyFormModal
        open={formDialog.open}
        supply={formDialog.item}
        categories={categories}
        canManageCategories={canEdit}
        onClose={formDialog.hide}
        onSave={save}
        onCategoriesMoved={crud.refresh}
      />
      <DeleteSupplyDialog
        open={deleteDialog.open}
        supply={deleteDialog.item}
        onClose={deleteDialog.hide}
        onFinished={crud.refresh}
      />
    </CrudPageLayout>
  );
}
