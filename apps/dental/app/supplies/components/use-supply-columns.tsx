import { AlertTriangle } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { ActionDropdown, createDeleteAction, createEditAction } from '@/components/ui/ActionDropdown';
import { Badge } from '@/components/ui/badge';
import type { Column } from '@/components/ui/DataTable';
import { formatNumber } from '@/lib/format';
import { formatCurrency } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { SupplyRow } from './supply-row';

// With these every column and the menu fit beside the side bar on a laptop
const TIGHT = 'lg:px-2';
const TWO_LINES = `${TIGHT} whitespace-normal`;
const ONLY_WIDE = `${TIGHT} hidden xl:table-cell`;

interface RowActions {
  /** Missing when this person cannot do it */
  onEdit?: (supply: SupplyRow) => void;
  onDelete?: (supply: SupplyRow) => void;
}

/** The columns of the list for a wide screen, and the lines of each card for a phone. */
export function useSupplyColumns({ onEdit, onDelete }: RowActions): { wide: Column<SupplyRow>[]; phone: Column<SupplyRow>[] } {
  const t = useTranslations();
  const locale = useLocale() === 'en' ? 'en' : 'es';
  const count = (value?: number | null) => formatNumber(value ?? 0, locale);

  const price: Column<SupplyRow> = {
    key: 'price_cents',
    label: t('supplies.table.price'),
    className: TIGHT,
    render: (_value, supply) => formatCurrency(supply.price_cents ?? 0),
  };
  const portions: Column<SupplyRow> = {
    key: 'portions',
    label: t('supplies.table.portions'),
    className: TIGHT,
    render: (_value, supply) => count(supply.portions),
  };
  const cost: Column<SupplyRow> = {
    key: 'cost_per_portion_cents',
    label: t('supplies.table.costPerPortion'),
    className: TWO_LINES,
    render: (_value, supply) => (
      <span className="font-medium text-green-700 dark:text-green-500">{formatCurrency(supply.cost_per_portion_cents ?? 0)}</span>
    ),
  };
  const stock: Column<SupplyRow> = {
    key: 'stock_quantity',
    label: t('supplies.inventory.stock'),
    className: TWO_LINES,
    render: (_value, supply) => {
      const status = supply.stock_status;
      return (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 max-md:justify-end">
          <span
            className={cn(status !== 'ok' && 'font-medium', status === 'out' && 'text-red-700 dark:text-red-400', status === 'low' && 'text-amber-700 dark:text-amber-500')}
          >
            {count(supply.stock_quantity)}
          </span>
          {status !== 'ok' && (
            <Badge
              variant={status === 'out' ? 'destructive' : 'outline'}
              className={cn('whitespace-nowrap text-[10px] px-1.5 py-0', status === 'low' && 'border-amber-500 text-amber-700 dark:text-amber-500')}
            >
              <AlertTriangle className="h-3 w-3 mr-1" />
              {status === 'out' ? t('supplies.inventory.outOfStock') : t('supplies.inventory.lowStock')}
            </Badge>
          )}
        </div>
      );
    },
  };
  const actions: Column<SupplyRow> = {
    key: 'actions',
    label: t('common.actions'),
    className: TIGHT,
    sortable: false,
    sticky: 'right',
    render: (_value, supply) => (
      // On a phone the button needs 44 px to be easy to touch
      <div className="max-md:[&>button]:h-11 max-md:[&>button]:w-11">
        <ActionDropdown
          triggerLabel={`${t('common.actions')}: ${supply.name}`}
          actions={[
            ...(onEdit ? [createEditAction(() => onEdit(supply), t('common.edit'))] : []),
            ...(onDelete ? [createDeleteAction(() => onDelete(supply), t('common.delete'))] : []),
          ]}
        />
      </div>
    ),
  };
  const withActions = onEdit || onDelete ? [actions] : [];

  return {
    wide: [
      {
        key: 'name',
        label: t('supplies.form.name'),
        className: TIGHT,
        render: (_value, supply) => <span className="block max-w-xs break-words">{supply.name}</span>,
      },
      { key: 'category_name', label: t('supplies.form.category'), className: ONLY_WIDE },
      {
        key: 'presentation',
        label: t('supplies.form.presentation'),
        className: ONLY_WIDE,
        render: (_value, supply) => <span className="block max-w-xs break-words">{supply.presentation || '-'}</span>,
      },
      price,
      portions,
      cost,
      stock,
      ...withActions,
    ],
    phone: [
      {
        key: 'name',
        label: t('supplies.table.supply'),
        render: (_value, supply) => <span className="break-words text-foreground">{supply.name}</span>,
      },
      price,
      portions,
      cost,
      stock,
      ...withActions,
    ],
  };
}
