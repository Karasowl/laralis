'use client'

import { useMemo } from 'react'
import { useTranslations, useLocale } from 'next-intl'
import { PackageCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { ActionDropdown, createDeleteAction, createEditAction } from '@/components/ui/ActionDropdown'
import { type Column } from '@/components/ui/DataTable'
import { type ExpenseWithRelations } from '@/lib/types/expenses'
import { formatCurrency } from '@/lib/money'
import { formatDate } from '@/lib/format'
import { isRealDay } from '@/lib/zod'
import { isArrivalPending } from './useArrival'
import { useExpenseLabels } from './useExpenseLabels'

interface UseExpenseColumnsProps {
  onEdit: (expense: ExpenseWithRelations) => void
  onDelete: (expense: ExpenseWithRelations) => void
  onArrived: (expense: ExpenseWithRelations) => void
  canEdit?: boolean
  canDelete?: boolean
}

export function useExpenseColumns({
  onEdit,
  onDelete,
  onArrived,
  canEdit = true,
  canDelete = true
}: UseExpenseColumnsProps) {
  const t = useTranslations('expenses')
  const tCommon = useTranslations('common')
  const locale = useLocale() === 'en' ? 'en' : 'es'

  const { getCategoryLabel, getSubcategoryLabel, getExpenseName } = useExpenseLabels()

  const { columns, mobileColumns } = useMemo(() => {
    const nameOf = (expense: ExpenseWithRelations) => expense.description || t('table.noDescription')
    // Other programs could store any text as the date. It is shown as it is, so the person can correct it
    const showDate = (value: unknown) =>
      isRealDay(String(value ?? '').slice(0, 10)) ? formatDate(String(value), locale) : String(value || '-')
    const recurringBadge = (className = '') => (
      <Badge variant="secondary" className={`w-fit bg-primary/10 text-blue-700 dark:text-blue-300 border-primary/30 ${className}`}>
        {t('table.recurringYes')}
      </Badge>
    )
    const arrivalNote = (expense: ExpenseWithRelations) => isArrivalPending(expense) && (
      <p className="text-xs text-amber-700 dark:text-amber-400">{t('table.arrivalPending')}</p>
    )

    const actionsColumn: Column<ExpenseWithRelations> = {
      key: 'actions',
      label: tCommon('actions'),
      sortable: false,
      sticky: 'right',
      className: 'w-[60px] lg:px-3',
      render: (_value, expense) => {
        const actions = [
          ...(canEdit ? [createEditAction(() => onEdit(expense), tCommon('edit'))] : []),
          ...(canEdit && isArrivalPending(expense)
            ? [{ label: t('table.confirmArrival'), icon: <PackageCheck className="h-4 w-4" />, onClick: () => onArrived(expense) }]
            : []),
          ...(canDelete ? [createDeleteAction(() => onDelete(expense), tCommon('delete'))] : []),
        ]
        return (
          <div className="-my-1.5 [&>button]:h-11 [&>button]:w-11">
            <ActionDropdown actions={actions} triggerLabel={`${tCommon('actions')}: ${getExpenseName(expense)}`} />
          </div>
        )
      },
    }
    const withActions = canEdit || canDelete ? [actionsColumn] : []
    const categoryLine = (expense: ExpenseWithRelations) =>
      [getCategoryLabel(expense.category), expense.subcategory && getSubcategoryLabel(expense.subcategory)]
        .filter(Boolean)
        .join(' - ')

    // Next to the side menu every column fits only from xl on. Before that, the description tells the rest,
    // so the amount is never behind the menu of each row.
    const columns: Column<ExpenseWithRelations>[] = [
      {
        key: 'expense_date',
        label: t('table.date'),
        render: (value) => <span className="whitespace-nowrap">{showDate(value)}</span>,
        sortable: true,
        minWidth: '100px',
      },
      {
        key: 'category',
        label: t('table.category'),
        className: 'hidden xl:table-cell',
        render: (_, expense) => (
          <div className="flex flex-col gap-1">
            <Badge variant="outline" className="w-fit max-w-[11rem]" title={getCategoryLabel(expense.category)}>
              <span className="truncate">{getCategoryLabel(expense.category)}</span>
            </Badge>
            {expense.subcategory && (
              <span className="block max-w-[11rem] truncate text-xs text-muted-foreground" title={getSubcategoryLabel(expense.subcategory)}>
                {getSubcategoryLabel(expense.subcategory)}
              </span>
            )}
          </div>
        ),
        minWidth: '120px',
      },
      {
        key: 'description',
        label: t('table.description'),
        minWidth: '200px',
        render: (_, expense) => (
          // Without a limit, one long text pushes the amount and the menu out of the screen
          <div className="max-w-xs space-y-1 [overflow-wrap:anywhere]">
            <p className="font-medium line-clamp-2" title={expense.description || undefined}>{nameOf(expense)}</p>
            {expense.vendor && (
              <p className="text-xs text-muted-foreground line-clamp-1" title={expense.vendor}>{expense.vendor}</p>
            )}
            <p className="text-xs text-muted-foreground xl:hidden">{categoryLine(expense)}</p>
            {expense.is_recurring && recurringBadge('xl:hidden')}
            {arrivalNote(expense)}
          </div>
        ),
      },
      {
        key: 'amount_cents',
        label: t('table.amount'),
        className: 'text-right md:pr-8 lg:pr-5',
        sortable: true,
        render: (value) => (
          <span className="font-semibold whitespace-nowrap">{formatCurrency(Number(value) || 0)}</span>
        ),
        minWidth: '100px',
      },
      {
        key: 'is_recurring',
        label: t('table.recurring'),
        className: 'hidden xl:table-cell text-center lg:px-3',
        render: (value) =>
          value ? recurringBadge() : <span className="text-xs text-muted-foreground">{t('table.recurringNo')}</span>,
      },
      ...withActions,
    ]

    const mobileColumns: Column<ExpenseWithRelations>[] = [
      {
        key: 'description',
        label: t('table.expense'),
        render: (_, expense) => (
          <div className="flex flex-col items-end gap-0.5 [overflow-wrap:anywhere]">
            <p className="font-medium text-foreground">{nameOf(expense)}</p>
            {expense.vendor && <p className="text-xs text-muted-foreground">{expense.vendor}</p>}
            <p className="text-xs text-muted-foreground">{categoryLine(expense)}</p>
            {expense.is_recurring && recurringBadge('mt-1')}
            {arrivalNote(expense)}
          </div>
        ),
      },
      {
        key: 'expense_date',
        label: t('table.date'),
        render: showDate,
      },
      {
        key: 'amount_cents',
        label: t('table.amount'),
        render: (value) => (
          <span className="font-semibold text-foreground">{formatCurrency(Number(value) || 0)}</span>
        ),
      },
      ...withActions,
    ]

    return { columns, mobileColumns }
  }, [locale, t, tCommon, getCategoryLabel, getSubcategoryLabel, getExpenseName, onEdit, onDelete, onArrived, canEdit, canDelete])

  return { columns, mobileColumns, getCategoryLabel, getSubcategoryLabel, getExpenseName }
}
