'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Percent, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { PermissionGate } from '@/components/auth/PermissionGate'
import { AppLayout } from '@/components/layouts/AppLayout'
import { LoadFailed } from '@/components/pricing/LoadFailed'
import { useAccess } from '@/components/pricing/use-access'
import { useScreenClinic } from '@/components/pricing/use-screen-clinic'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { PageHeader } from '@/components/ui/PageHeader'
import { useWorkspace } from '@/contexts/workspace-context'
import { useCategories } from '@/hooks/use-categories'
import { useServices, type Service } from '@/hooks/use-services'
import { useRequirementsGuard } from '@/lib/requirements/useGuard'
import { BulkDiscountModal } from './components/BulkDiscountModal'
import { CategoryModal } from './components/CategoryModal'
import { RecipeModal } from './components/RecipeModal'
import { ServiceEditorModal } from './components/ServiceEditorModal'
import { ServicesTable } from './components/ServicesTable'
import { SingleDiscountModal } from './components/SingleDiscountModal'
import { useCostPerMinute } from './components/use-cost-per-minute'
import { useClinicSupplies } from './components/use-recipe-supplies'

type OpenDialog =
  | { kind: 'create' | 'categories' | 'discount-all' }
  | { kind: 'edit' | 'recipe' | 'discount' | 'delete'; service: Service }

export default function ServicesPage() {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const { workspace } = useWorkspace()
  const clinicId = useScreenClinic()?.id
  const { allowed, loading: loadingPermissions } = useAccess()
  const canCreate = allowed('services.create')
  const canEdit = allowed('services.edit')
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
  const { ensureReady, checking } = useRequirementsGuard(() => ({ clinicId: clinicId as string }))

  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  const [deleting, setDeleting] = useState(false)
  // A slow save may end when another window is already open, and that one stays
  const close = () => setDialog((open) => (open === dialog ? null : open))
  const selected = dialog && 'service' in dialog ? dialog.service : null

  const openCreate = async () => {
    if (checking) return
    // A service is made of supplies, so the first ones have to exist. While that is not known, the window opens and says why
    const unknown = clinicSupplies.loading || clinicSupplies.loadFailed
    if (unknown || clinicSupplies.supplies.length > 0 || (await ensureReady('create_service')).allowed) setDialog({ kind: 'create' })
    else toast.info(t('please_import_supplies'))
  }

  // Whoever is still setting up the clinic goes back to the steps
  const returnToSetup = () => {
    let fromSetup = false
    try {
      localStorage.setItem('setup_service_recipe_done', 'true')
      fromSetup = sessionStorage.getItem('return_to_setup') === '1'
      sessionStorage.removeItem('return_to_setup')
    } catch {}
    const setupDone = workspace?.onboarding_completed ?? !fromSetup
    if (!setupDone) router.push('/setup')
  }

  const save = async (payload: Record<string, unknown>, newId?: string) => {
    const saved = selected ? await updateService(selected, payload) : await createService({ ...payload, id: newId })
    if (saved) returnToSetup()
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
      <div className="container mx-auto p-6 sm:pb-24 max-w-7xl space-y-6" data-testid="services-page">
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
                  <Button
                    variant="outline"
                    onClick={() => setDialog({ kind: 'discount-all' })}
                    className="w-full sm:w-auto h-11"
                    disabled={!canEdit || services.length === 0}
                  >
                    <Percent className="h-4 w-4 mr-2" />
                    {t('apply_bulk_discount')}
                  </Button>
                </>
              )}
              {showCreate && (
                <Button
                  onClick={openCreate}
                  disabled={!canCreate}
                  // Not disabled while it checks, because it would lose the keyboard
                  aria-disabled={checking}
                  className="w-full sm:w-auto h-11 aria-disabled:opacity-50"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  {t('add_service')}
                </Button>
              )}
            </div>
          }
        />

        {costPerMinuteCents === 0 && services.length > 0 && !loadingPermissions && (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            {t(canCompleteCosts ? 'time_settings_warning' : 'time_settings_warning_view_only')}
          </p>
        )}

        {loadFailed ? (
          <LoadFailed title={t('errors.load')} onRetry={fetchServices} />
        ) : (
          <ServicesTable
            services={services}
            loading={loading}
            categories={categories as any}
            canEdit={canEdit}
            canDelete={allowed('services.delete')}
            onManageSupplies={(service) => setDialog({ kind: 'recipe', service })}
            onEdit={(service) => setDialog({ kind: 'edit', service })}
            onDelete={(service) => setDialog({ kind: 'delete', service })}
            onApplyDiscount={(service) => setDialog({ kind: 'discount', service })}
          />
        )}

        {(dialog?.kind === 'create' || dialog?.kind === 'edit') && (
          <ServiceEditorModal
            service={selected}
            clinicSupplies={clinicSupplies}
            categories={categories as any}
            costPerMinuteCents={costPerMinuteCents}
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
          services={services}
          onApply={(discount) => applyDiscountToAll(services, discount)}
        />

        <SingleDiscountModal
          open={dialog?.kind === 'discount'}
          onOpenChange={(open) => !open && close()}
          service={selected}
          onApply={(discount) => applyDiscount(selected as Service, discount)}
        />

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
