'use client';

import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import type { z } from 'zod';
import { FocusedContent } from '@/app/services/components/FocusedContent';
import { leaveNumberOnWheel } from '@/components/pricing/leave-number-on-wheel';
import { useFieldError } from '@/components/pricing/use-field-error';
import { CategorySelect } from '@/components/ui/category-select';
import { FormGrid, InputField } from '@/components/ui/form-field';
import { FormModal } from '@/components/ui/form-modal';
import { centsToPesos } from '@/lib/money';
import type { Asset } from '@/lib/types';
import { getLocalDateISO } from '@/lib/utils';
import { zAssetForm } from '@/lib/zod';
import { changedValues } from '../changed-values';
import { useDialogSave } from '../use-dialog-save';

/** The numbers stay as the person typed them. The schema converts them when saving. */
interface AssetFormValues {
  name: string;
  category: string;
  purchase_price_pesos: string | number;
  depreciation_months: string | number;
  purchase_date: string;
}

export interface AssetChanges {
  name: string;
  category?: string;
  purchase_price_pesos: number;
  depreciation_months: number;
  purchase_date: string | null;
}

interface AssetFormModalProps {
  open: boolean;
  /** The asset to change, null to add one */
  asset: Asset | null;
  onClose: () => void;
  /** All the fields for a new asset, only what changed for one that existed */
  onSave: (changes: Partial<AssetChanges>, newId?: string) => Promise<boolean>;
}

const DEFAULT_MONTHS = 36;

const toFormValues = (asset: Asset | null): AssetFormValues => ({
  name: asset?.name ?? '',
  category: asset?.category ?? '',
  purchase_price_pesos: asset ? centsToPesos(asset.purchase_price_cents) : '',
  depreciation_months: asset ? asset.depreciation_months || '' : DEFAULT_MONTHS,
  purchase_date: asset ? asset.purchase_date ?? '' : getLocalDateISO(),
});

export function AssetFormModal({ open, asset, onClose, onSave }: AssetFormModalProps) {
  const t = useTranslations();
  const fieldError = useFieldError();
  const form = useForm<AssetFormValues, unknown, z.output<typeof zAssetForm>>({
    resolver: zodResolver(zAssetForm) as any,
    defaultValues: toFormValues(asset),
  });

  // Only when it opens: a refresh of the list must not erase what is being typed
  useEffect(() => {
    if (open) form.reset(toFormValues(asset));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = useDialogSave(open, onSave, onClose);
  const handleSave = (data: z.output<typeof zAssetForm>) => {
    const changes: AssetChanges = {
      name: data.name,
      category: data.category || undefined,
      purchase_price_pesos: data.purchase_price_pesos,
      depreciation_months: data.depreciation_months,
      purchase_date: data.purchase_date || null,
    };
    return save(asset ? changedValues(changes, toFormValues(asset), form.getValues()) : changes);
  };

  return (
    <FormModal
      open={open}
      onOpenChange={(next) => { if (!next) onClose(); }}
      title={asset ? t('assets.editAssetDialogTitle') : t('assets.addAssetDialogTitle')}
      description={t('assets.formDescription')}
      onSubmit={form.handleSubmit(handleSave)}
      isSubmitting={form.formState.isSubmitting}
      cancelLabel={t('common.cancel')}
      submitLabel={asset ? t('assets.formUpdateButton') : t('common.save')}
      maxWidth="md"
      // The default grid cuts the last button when the form is taller than the phone
      className="flex flex-col"
    >
      <FocusedContent className="space-y-4" onWheel={leaveNumberOnWheel}>
        <Controller
          control={form.control}
          name="name"
          render={({ field, fieldState }) => (
            <InputField
              {...field}
              label={t('assets.formNameLabel')}
              error={fieldError(fieldState.error?.message)}
              required
            />
          )}
        />

        <Controller
          control={form.control}
          name="category"
          render={({ field }) => (
            // The dialog that creates a category sends its own form, and React would send this one too
            <div role="group" aria-labelledby="asset-category-label" onSubmit={(event) => event.stopPropagation()}>
              <span id="asset-category-label" className="text-sm font-medium mb-2 block">
                {t('assets.formCategoryLabel')}
              </span>
              <CategorySelect
                type="assets"
                value={field.value}
                onValueChange={field.onChange}
                // A category that is no longer in the list is still the one of this asset
                placeholder={field.value || t('categories.selectCategory')}
                // A long name takes more lines instead of leaving the field or being cut
                className="h-auto min-h-11 sm:h-auto py-2 text-left [overflow-wrap:anywhere] [&>span]:whitespace-normal"
              />
            </div>
          )}
        />

        <FormGrid columns={2}>
          <Controller
            control={form.control}
            name="purchase_price_pesos"
            render={({ field, fieldState }) => (
              <InputField
                {...field}
                type="number"
                step="any"
                label={t('assets.formPriceLabel')}
                placeholder={t('validation.placeholders.amount')}
                helperText={t('businessSetup.assets.priceHelp')}
                error={fieldError(fieldState.error?.message)}
                required
              />
            )}
          />
          <Controller
            control={form.control}
            name="depreciation_months"
            render={({ field, fieldState }) => (
              <InputField
                {...field}
                type="number"
                step="any"
                label={t('assets.formMonthsLabel')}
                // 36 is already written in a new one, and nobody chose it
                helperText={t(asset ? 'assets.formMonthsHelp' : 'assets.formMonthsExample', { months: DEFAULT_MONTHS })}
                error={fieldError(fieldState.error?.message)}
                required
              />
            )}
          />
        </FormGrid>

        <Controller
          control={form.control}
          name="purchase_date"
          render={({ field, fieldState }) => (
            <InputField
              {...field}
              type="date"
              label={t('assets.formPurchaseDateLabel')}
              error={fieldError(fieldState.error?.message)}
            />
          )}
        />
      </FocusedContent>
    </FormModal>
  );
}
