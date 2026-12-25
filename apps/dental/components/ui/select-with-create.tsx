'use client';

import * as React from 'react';
import { Check, ChevronDown, Plus, Loader2 } from 'lucide-react';
import { ApiError, requestErrorMessage } from '@/lib/api/browser';
import { cn, matchesSearch } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { FormModal } from '@/components/ui/form-modal';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

export interface SelectOption {
  value: string;
  label: string;
  [key: string]: any;
}

interface SelectWithCreateProps {
  options: SelectOption[];
  value?: string;
  onValueChange: (value: string) => void;
  /** Which field it is, for a screen reader. Without it, the placeholder says it. */
  'aria-label'?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  disabled?: boolean;
  
  // Props para creación
  canCreate?: boolean;
  createLabel?: string;
  createDialogTitle?: string;
  createDialogDescription?: string;
  createFields?: CreateField[];
  onCreateSubmit?: (data: any) => Promise<SelectOption>;
  entityName?: string;
  // Optional: use a custom wizard for services
  createMode?: 'default' | 'serviceWizard';
  // Notify parent when an option gets created (both modes)
  onCreatedOption?: (opt: SelectOption) => void;
}

interface CreateField {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'email' | 'tel' | 'url' | 'textarea' | 'select';
  placeholder?: string;
  required?: boolean;
  options?: SelectOption[];
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** How many options are drawn at once. A clinic has hundreds of patients, and a slow phone froze while it drew them all */
const OPTIONS_AT_ONCE = 50;

export function SelectWithCreate({
  options,
  value,
  onValueChange,
  'aria-label': ariaLabel,
  placeholder,
  searchPlaceholder,
  emptyText,
  className,
  disabled = false,
  canCreate = false,
  createLabel,
  createDialogTitle,
  createDialogDescription,
  createFields = [],
  onCreateSubmit,
  entityName = '',
  createMode = 'default',
  onCreatedOption,
}: SelectWithCreateProps) {
  const t = useTranslations();
  const tCommon = useTranslations('common');
  const formId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const [drawn, setDrawn] = React.useState(OPTIONS_AT_ONCE);
  const [createModalOpen, setCreateModalOpen] = React.useState(false);
  // Force remount of creation content each time the modal opens
  // This guarantees fresh, empty state for wizards/forms
  const [createModalKey, setCreateModalKey] = React.useState(0);
  const [creating, setCreating] = React.useState(false);
  const [formData, setFormData] = React.useState<Record<string, any>>({});
  const [localOptions, setLocalOptions] = React.useState<SelectOption[]>([]);
  // The window that is open to create something, and nothing once it closes
  const createWindow = React.useRef<object | null>(null);
  const isMounted = React.useRef(false);
  React.useEffect(() => {
    isMounted.current = true
    return () => { isMounted.current = false }
  }, []);
  const chosen = React.useRef(value);
  chosen.current = value;

  const changeCreateModal = React.useCallback((next: boolean) => {
    createWindow.current = next ? {} : null
    if (next) setCreateModalKey((k) => k + 1)
    setCreateModalOpen(next)
  }, [])

  /**
   * What was created is chosen while its own window is still open. If the person got tired of waiting and
   * closed it, there may be another one chosen, or another window open: then it only fills an empty field.
   */
  const receive = (option: SelectOption, askedFrom: object | null) => {
    if (!isMounted.current) return
    const isItsWindow = askedFrom !== null && createWindow.current === askedFrom
    // Persist locally to show immediately
    setLocalOptions(prev => (prev.some(p => p.value === option.value) ? prev : [{ value: option.value, label: option.label }, ...prev]))
    if (isItsWindow || !chosen.current) onValueChange(option.value)
    try { onCreatedOption?.(option) } catch {}
    if (isItsWindow) changeCreateModal(false)
  }

  const computedOptions = React.useMemo(() => {
    const map = new Map<string, SelectOption>();
    [...localOptions, ...options].forEach(opt => { if (!map.has(opt.value)) map.set(opt.value, opt) })
    return Array.from(map.values())
  }, [options, localOptions])
  const currentValue = value ?? ''
  const selectedOption = computedOptions.find((option) => option.value === currentValue)

  const emptyLabel = placeholder || tCommon('select')
  const fieldLabel = ariaLabel ?? (selectedOption ? emptyLabel : undefined)

  const filteredOptions = React.useMemo(() => {
    if (!search) return computedOptions;
    return computedOptions.filter((option) => matchesSearch(option.label, search));
  }, [computedOptions, search]);

  // A search left behind would hide options the next time the list opens
  const handleOpenChange = React.useCallback((next: boolean) => {
    setOpen(next)
    if (!next) setSearch('')
    setDrawn(OPTIONS_AT_ONCE)
  }, [])

  const drawMoreNearTheEnd = ({ currentTarget: list }: React.UIEvent<HTMLElement>) => {
    const left = list.scrollHeight - list.scrollTop - list.clientHeight
    if (left <= list.clientHeight && drawn < filteredOptions.length) setDrawn(drawn + OPTIONS_AT_ONCE)
  }

  const handleCreateClick = React.useCallback(() => {
    // Cerrar popover primero para evitar superposición Popover+Dialog
    handleOpenChange(false)
    setFormData({})
    // Abrir modal en el siguiente tick para que Radix haga unmount limpio
    setTimeout(() => changeCreateModal(true), 0)
  }, [handleOpenChange, changeCreateModal])

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!onCreateSubmit) return;

    // Validación básica. Solo espacios es lo mismo que vacío
    for (const field of createFields) {
      if (field.required && !String(formData[field.name] ?? '').trim()) {
        toast.error(t('validation.required', { field: field.label }));
        return;
      }
    }

    setCreating(true);
    const askedFrom = createWindow.current;
    
    try {
      receive(await onCreateSubmit(formData), askedFrom);
      toast.success(tCommon('createSuccess', { entity: capitalize(entityName) }));
    } catch (error) {
      console.error('Error creating item:', error);
      // Only the API answers something meant for the person, for example that the name is taken
      toast.error(error instanceof ApiError
        ? requestErrorMessage(error, t)
        : tCommon('createError', { entity: entityName }));
    } finally {
      setCreating(false);
    }
  };

  const handleFieldChange = (fieldName: string, fieldValue: any) => {
    setFormData((prev) => ({ ...prev, [fieldName]: fieldValue }));
  };

  return (
    <>
      <Popover open={open} onOpenChange={handleOpenChange} modal>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            // The name also says what is chosen, or a screen reader would never read it
            aria-label={[fieldLabel, selectedOption?.label ?? emptyLabel].filter(Boolean).join(': ')}
            className={cn(
              'w-full justify-between px-3 font-normal sm:h-12',
              !currentValue && 'text-muted-foreground',
              className
            )}
            disabled={disabled}
          >
            <span className="truncate">{selectedOption ? selectedOption.label : emptyLabel}</span>
            <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          // The list is what gives up room: the search and "create" are always on screen
          className="flex w-full min-w-[var(--radix-popover-trigger-width)] max-w-[90vw] flex-col overflow-hidden p-0 sm:max-w-[400px]"
          align="start"
          data-allow-interact-outside
          sideOffset={4}
        >
          <Command shouldFilter={false} className="h-auto min-h-0 flex-1">
            <CommandInput
              placeholder={searchPlaceholder || tCommon('search')}
              value={search}
              onValueChange={(text) => {
                setSearch(text)
                setDrawn(OPTIONS_AT_ONCE)
              }}
              className="h-12 text-base sm:h-10 sm:text-sm"
            />
            <CommandList
              onScroll={drawMoreNearTheEnd}
              className="min-h-0 max-h-[50vh] flex-1 overscroll-contain sm:max-h-[400px]"
            >
              <CommandEmpty>
                {emptyText || tCommon('noResults')}
              </CommandEmpty>
              <CommandGroup>
                {filteredOptions.slice(0, drawn).map((option) => (
                  <CommandItem
                    key={option.value}
                    value={option.value}
                    onSelect={() => {
                      onValueChange(option.value)
                      handleOpenChange(false)
                    }}
                    className="py-4 px-4 cursor-pointer aria-selected:bg-accent aria-selected:text-accent-foreground sm:py-3 min-h-[44px]"
                  >
                    <Check
                      className={cn(
                        'mr-3 h-5 w-5 shrink-0',
                        currentValue === option.value ? 'opacity-100' : 'opacity-0'
                      )}
                    />
                    <span className="min-w-0 text-base [overflow-wrap:anywhere] sm:text-sm">{option.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
          
          {/* Opción para crear nuevo - Fuera del Command para evitar el cierre automático */
          }
          {canCreate && onCreateSubmit && (
            <div className="flex-shrink-0 border-t p-2">
              <button
                type="button"
                className="flex w-full items-center gap-3 rounded-md px-4 py-3 text-sm text-primary font-medium hover:bg-accent hover:text-accent-foreground active:bg-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors cursor-pointer select-none"
                data-cy="select-create-new"
                onClick={handleCreateClick}
              >
                <Plus className="h-5 w-5 shrink-0" />
                <span>{createLabel || tCommon('createNew', { entity: entityName })}</span>
              </button>
            </div>
          )}
        </PopoverContent>
      </Popover>

      {/* Modal de creación: mismo patrón FormModal/MobileModal que el resto */}
      {createMode === 'serviceWizard' ? (
        <FormModal
          open={createModalOpen}
          onOpenChange={changeCreateModal}
          title={createDialogTitle || tCommon('createNewTitle', { entity: entityName })}
          description={createDialogDescription || tCommon('createNewDescription', { entity: entityName })}
          showFooter={false}
          maxWidth="md"
        >
          {(() => {
            // Lazy import to avoid circular deps
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const Mod = require('@/components/services/ServiceQuickWizard')
            const Wizard = Mod.ServiceQuickWizard as any
            const openedIn = createWindow.current
            return (
              <Wizard
                key={createModalKey}
                onDone={(opt: any) => receive({ value: opt.value, label: opt.label }, openedIn)}
                onCancel={() => changeCreateModal(false)}
              />
            )
          })()}
        </FormModal>
      ) : (
        <FormModal
          open={createModalOpen}
          onOpenChange={changeCreateModal}
          title={createDialogTitle || tCommon('createNewTitle', { entity: entityName })}
          description={createDialogDescription || tCommon('createNewDescription', { entity: entityName })}
          onSubmit={handleCreateSubmit}
          cancelLabel={tCommon('cancel')}
          submitLabel={tCommon('create')}
          maxWidth="md"
        >
          <div className="grid gap-4 py-2 sm:py-4">
            {createFields.map((field) => (
              <div key={field.name} className="grid gap-2">
                <Label htmlFor={`${formId}-${field.name}`}>
                  {field.label}
                  {field.required && <span className="text-destructive ml-1" aria-hidden="true">*</span>}
                </Label>

                {field.type === 'textarea' ? (
                  <textarea
                    id={`${formId}-${field.name}`}
                    className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    placeholder={field.placeholder}
                    value={formData[field.name] || ''}
                    onChange={(e) => handleFieldChange(field.name, e.target.value)}
                    disabled={creating}
                  />
                ) : field.type === 'select' && field.options ? (
                  <select
                    id={`${formId}-${field.name}`}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    value={formData[field.name] || ''}
                    onChange={(e) => handleFieldChange(field.name, e.target.value)}
                    disabled={creating}
                  >
                    <option value="">{tCommon('select')}</option>
                    {field.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id={`${formId}-${field.name}`}
                    type={field.type || 'text'}
                    placeholder={field.placeholder}
                    value={formData[field.name] || ''}
                    onChange={(e) => handleFieldChange(field.name, e.target.value)}
                    disabled={creating}
                  />
                )}
              </div>
            ))}
          </div>
        </FormModal>
      )}
    </>
  );
}
