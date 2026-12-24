'use client';

import { useRef } from 'react';
import { SelectWithCreate, SelectOption } from './select-with-create';
import { useLocale, useTranslations } from 'next-intl';
import { LoadFailedLine } from '@/components/pricing/LoadFailedLine';
import { useCategories, type CategoryRow, type CategoryType } from '@/hooks/use-categories';
import { useCurrentClinic } from '@/hooks/use-current-clinic';
import { sendJson } from '@/lib/api/browser';

/** Where each type has the names of the categories that come with Laralis, by code. */
const NAMES: Record<CategoryType, string> = {
  services: 'services.categories',
  supplies: 'supplies.categories',
  expenses: 'expenses.categories',
  assets: 'assets.categories',
  fixed_costs: 'fixedCosts.categories',
};

const storedName = (category: CategoryRow) => category.display_name || category.name || '';

interface CategorySelectProps {
  /**
   * Tipo de categoría: 'services', 'supplies', 'expenses', 'assets', 'fixed_costs'
   */
  type: CategoryType;

  /**
   * Valor actual seleccionado (display_name de la categoría)
   */
  value?: string;

  /**
   * Callback cuando cambia la selección
   */
  onValueChange: (value: string) => void;

  /**
   * Placeholder del select
   */
  placeholder?: string;

  /**
   * Deshabilitar el componente
   */
  disabled?: boolean;

  /**
   * Clase CSS adicional
   */
  className?: string;
}

export function CategorySelect({
  type,
  value,
  onValueChange,
  placeholder,
  disabled = false,
  className,
}: CategorySelectProps) {
  const t = useTranslations('categories');
  const tRoot = useTranslations();
  const locale = useLocale();
  const { currentClinic } = useCurrentClinic();
  const { categories, loading, error, refresh } = useCategories(type);
  const box = useRef<HTMLDivElement>(null);
  const loadFailed = !loading && Boolean(error) && categories.length === 0;

  const translate = (code?: string | null) => {
    const key = `${NAMES[type]}.${code}` as never;
    return code && tRoot.has(key) ? String(tRoot(key)) : undefined;
  };

  // The ones that come with Laralis are stored in Spanish. What is saved is still the stored name
  const options: SelectOption[] = categories.map((category) => {
    const isShared = Boolean(category.is_system) && !category.clinic_id;
    const translated = isShared && locale !== 'es' ? translate(category.code || category.name) : undefined;
    return { value: storedName(category), label: translated ?? storedName(category) };
  });

  // Older records keep the code of their category instead of its name, and both are the same one
  const current = categories.find((category) => value && [storedName(category), category.name, category.code].includes(value));
  const selected = current ? storedName(current) : value;
  // A record can keep a category that is no longer in the list. Hiding it would look like it has none.
  if (selected && !current) options.unshift({ value: selected, label: translate(selected) ?? selected });

  // Función para crear nueva categoría
  const handleCreateCategory = async ({ name }: { name: string }): Promise<SelectOption> => {
    if (!currentClinic?.id) {
      throw new Error('No clinic context');
    }

    const { data } = await sendJson<{ data: CategoryRow }>(
      `/api/categories?type=${type}&clinicId=${currentClinic.id}`,
      { body: { name } }
    );

    // The list is read again by itself after every change
    return { value: storedName(data), label: storedName(data) };
  };

  // The notice goes away with its button, and the keyboard would go back to the start of the window
  const retry = () => {
    box.current?.querySelector<HTMLElement>('[role=combobox]')?.focus();
    void refresh();
  };

  // Only the first time. Trying again must not take away what is being written in the window of a new one
  if (loading && !error) {
    return (
      <div className="h-10 w-full rounded-md border border-input bg-muted animate-pulse" />
    );
  }

  return (
    <div ref={box} className="space-y-2">
      <SelectWithCreate
        options={options}
        value={selected}
        onValueChange={onValueChange}
        aria-label={tRoot('fields.category')}
        placeholder={placeholder || t('selectCategory')}
        searchPlaceholder={t('searchCategory')}
        emptyText={loadFailed ? t('loadError') : loading ? tRoot('common.loading') : t('noCategories')}
        className={className}
        disabled={disabled}
        canCreate={true}
        createLabel={t('createNew')}
        createDialogTitle={t('createTitle')}
        createDialogDescription={t('createDescription')}
        createFields={[
          {
            name: 'name',
            label: t('categoryName'),
            type: 'text',
            placeholder: t('categoryPlaceholder'),
            required: true,
          },
        ]}
        onCreateSubmit={handleCreateCategory}
        entityName={t('category')}
      />
      {loadFailed && <LoadFailedLine title={t('loadError')} onRetry={retry} />}
    </div>
  );
}
