'use client'

import { useMemo, useState, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Receipt, Info } from 'lucide-react'

import { isInStock } from '@/app/api/expenses/expense-filters'
import { expenseTotals } from '@/app/api/expenses/expense-totals'
import { changedValues } from '@/app/assets/changed-values'
import { useDialogSave } from '@/app/assets/use-dialog-save'
import { useItemDialog } from '@/app/assets/use-item-dialog'
import { FocusedContent } from '@/app/services/components/FocusedContent'
import { matchesSearch } from '@/app/services/components/matches-search'
import { CALM_MESSAGES } from '@/app/treatments/components/window-helpers'
import { OutsideWorkNotice } from '@/components/expenses/OutsideWorkNotice'
import { AppLayout } from '@/components/layouts/AppLayout'
import { PermissionGate } from '@/components/auth/PermissionGate'
import { LoadFailed } from '@/components/pricing/LoadFailed'
import { LoadFailedLine } from '@/components/pricing/LoadFailedLine'
import { useAccess } from '@/components/pricing/use-access'
import { PageHeader } from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { FormModal } from '@/components/ui/form-modal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DataTable } from '@/components/ui/DataTable'
import { Skeleton } from '@/components/ui/skeleton'
import { useExpenses } from '@/hooks/use-expenses'
import { expenseFormSchema, type ExpenseFormData, type ExpenseWithRelations } from '@/lib/types/expenses'

import {
  ExpenseForm,
  ExpenseSmartFilters,
  ExpenseSummary,
  ExpenseAlertsCard,
  ExpenseCharts,
  useArrival,
  useExpenseColumns,
  useExpenseOptions,
  getDefaultFormValues,
  mapExpenseToFormValues,
  storedFormValues,
} from './components'

export default function ExpensesPage() {
  const t = useTranslations('expenses')
  const tCommon = useTranslations('common')
  // The panel sends here with its own dates
  const address = useSearchParams()
  const initialFilters = { start_date: address?.get('from') || undefined, end_date: address?.get('to') || undefined }

  const {
    expenses,
    filters,
    stats,
    alerts,
    listLoading,
    listFailed,
    statsLoading,
    statsFailed,
    alertsLoading,
    alertsFailed,
    outdated,
    isSubmitting,
    createExpense,
    updateExpense,
    deleteExpense,
    setFilters,
    refresh,
    clinicId,
  } = useExpenses({ initialFilters })
  const { allowed, loading: permissionsLoading } = useAccess()
  const canCreate = allowed('expenses.create')
  const canEdit = allowed('expenses.edit')
  const canDelete = allowed('expenses.delete')

  // Get all options from hook
  const {
    categoryOptions,
    subcategoriesToFilter,
    getSubcategoriesForCategory,
    supplyOptions,
    campaignOptions,
    fixedCostOptions,
    failedLists,
  } = useExpenseOptions({ clinicId })

  const [createOpen, setCreateOpen] = useState(false)
  const editDialog = useItemDialog<ExpenseWithRelations>()
  const deleteDialog = useItemDialog<ExpenseWithRelations>()
  const [search, setSearch] = useState('')

  const createForm = useForm<ExpenseFormData>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: getDefaultFormValues(),
    ...CALM_MESSAGES,
  })

  const editForm = useForm<ExpenseFormData>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: getDefaultFormValues(),
    ...CALM_MESSAGES,
  })

  // Each form takes its values when it opens. Cleaning them on closing would show an empty form on the way out
  const openCreateModal = useCallback(() => {
    if (!canCreate) return
    const values = getDefaultFormValues()
    // The clinic may have renamed or removed the default category
    const loaded = categoryOptions.length > 1
    if (loaded && !categoryOptions.some((option) => option.value === values.category)) values.category = ''
    createForm.reset(values)
    setCreateOpen(true)
  }, [createForm, canCreate, categoryOptions])

  const showEdit = editDialog.show
  const openEditModal = useCallback((expense: ExpenseWithRelations) => {
    if (!canEdit) return
    editForm.reset(mapExpenseToFormValues(expense))
    showEdit(expense)
  }, [editForm, canEdit, showEdit])

  const confirmArrival = useArrival(clinicId, refresh)

  // Use columns hook
  const { columns, mobileColumns, getCategoryLabel, getSubcategoryLabel, getExpenseName } = useExpenseColumns({
    onEdit: openEditModal,
    onDelete: deleteDialog.show,
    onArrived: confirmArrival,
    canEdit,
    canDelete,
  })

  const shownExpenses = useMemo(() => expenses.filter((expense) => matchesSearch(
    search,
    expense.description,
    expense.vendor,
    getCategoryLabel(expense.category),
    expense.subcategory && getSubcategoryLabel(expense.subcategory)
  )), [expenses, search, getCategoryLabel, getSubcategoryLabel])
  const isSearching = Boolean(search.trim())
  const isNarrowed = isSearching || Object.keys(filters).length > 0
  // The dates change the plan too, but nothing else does
  const { start_date, end_date, ...otherFilters } = filters
  const isPartial = isSearching || Object.keys(otherFilters).length > 0
  // The server knows the filters but not the search, which only happens here
  const charts = useMemo(
    () => (stats && isSearching ? expenseTotals(shownExpenses) : stats),
    [stats, isSearching, shownExpenses]
  )

  const deleteDescription = (expense: ExpenseWithRelations) => [
    t('modals.delete.description', { description: getExpenseName(expense) }),
    expense.is_recurring && t('modals.delete.recurringNote'),
    isInStock(expense) && t('modals.delete.stockNote'),
    expense.asset && t('modals.delete.assetNote', { name: expense.asset.name }),
  ].filter(Boolean).join(' ')

  const saveNew = useDialogSave(createOpen, createExpense, () => setCreateOpen(false))
  const handleCreateSubmit = createForm.handleSubmit(async (values) => {
    if (canCreate) await saveNew(values)
  })

  const saveEdit = useDialogSave(
    editDialog.open,
    async (changes: Partial<ExpenseFormData>) => (editDialog.item ? updateExpense(editDialog.item.id, changes) : false),
    editDialog.hide
  )
  const handleEditSubmit = editForm.handleSubmit(async (values) => {
    if (canEdit) await saveEdit(changedValues(values, storedFormValues(editDialog.item), editForm.getValues()))
  })

  // The gate shows nothing while it reads the permissions, so it only comes in when they are missing
  if (!permissionsLoading && !allowed('expenses.view')) {
    return (
      <AppLayout>
        <div className="container mx-auto max-w-7xl px-4 py-6">
          <PermissionGate permission="expenses.view" fallbackType="message">{null}</PermissionGate>
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="container mx-auto max-w-7xl space-y-6 px-4 py-6">
        <PageHeader
          title={t('title')}
          subtitle={t('subtitle')}
          actions={
            // The button keeps its place while the permissions are read, so the page does not jump
            permissionsLoading || canCreate ? (
              <Button onClick={openCreateModal} disabled={!canCreate} className="gap-2">
                <Plus className="h-4 w-4" />
                {t('actions.new')}
              </Button>
            ) : undefined
          }
        />

        <Alert className="bg-primary/10 border-primary/30 text-blue-700 dark:text-blue-300">
          <Info className="h-5 w-5" />
          <AlertTitle className="leading-snug">{t('summary.expenseGuidanceTitle')}</AlertTitle>
          <AlertDescription>{t('summary.expenseGuidanceDescription')}</AlertDescription>
        </Alert>

        <ExpenseSummary
          expenses={shownExpenses}
          listLoading={listLoading}
          listFailed={listFailed}
          stats={stats}
          statsLoading={statsLoading}
          dates={{ start_date, end_date }}
          isPartial={isPartial}
          canSeeFixedCosts={allowed('fixed_costs.view')}
        />

        {!permissionsLoading && (
          <OutsideWorkNotice
            clinicId={clinicId ?? undefined}
            dates={{ from: start_date, to: end_date }}
            canCreate={canCreate}
            startsOpen={address?.get('pending') === 'outside'}
            onSaved={refresh}
          />
        )}

        <ExpenseSmartFilters
          filters={filters}
          setFilters={setFilters}
          categoryOptions={categoryOptions}
          subcategoriesOf={subcategoriesToFilter}
          onRetryCategories={failedLists.categories}
        />

        {outdated && <LoadFailedLine title={t('messages.outdated')} onRetry={refresh} />}

        {/* Where the money goes comes before the list, which can take many pages */}
        {charts && charts.by_category.length > 0 && (
          <ExpenseCharts
            categoryBreakdown={charts.by_category}
            monthlyBreakdown={charts.by_month}
            getCategoryLabel={getCategoryLabel}
            t={t}
          />
        )}
        {statsLoading && <Skeleton className="h-64 w-full rounded-xl" />}
        {!permissionsLoading && !listFailed && (statsFailed || alertsFailed) && (
          <LoadFailed title={t('messages.chartsLoadError')} onRetry={refresh} />
        )}

        {/* The server also refuses who has no access, and that is only known once the permissions arrive */}
        {listFailed && !permissionsLoading ? (
          <LoadFailed title={t('messages.loadError')} onRetry={refresh} />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Receipt className="h-5 w-5" />
                {t('table.title')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable<ExpenseWithRelations>
                data={shownExpenses}
                columns={columns}
                mobileColumns={mobileColumns}
                loading={listLoading || listFailed}
                onSearch={setSearch}
                searchPlaceholder={t('table.searchPlaceholder')}
                showCount={true}
                countLabel={t('table.countLabel', { count: shownExpenses.length })}
                emptyState={{
                  icon: Receipt,
                  title: isNarrowed ? t('table.noMatchTitle') : t('table.emptyTitle'),
                  description: isNarrowed ? t('table.noMatchDescription') : t('table.emptyDescription'),
                }}
              />
            </CardContent>
          </Card>
        )}

        {alerts && <ExpenseAlertsCard alerts={alerts} canSeeSupplies={allowed('supplies.view')} t={t} />}
        {alertsLoading && <Skeleton className="h-64 w-full rounded-xl" />}

        {canCreate && (
          <FormModal
            open={createOpen}
            onOpenChange={setCreateOpen}
            title={t('form.createTitle')}
            description={t('form.createDescription')}
            submitLabel={t('form.submit.create')}
            cancelLabel={tCommon('cancel')}
            onSubmit={handleCreateSubmit}
            isSubmitting={isSubmitting}
            // The default grid cuts the buttons when the form is taller than the screen
            className="flex flex-col"
          >
            <FocusedContent>
              <ExpenseForm
                form={createForm}
                t={t}
                categoryOptions={categoryOptions.slice(1)}
                getSubcategoriesForCategory={getSubcategoriesForCategory}
                supplyOptions={supplyOptions}
                campaignOptions={campaignOptions}
                fixedCostOptions={fixedCostOptions}
                failedLists={failedLists}
              />
            </FocusedContent>
          </FormModal>
        )}

        {canEdit && (
          <FormModal
            open={editDialog.open}
            onOpenChange={(open) => { if (!open) editDialog.hide() }}
            title={t('form.editTitle')}
            description={t('form.editDescription')}
            submitLabel={t('form.submit.update')}
            cancelLabel={tCommon('cancel')}
            onSubmit={handleEditSubmit}
            isSubmitting={isSubmitting}
            className="flex flex-col"
          >
            <FocusedContent>
              <ExpenseForm
                form={editForm}
                t={t}
                expense={editDialog.item}
                categoryOptions={categoryOptions.slice(1)}
                getSubcategoriesForCategory={getSubcategoriesForCategory}
                supplyOptions={supplyOptions}
                campaignOptions={campaignOptions}
                fixedCostOptions={fixedCostOptions}
                failedLists={failedLists}
              />
            </FocusedContent>
          </FormModal>
        )}

        {canDelete && (
          <ConfirmDialog
            open={deleteDialog.open}
            onOpenChange={(open) => { if (!open) deleteDialog.hide() }}
            title={t('modals.delete.title')}
            description={deleteDialog.item ? deleteDescription(deleteDialog.item) : undefined}
            onConfirm={deleteDialog.confirm((expense) => deleteExpense(expense.id))}
            confirmText={tCommon('delete')}
            cancelText={tCommon('cancel')}
            variant="destructive"
          />
        )}
      </div>
    </AppLayout>
  )
}
