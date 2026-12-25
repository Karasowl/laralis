'use client';

import { useEffect, useState, type ComponentProps } from 'react';
import { Controller, useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import type { z } from 'zod';
import { ownNames } from '@/app/api/categories/category-names';
import { changedValues } from '@/app/assets/changed-values';
import { useDialogSave } from '@/app/assets/use-dialog-save';
import { RemoteSelectField } from '@/app/expenses/components/RemoteSelectField';
import { CategoryModal } from '@/app/services/components/CategoryModal';
import { FocusedContent } from '@/app/services/components/FocusedContent';
import { leaveNumberOnWheel } from '@/components/pricing/leave-number-on-wheel';
import { useFieldError } from '@/components/pricing/use-field-error';
import { FormGrid, InputField } from '@/components/ui/form-field';
import { FormModal } from '@/components/ui/form-modal';
import { costPerPortion } from '@/lib/calc/variable';
import { centsToPesos, formatCurrency, pesosToCents } from '@/lib/money';
import type { Supply } from '@/lib/types';
import { zSupplyForm } from '@/lib/zod';
import { DEFAULT_MIN_STOCK, isStockCounted } from './supply-row';
import type { SupplyCategories } from './use-supply-categories';

export type SupplyChanges = z.output<typeof zSupplyForm>;

/** The numbers stay as the person typed them. The schema converts them when saving. */
type SupplyFormValues = Record<keyof SupplyChanges, string | number>;

interface SupplyFormModalProps {
  open: boolean;
  /** The supply to change, null to add one */
  supply: Supply | null;
  categories: SupplyCategories;
  canManageCategories: boolean;
  onClose: () => void;
  /** All the fields for a new supply, only what changed for one that existed */
  onSave: (changes: Partial<SupplyChanges>, newId?: string) => Promise<boolean>;
  /** The supplies of a category that was renamed or deleted moved to another one */
  onCategoriesMoved: () => void;
}

const toFormValues = (supply: Supply | null, usualCategory: string): SupplyFormValues => ({
  name: supply?.name ?? '',
  category: supply?.category || usualCategory,
  presentation: supply?.presentation ?? '',
  price_pesos: supply ? centsToPesos(supply.price_cents) : '',
  // A number that nobody chose gives a wrong cost to every service that uses it, so the form asks for it
  portions: supply?.portions || '',
  // Empty while nobody has counted it, so writing a zero means that there is none left
  stock_quantity: supply && isStockCounted(supply) ? supply.stock_quantity ?? 0 : '',
  min_stock_alert: supply?.min_stock_alert ?? DEFAULT_MIN_STOCK,
});

export function SupplyFormModal({
  open, supply, categories, canManageCategories, onClose, onSave, onCategoriesMoved,
}: SupplyFormModalProps) {
  const t = useTranslations();
  const fieldError = useFieldError();
  const [managingCategories, setManagingCategories] = useState(false);
  const form = useForm<SupplyFormValues, unknown, SupplyChanges>({
    resolver: zodResolver(zSupplyForm) as unknown as Resolver<SupplyFormValues, unknown, SupplyChanges>,
    defaultValues: toFormValues(supply, categories.usual),
  });

  // Only when it opens: a refresh of the list must not erase what is being typed
  useEffect(() => {
    if (open) form.reset(toFormValues(supply, categories.usual));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const saveAndClose = useDialogSave(open, onSave, onClose);
  const isCounted = Boolean(supply && isStockCounted(supply));
  const save = (sent: SupplyChanges) => {
    if (!supply) return saveAndClose(sent);
    // The form fills in the usual category when there is none, and saving stores what it shows
    const stored = { ...toFormValues(supply, categories.usual), category: supply.category };
    // Erasing what was counted leaves a zero, as its placeholder says
    const wanted = isCounted ? { ...sent, stock_quantity: sent.stock_quantity ?? 0 } : sent;
    // A purchase may also have changed the stock while the form was open
    return saveAndClose(changedValues(wanted, stored, form.getValues()));
  };

  const [typedPrice, typedPortions] = form.watch(['price_pesos', 'portions']);
  const priceCents = pesosToCents(Number(typedPrice) || 0);
  const portions = Number(typedPortions) || 0;
  // A purchase never moves the price of the supply, so the person has to know when the last one was different
  const lastPaidCents = supply?.last_purchase_price_cents;
  const priceHelp = [
    t('supplies.form.priceHelp'),
    ...(lastPaidCents && lastPaidCents !== priceCents
      ? [t('supplies.form.lastPurchaseHelp', { price: formatCurrency(lastPaidCents) })]
      : []),
  ].join(' ');

  const changeCategory = async (id: string, moveTo: string, change: () => Promise<boolean>) => {
    const row = categories.rows.find((known) => known.id === id);
    const changed = await change();
    // The one that the form has now: while it was saved the person may have opened another supply
    const chosen = String(form.getValues('category'));
    if (changed && row && ownNames(row, categories.rows).includes(chosen)) form.setValue('category', moveTo);
    if (changed) onCategoriesMoved();
    return changed;
  };

  const input = (name: keyof SupplyFormValues, label: string, props?: ComponentProps<typeof InputField>) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <InputField {...field} {...props} label={label} error={fieldError(fieldState.error?.message)} />
      )}
    />
  );
  // Any step, so the browser does not answer first in its own words
  const number = { type: 'number', step: 'any' } as const;

  return (
    <>
      <FormModal
        open={open}
        onOpenChange={(next) => { if (!next) onClose(); }}
        title={supply ? t('supplies.editSupply') : t('supplies.addSupply')}
        description={t('supplies.formDescription')}
        onSubmit={form.handleSubmit(save)}
        cancelLabel={t('supplies.form.cancel')}
        submitLabel={t('supplies.form.save')}
        // Without a column the fields push the buttons out of a low screen
        className="flex flex-col"
      >
        <FocusedContent className="space-y-4" onWheel={leaveNumberOnWheel}>
          {input('name', t('supplies.form.name'), { required: true })}

          <div className="grid grid-cols-1 gap-2">
            <Controller
              control={form.control}
              name="category"
              render={({ field, fieldState }) => (
                <RemoteSelectField
                  label={t('supplies.form.category')}
                  value={String(field.value)}
                  // The list reports an empty choice by itself when its options change
                  onChange={(chosen) => { if (chosen) field.onChange(chosen); }}
                  options={categories.optionsFor(String(field.value))}
                  placeholder={t('categories.selectCategory')}
                  error={fieldError(fieldState.error?.message)}
                  required
                  failedTitle={t('services.categories_error')}
                  onRetry={categories.failed ? categories.retry : undefined}
                />
              )}
            />
            {canManageCategories && (
              <button
                type="button"
                className="min-h-11 justify-self-start text-xs text-primary hover:underline"
                onClick={() => setManagingCategories(true)}
              >
                {t('services.manage_categories')}
              </button>
            )}
          </div>

          {input('presentation', t('supplies.form.presentation'), {
            placeholder: t('supplies.presentationPlaceholder'),
            required: true,
          })}

          <FormGrid columns={1}>
            {input('price_pesos', t('supplies.form.price'), {
              ...number,
              placeholder: '0.00',
              helperText: priceHelp,
              required: true,
            })}
            {input('portions', t('supplies.form.portions'), {
              ...number,
              placeholder: '0',
              helperText: t('supplies.form.portionsHelp'),
              required: true,
            })}
          </FormGrid>

          <div className="border-t pt-4 mt-4">
            <h4 className="text-sm font-medium text-muted-foreground mb-3">{t('supplies.inventory.title')}</h4>
            <FormGrid columns={2}>
              {input('stock_quantity', t('supplies.inventory.stockQuantity'), {
                ...number,
                placeholder: isCounted ? '0' : t('supplies.inventory.notCounted'),
                helperText: t('supplies.inventory.stockHelp'),
              })}
              {input('min_stock_alert', t('supplies.inventory.minAlert'), {
                ...number,
                placeholder: '0',
                helperText: t('supplies.inventory.minAlertHelp', { start: DEFAULT_MIN_STOCK }),
              })}
            </FormGrid>
          </div>

          {priceCents > 0 && portions >= 1 && (
            <div className="p-2.5 sm:p-3 bg-primary/10 dark:bg-primary/20 rounded-lg">
              <p className="text-xs sm:text-sm text-blue-700 dark:text-blue-300">
                {t('supplies.costPerPortion')}:{' '}
                <span className="font-semibold">
                  {formatCurrency(costPerPortion({ price_cents: priceCents, portions }))}
                </span>
              </p>
            </div>
          )}
        </FocusedContent>
      </FormModal>

      <CategoryModal
        open={managingCategories}
        onOpenChange={setManagingCategories}
        categories={categories.shownRows}
        loadFailed={categories.failed}
        onRetry={categories.retry}
        onCreateCategory={categories.createCategory}
        onCreated={(name) => form.setValue('category', name)}
        onUpdateCategory={(id, name) => changeCategory(id, name, () => categories.updateCategory(id, name))}
        onDeleteCategory={(id) => changeCategory(id, 'otros', () => categories.deleteCategory(id))}
      />
    </>
  );
}
