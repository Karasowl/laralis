'use client'

import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Calculator, Plus, Receipt, TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import { useItemDialog } from '@/app/assets/use-item-dialog'
import { useSetupStep } from '@/app/assets/use-setup-step'
import { ManageCategories } from '@/app/services/components/ManageCategories'
import { PermissionGate } from '@/components/auth/PermissionGate'
import { AppLayout } from '@/components/layouts/AppLayout'
import { LoadFailed } from '@/components/pricing/LoadFailed'
import { useAccess } from '@/components/pricing/use-access'
import { useScreenClinic } from '@/components/pricing/use-screen-clinic'
import { ActionDropdown, createDeleteAction, createEditAction } from '@/components/ui/ActionDropdown'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DataTable } from '@/components/ui/DataTable'
import { NoteLink } from '@/components/ui/note-link'
import { PageHeader } from '@/components/ui/PageHeader'
import { SummaryCards } from '@/components/ui/summary-cards'
import { useCategories } from '@/hooks/use-categories'
import { useFixedCosts, type FixedCost, type FixedCostChanges } from '@/hooks/use-fixed-costs'
import { paymentOf } from '@/lib/calc/fixed-costs'
import { getCategoryDisplayName } from '@/lib/format'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { categoryNamer } from './category-breakdown'
import { CategoryBreakdownCard } from './components/CategoryBreakdownCard'
import { FixedCostFormModal } from './components/FixedCostFormModal'

const NO_VALUE = '-'

export default function FixedCostsPage() {
  const t = useTranslations()
  const tSetup = useTranslations('setupWizard')
  const router = useRouter()
  const { allowed, loading: permissionsLoading } = useAccess()
  const canCreate = allowed('fixed_costs.create')
  const canEdit = allowed('fixed_costs.edit')
  const canDelete = allowed('fixed_costs.delete')
  const {
    fixedCosts,
    loading,
    failed,
    summary,
    createFixedCost,
    updateFixedCost,
    deleteFixedCost,
    retry,
  } = useFixedCosts({ clinicId: useScreenClinic()?.id, withAssets: true })

  const formDialog = useItemDialog<FixedCost>()
  const deleteDialog = useItemDialog<FixedCost>()
  const backToSetup = useSetupStep()

  const handleSave = async (changes: Partial<FixedCostChanges>, newId?: string) => {
    if (formDialog.item) return updateFixedCost(formDialog.item, changes)

    const saved = await createFixedCost(changes, newId)
    if (saved && backToSetup()) toast.success(tSetup('toasts.finishSuccess'))
    return saved
  }

  const showAmount = (cents: number | null) =>
    cents !== null ? formatCurrency(cents) : loading ? t('common.loading') : NO_VALUE
  const { categories } = useCategories('fixed_costs')
  const nameOf = categoryNamer(categories, useLocale(), (code) => getCategoryDisplayName(code, t))
  // The table sorts by what each row holds, so the row needs the name that the person reads
  const rows = fixedCosts.map((cost) => ({ ...cost, category_name: nameOf(cost.category) }))
  const categoryColumn = {
    key: 'category_name',
    label: t('fixedCosts.category'),
    render: (name: string) => (
      <Badge variant="outline" className="max-w-[7rem] xl:max-w-[9rem]" title={name}>
        <span className="truncate">{name}</span>
      </Badge>
    ),
  }
  const mobileColumns = [
    {
      key: 'concept',
      label: t('fixedCosts.concept'),
      render: (_value: unknown, cost: FixedCost) => (
        // It fills its column but asks for little width, so a long name does not push the actions away
        <div className="font-medium break-words md:w-[4.5rem] md:min-w-full xl:w-40">{cost.concept}</div>
      ),
    },
    {
      key: 'amount_cents',
      label: t('fixedCosts.perMonth'),
      render: (_value: unknown, cost: FixedCost) => {
        const { frequency, payment_cents } = paymentOf(cost)
        return (
          <div className="text-right">
            <div className="font-semibold">{formatCurrency(cost.amount_cents)}</div>
            {frequency !== 'monthly' && (
              // What the person typed, otherwise the amount of a year seems to have been saved wrong
              <div className="text-xs text-muted-foreground">
                {t(`fixedCosts.paid.${frequency}`, { amount: formatCurrency(payment_cents) })}
              </div>
            )}
          </div>
        )
      },
    },
    ...(canEdit || canDelete
      ? [{
          key: 'actions',
          label: t('common.actions'),
          sortable: false,
          render: (_value: unknown, cost: FixedCost) => {
            const actions = [
              ...(canEdit ? [createEditAction(() => formDialog.show(cost), t('common.edit'))] : []),
              ...(canDelete ? [createDeleteAction(() => deleteDialog.show(cost), t('common.delete'))] : []),
            ]
            return (
              // On a phone the button needs 44 px to be easy to touch
              <div className="[&>button]:h-11 [&>button]:w-11 md:[&>button]:h-8 md:[&>button]:w-8">
                <ActionDropdown actions={actions} triggerLabel={`${t('common.actions')}: ${cost.concept}`} />
              </div>
            )
          },
        }]
      : []),
  ]
  const columns = [categoryColumn, ...mobileColumns]

  // The gate shows nothing while it reads the permissions, so it only comes in when they are missing
  if (!permissionsLoading && !allowed('fixed_costs.view')) {
    return (
      <AppLayout>
        <div className="container mx-auto p-6 max-w-7xl">
          <PermissionGate permission="fixed_costs.view" fallbackType="message">{null}</PermissionGate>
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="container mx-auto p-6 max-w-7xl space-y-6">
        <PageHeader
          title={t('fixedCosts.title')}
          subtitle={t('fixedCosts.subtitle')}
          actions={
            // The buttons keep their place while the permissions are read, so the page does not jump
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
              {(permissionsLoading || canEdit) && (
                <ManageCategories type="fixed_costs" disabled={!canEdit} onMoved={retry} />
              )}
              {(permissionsLoading || canCreate) && (
                <Button onClick={() => formDialog.show(null)} disabled={!canCreate} className="w-full sm:w-auto">
                  <Plus className="h-4 w-4 mr-2" />
                  {t('fixedCosts.addCost')}
                </Button>
              )}
            </div>
          }
        >
          <p className="text-sm text-muted-foreground">
            {t('fixedCosts.notPayments')}
            {allowed('expenses.view') && <> <NoteLink href="/expenses">{t('fixedCosts.goToExpenses')}</NoteLink></>}
          </p>
        </PageHeader>

        <SummaryCards
          cards={[
            {
              label: t('fixedCosts.summary.totalMonthly'),
              value: showAmount(summary.totalCents),
              subtitle: t('fixedCosts.summary.includingDepreciation'),
              icon: Receipt,
              color: 'primary'
            },
            {
              label: t('fixedCosts.summary.manualCosts'),
              value: showAmount(summary.manualCents),
              subtitle: summary.manualCents === null
                ? undefined
                : t('fixedCosts.summary.conceptsCount', { count: summary.manualCount }),
              icon: Calculator,
              color: 'success'
            },
            {
              label: t('fixedCosts.summary.depreciation'),
              value: showAmount(summary.depreciationCents),
              subtitle: t(summary.depreciationFailed ? 'fixedCosts.summary.unavailable' : 'fixedCosts.summary.fromAssets'),
              icon: TrendingUp,
              color: 'info',
              onClick: allowed('assets.view') ? () => router.push('/assets') : undefined,
            },
          ]}
          columns={3}
        />

        {failed ? (
          <LoadFailed title={t('fixedCosts.loadFailed')} onRetry={retry} />
        ) : (
          <div className="flex flex-col lg:grid lg:grid-cols-3 gap-4 lg:gap-6">
            {/* When there is nothing to divide, the list takes the place of the card */}
            <div className={cn('order-2 lg:order-1', summary.totalCents === 0 ? 'lg:col-span-3' : 'lg:col-span-2')}>
              <DataTable
                columns={columns}
                mobileColumns={mobileColumns}
                data={rows}
                loading={loading}
                showCount
                countLabel={t('fixedCosts.countLabel', { count: fixedCosts.length })}
                emptyState={{
                  icon: Calculator,
                  title: t('fixedCosts.noFixedCosts'),
                  description: t('fixedCosts.noFixedCostsDescription')
                }}
              />
            </div>

            <div className="order-1 lg:order-2 empty:hidden">
              {summary.manualCents !== null && (
                <CategoryBreakdownCard costs={fixedCosts} depreciationCents={summary.depreciationCents} nameOf={nameOf} />
              )}
            </div>
          </div>
        )}

        <FixedCostFormModal
          open={formDialog.open}
          cost={formDialog.item}
          nameOf={nameOf}
          onClose={formDialog.hide}
          onSave={handleSave}
        />

        <ConfirmDialog
          open={deleteDialog.open}
          onOpenChange={(open) => { if (!open) deleteDialog.hide() }}
          title={t('fixedCosts.delete')}
          description={t('fixedCosts.deleteNamed', { concept: deleteDialog.item?.concept ?? '' })}
          confirmText={t('common.delete')}
          cancelText={t('common.cancel')}
          variant="destructive"
          onConfirm={deleteDialog.confirm(deleteFixedCost)}
        />
      </div>
    </AppLayout>
  )
}
