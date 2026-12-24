'use client'

import { useMemo, useState, useCallback } from 'react'
import { useTranslations } from 'next-intl'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Receipt, Info } from 'lucide-react'

import { useDialogSave } from '@/app/assets/use-dialog-save'
import { FocusedContent } from '@/app/services/components/FocusedContent'
import { matchesSearch } from '@/app/services/components/matches-search'
import { AppLayout } from '@/components/layouts/AppLayout'
import { PermissionGate } from '@/components/auth/PermissionGate'
import { LoadFailed } from '@/components/pricing/LoadFailed'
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
  useExpenseColumns,
  useExpenseOptions,
  getDefaultFormValues,
  mapExpenseToFormValues,
} from './components'

export default function ExpensesPage() {
  const t = useTranslations('expenses')
  const tCommon = useTranslations('common')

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
    isSubmitting,
    createExpense,
    updateExpense,
    deleteExpense,
    setFilters,
    refresh,
    clinicId,
  } = useExpenses()
  const { allowed, loading: permissionsLoading } = useAccess()
  const canCreate = allowed('expenses.create')
  const canEdit = allowed('expenses.edit')
  const canDelete = allowed('expenses.delete')

  // Get all options from hook
  const {
    categoryOptions,
    subcategoryOptions,
    getSubcategoriesForCategory,
    supplyOptions,
    campaignOptions,
    fixedCostOptions,
  } = useExpenseOptions({ clinicId })

  const [createOpen, setCreateOpen] = useState(false)
  const [editExpense, setEditExpense] = useState<ExpenseWithRelations | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ExpenseWithRelations | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [search, setSearch] = useState('')

  const createForm = useForm<ExpenseFormData>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: getDefaultFormValues(),
    mode: 'onBlur',
  })

  const editForm = useForm<ExpenseFormData>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: getDefaultFormValues(),
    mode: 'onBlur',
  })

  // Modal handlers
  const openCreateModal = useCallback(() => {
    if (!canCreate) return
    const values = getDefaultFormValues()
    // The clinic may have renamed or removed the default category
    const loaded = categoryOptions.length > 1
    if (loaded && !categoryOptions.some((option) => option.value === values.category)) values.category = ''
    createForm.reset(values)
    setCreateOpen(true)
  }, [createForm, canCreate, categoryOptions])

  const closeCreateModal = useCallback(() => {
    setCreateOpen(false)
    createForm.reset(getDefaultFormValues())
  }, [createForm])

  const openEditModal = useCallback((expense: ExpenseWithRelations) => {
    if (!canEdit) return
    setEditExpense(expense)
    editForm.reset(mapExpenseToFormValues(expense))
  }, [editForm, canEdit])

  const closeEditModal = useCallback(() => {
    setEditExpense(null)
    editForm.reset(mapExpenseToFormValues(undefined))
  }, [editForm])

  // Use columns hook
  const { columns, mobileColumns, getCategoryLabel, getSubcategoryLabel } = useExpenseColumns({
    onEdit: openEditModal,
    onDelete: setDeleteTarget,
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
  const isNarrowed = Boolean(search.trim()) || Object.keys(filters).length > 0

  const deleteDescription = (expense: ExpenseWithRelations) => [
    t('modals.delete.description', {
      description: expense.description || expense.vendor || getCategoryLabel(expense.category),
    }),
    expense.is_recurring && t('modals.delete.recurringNote'),
    // The ones that the daily job creates keep the supply but never added it to the stock
    expense.related_supply_id && expense.quantity && expense.auto_processed && t('modals.delete.stockNote'),
  ].filter(Boolean).join(' ')

  const deleteExpenseConfirmed = async () => {
    if (!canDelete) return
    if (!deleteTarget) return
    setDeleteLoading(true)
    const success = await deleteExpense(deleteTarget.id)
    // With a slow connection the person may already be deciding about another one
    if (success) setDeleteTarget((current) => (current?.id === deleteTarget.id ? null : current))
    setDeleteLoading(false)
  }

  const saveNew = useDialogSave(createOpen, createExpense, closeCreateModal)
  const handleCreateSubmit = createForm.handleSubmit(async (values) => {
    if (canCreate) await saveNew(values)
  })

  const saveEdit = useDialogSave(
    Boolean(editExpense),
    async (values: ExpenseFormData) => (editExpense ? updateExpense(editExpense.id, values) : false),
    closeEditModal
  )
  const handleEditSubmit = editForm.handleSubmit(async (values) => {
    if (canEdit) await saveEdit(values)
  })

  // The gate shows nothing while it reads the permissions, so it only comes in when they are missing
  if (!permissionsLoading && !allowed('expenses.view')) {
    return (
      <AppLayout>
        <PermissionGate permission="expenses.view" fallbackType="message">{null}</PermissionGate>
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

        <Alert className="bg-primary/10 border-primary/30 text-primary/95">
          <Info className="h-5 w-5" />
          <AlertTitle className="leading-snug">{t('summary.expenseGuidanceTitle')}</AlertTitle>
          <AlertDescription>{t('summary.expenseGuidanceDescription')}</AlertDescription>
        </Alert>

        <ExpenseSummary
          expenses={expenses}
          listLoading={listLoading}
          listFailed={listFailed}
          stats={stats}
          statsLoading={statsLoading}
        />

        <ExpenseSmartFilters
          filters={filters}
          setFilters={setFilters}
          categoryOptions={categoryOptions}
          subcategoryOptions={subcategoryOptions}
        />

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

        {stats && (
          <ExpenseCharts
            categoryBreakdown={stats.by_category}
            monthlyBreakdown={stats.by_month}
            getCategoryLabel={getCategoryLabel}
            t={t}
          />
        )}
        {alerts && <ExpenseAlertsCard alerts={alerts} t={t} />}
        {(statsLoading || alertsLoading) && <Skeleton className="h-64 w-full rounded-xl" />}
        {!permissionsLoading && !listFailed && (statsFailed || alertsFailed) && (
          <LoadFailed title={t('messages.chartsLoadError')} onRetry={refresh} />
        )}

        {canCreate && (
          <FormModal
            open={createOpen}
            onOpenChange={(open) => { if (!open) closeCreateModal() }}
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
              />
            </FocusedContent>
          </FormModal>
        )}

        {canEdit && (
          <FormModal
            open={Boolean(editExpense)}
            onOpenChange={(open) => { if (!open) closeEditModal() }}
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
                expense={editExpense}
                categoryOptions={categoryOptions.slice(1)}
                getSubcategoriesForCategory={getSubcategoriesForCategory}
                supplyOptions={supplyOptions}
                campaignOptions={campaignOptions}
                fixedCostOptions={fixedCostOptions}
              />
            </FocusedContent>
          </FormModal>
        )}

        {canDelete && (
          <ConfirmDialog
            open={Boolean(deleteTarget)}
            onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}
            title={t('modals.delete.title')}
            description={deleteTarget ? deleteDescription(deleteTarget) : undefined}
            onConfirm={deleteExpenseConfirmed}
            confirmText={tCommon('delete')}
            cancelText={tCommon('cancel')}
            variant="destructive"
            loading={deleteLoading}
          />
        )}
      </div>
    </AppLayout>
  )
}
