'use client'

import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Archive, ArchiveRestore, Percent, Plus } from 'lucide-react'
import { useSetupStep } from '@/app/assets/use-setup-step'
import { PermissionGate } from '@/components/auth/PermissionGate'
import { AppLayout } from '@/components/layouts/AppLayout'
import { LoadFailed } from '@/components/pricing/LoadFailed'
import { useAccess } from '@/components/pricing/use-access'
import { useScreenClinic } from '@/components/pricing/use-screen-clinic'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { PageHeader } from '@/components/ui/PageHeader'
import { useCategories } from '@/hooks/use-categories'
import { useServices, type Service } from '@/hooks/use-services'
import { familyKey, normalizeFamilyName } from '@/lib/calc/service-family'
import { BulkDiscountModal } from './components/BulkDiscountModal'
import { CategoryModal } from './components/CategoryModal'
import { MissingTimeNotice } from './components/MissingTimeNotice'
import { RecipeModal } from './components/RecipeModal'
import { ServiceEditorModal } from './components/ServiceEditorModal'
import { ServicesTable } from './components/ServicesTable'
import { SingleDiscountModal } from './components/SingleDiscountModal'
import { useCostPerMinute } from './components/use-cost-per-minute'
import { useClinicSupplies } from './components/use-recipe-supplies'

type OpenDialog =
  | { kind: 'create' | 'categories' | 'discount-all' }
  | { kind: 'edit' | 'recipe' | 'discount' | 'archive' | 'delete'; service: Service }

export default function ServicesPage() {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const backToSetup = useSetupStep()
  const clinicId = useScreenClinic()?.id
  const { allowed, loading: loadingPermissions } = useAccess()
  const canCreate = allowed('services.create')
  const canEdit = allowed('services.edit')
  const canSetPrices = allowed('services.set_prices')
  // While the permissions are read the buttons keep their place, so the list does not jump
  const showCreate = loadingPermissions || canCreate
  const showEdit = loadingPermissions || canEdit
  const canCompleteCosts = allowed('settings.edit') || allowed('fixed_costs.create')

  const {
    services, loading, loadFailed, fetchServices, createService, updateService, deleteService,
    applyDiscount, applyDiscountToAll,
  } = useServices({ clinicId })
  const clinicSupplies = useClinicSupplies(clinicId, canCreate || canEdit)
  const {
    categories, error: categoriesError, refresh: readCategories, createCategory, updateCategory, deleteCategory,
  } = useCategories('services')
  const costPerMinuteCents = useCostPerMinute({ services, loading, clinicId, enabled: canCreate })

  const [showArchived, setShowArchived] = useState(false)
  const { active, archived, families } = useMemo(() => {
    const names = new Map<string, string>()
    const active: Service[] = []
    const archived: Service[] = []
    for (const service of services) {
      const list = service.is_active === false ? archived : active
      list.push(service)
      const family = normalizeFamilyName(service.family_name)
      const key = familyKey(family)
      if (family && key && !names.has(key)) names.set(key, family)
    }
    return { active, archived, families: Array.from(names.values()).sort((a, b) => a.localeCompare(b)) }
  }, [services])
  const visible = showArchived ? archived : active
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [changingStatus, setChangingStatus] = useState(false)
  // A slow save may end when another window is already open, and that one stays
  const close = () => setDialog((open) => (open === dialog ? null : open))
  const selected = dialog && 'service' in dialog ? dialog.service : null

  const restoring = selected?.is_active === false
  const changeStatus = async () => {
    if (!selected || !canEdit) return
    setChangingStatus(true)
    try {
      if (await updateService(selected, { is_active: restoring })) close()
    } finally {
      setChangingStatus(false)
    }
  }

  const save = async (payload: Record<string, unknown>, newId?: string) => {
    const saved = selected ? await updateService(selected, payload) : await createService({ ...payload, id: newId })
    if (saved) {
      if (!selected) setShowArchived(false)
      backToSetup()
    }
    return saved
  }

  const confirmDelete = async () => {
    if (!selected) return
    setDeleting(true)
    await deleteService(selected)
    setDeleting(false)
    close()
  }

  // A category that is renamed or deleted also changes the services that use it
  const reloadAfter = async (change: Promise<boolean>) => {
    const changed = await change
    if (changed) fetchServices()
    return changed
  }

  // The setup asks for the recipe of one service
  useEffect(() => {
    if (!canEdit || services.length === 0) return
    try {
      const service = services.find(({ id }) => id === sessionStorage.getItem('auto_open_recipe_wizard_serviceId'))
      if (!service) return
      sessionStorage.removeItem('auto_open_recipe_wizard_serviceId')
      setDialog({ kind: 'recipe', service })
    } catch {}
  }, [canEdit, services])

  // The gate shows nothing while it reads the permissions, so it only comes in when they are missing
  if (!loadingPermissions && !allowed('services.view')) {
    return (
      <AppLayout>
        <div className="container mx-auto p-6 max-w-7xl">
          <PermissionGate permission="services.view" fallbackType="message">{null}</PermissionGate>
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      {/* The room at the end keeps the last row free of the round button of the assistant, as phones already do */}
      <div className="container mx-auto p-6 max-w-7xl space-y-6" data-testid="services-page">
        <PageHeader
          title={t('title')}
          subtitle={t('subtitle')}
          actions={
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:justify-end gap-2 w-full sm:w-auto sm:max-w-sm md:max-w-md xl:max-w-none">
              {showEdit && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => setDialog({ kind: 'categories' })}
                    className="w-full sm:w-auto h-11"
                    disabled={!canEdit}
                  >
                    {t('manage_categories')}
                  </Button>
                  {(loadingPermissions || canSetPrices) && (
                    <Button
                      variant="outline"
                      onClick={() => setDialog({ kind: 'discount-all' })}
                      className="w-full sm:w-auto h-11"
                      disabled={!canEdit || active.length === 0}
                    >
                      <Percent className="h-4 w-4 mr-2" />
                      {t('apply_bulk_discount')}
                    </Button>
                  )}
                </>
              )}
              {showCreate && (
                <Button
                  onClick={() => setDialog({ kind: 'create' })}
                  disabled={!canCreate}
                  className="w-full sm:w-auto h-11"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  {t('add_service')}
                </Button>
              )}
            </div>
          }
        />

        {costPerMinuteCents === 0 && services.length > 0 && !loadingPermissions && (
          <MissingTimeNotice canComplete={canCompleteCosts} />
        )}

        {!loading && !loadFailed && services.length > 0 && (
          <div className="inline-flex rounded-lg bg-muted p-1 gap-1">
            <Button
              variant={showArchived ? 'ghost' : 'secondary'}
              aria-pressed={!showArchived}
              onClick={() => setShowArchived(false)}
              className="h-11 px-3 aria-pressed:bg-background aria-pressed:shadow-sm"
            >
              {t('active')} <span className="ml-2 text-muted-foreground">{active.length}</span>
            </Button>
            <Button
              variant={showArchived ? 'secondary' : 'ghost'}
              aria-pressed={showArchived}
              onClick={() => setShowArchived(true)}
              className="h-11 px-3 aria-pressed:bg-background aria-pressed:shadow-sm"
            >
              <Archive className="mr-2 h-4 w-4" />
              {t('archived')} <span className="ml-2 text-muted-foreground">{archived.length}</span>
            </Button>
          </div>
        )}

        {loadFailed ? (
          <LoadFailed title={t('errors.load')} onRetry={fetchServices} />
        ) : !loading && services.length > 0 && visible.length === 0 ? (
          <p role="status" className="rounded-xl border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
            {showArchived ? t('noArchived') : t('noActive')}
          </p>
        ) : (
          <ServicesTable
            services={visible}
            loading={loading}
            categories={categories as any}
            canEdit={canEdit}
            canSetPrices={canSetPrices}
            canDelete={allowed('services.delete')}
            onManageSupplies={(service) => setDialog({ kind: 'recipe', service })}
            onEdit={(service) => setDialog({ kind: 'edit', service })}
            onToggleArchive={(service) => setDialog({ kind: 'archive', service })}
            onDelete={(service) => setDialog({ kind: 'delete', service })}
            onApplyDiscount={(service) => setDialog({ kind: 'discount', service })}
          />
        )}

        {(dialog?.kind === 'create' || dialog?.kind === 'edit') && (
          <ServiceEditorModal
            service={selected}
            families={families}
            clinicSupplies={clinicSupplies}
            categories={categories as any}
            costPerMinuteCents={costPerMinuteCents}
            canSetPrices={canSetPrices}
            canCompleteCosts={canCompleteCosts}
            onClose={close}
            onSave={save}
          />
        )}

        {dialog?.kind === 'recipe' && (
          <RecipeModal service={dialog.service} clinicSupplies={clinicSupplies} onClose={close} onSave={save} />
        )}

        <CategoryModal
          open={dialog?.kind === 'categories'}
          onOpenChange={(open) => !open && close()}
          categories={categories as any}
          loadFailed={Boolean(categoriesError) && categories.length === 0}
          onRetry={readCategories}
          onCreateCategory={createCategory}
          onUpdateCategory={(id, name) => reloadAfter(updateCategory(id, name))}
          onDeleteCategory={(id) => reloadAfter(deleteCategory(id))}
        />

        <BulkDiscountModal
          open={dialog?.kind === 'discount-all'}
          onOpenChange={(open) => !open && close()}
          services={active}
          onApply={(discount) => applyDiscountToAll(active, discount)}
        />

        <SingleDiscountModal
          open={dialog?.kind === 'discount'}
          onOpenChange={(open) => !open && close()}
          service={selected}
          onApply={(discount) => applyDiscount(selected as Service, discount)}
        />

        {dialog?.kind === 'archive' && (
          <ConfirmDialog
            open
            onOpenChange={(open) => !open && !changingStatus && close()}
            title={dialog.service.name}
            description={restoring ? t('restoreHint', { name: dialog.service.name }) : t('archiveHint', { name: dialog.service.name })}
            confirmText={restoring ? t('restore') : t('archive')}
            icon={restoring ? <ArchiveRestore className="h-5 w-5" /> : <Archive className="h-5 w-5" />}
            loading={changingStatus}
            onConfirm={changeStatus}
          />
        )}

        <ConfirmDialog
          open={dialog?.kind === 'delete'}
          onOpenChange={(open) => !open && close()}
          title={t('delete_service')}
          description={t('delete_service_confirm', { name: selected?.name ?? '' })}
          confirmText={tCommon('delete')}
          cancelText={tCommon('cancel')}
          loading={deleting}
          onConfirm={confirmDelete}
          variant="destructive"
        />
      </div>
    </AppLayout>
  )
}
