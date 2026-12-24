'use client';

import * as React from 'react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { useStayInField } from '@/components/ui/numeric-input';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Joins a field with its label, help and error, so a screen reader reads them together and
 * tapping the label goes to the right field even if two fields have the same label.
 */
function useFieldIds({ id, error, helperText }: { id?: string; error?: string; helperText?: string }) {
  const autoId = React.useId();
  const fieldId = id || autoId;
  const errorId = `${fieldId}-error`;
  const helpId = `${fieldId}-help`;
  return {
    fieldId,
    errorId,
    helpId,
    describe: {
      'aria-invalid': error ? true : undefined,
      'aria-describedby': error ? errorId : helperText ? helpId : undefined,
    },
  };
}

function FieldLabel({ htmlFor, required, children }: { htmlFor: string; required?: boolean; children: React.ReactNode }) {
  return (
    <Label htmlFor={htmlFor} className="text-xs sm:text-sm font-medium text-foreground">
      {children}
      {required && <span className="text-destructive ml-1" aria-hidden="true">*</span>}
    </Label>
  );
}

function FieldNote({ errorId, helpId, error, helperText }: { errorId: string; helpId: string; error?: string; helperText?: string }) {
  if (error) return <p id={errorId} role="alert" className="text-sm text-destructive mt-1">{error}</p>;
  if (helperText) return <p id={helpId} className="text-xs text-muted-foreground mt-1">{helperText}</p>;
  return null;
}

/** A year typed with two digits is the year 90, not 1990. No record of a clinic is out of these dates. */
const DATE_LIMITS = { min: '1900-01-01', max: '2100-12-31' };

/** Some forms read what arrives with String(value). Without this they saved "[object Object]". */
function readableAsText<E extends React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>>(event: E) {
  const { target } = event;
  event.toString = () => target.value;
  return event;
}

interface BaseFieldProps {
  id?: string;
  label?: string;
  error?: string;
  helperText?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  containerClassName?: string;
}

interface InputFieldProps extends BaseFieldProps {
  type?: 'text' | 'email' | 'password' | 'number' | 'date' | 'time' | 'datetime-local';
  placeholder?: string;
  value?: string | number;
  // Support both custom onChange (string/number) and react-hook-form's ChangeHandler
  onChange?: ((valueOrEvent: string | number | React.ChangeEvent<HTMLInputElement>) => void) | React.ChangeEventHandler<HTMLInputElement>;
  // Support string for HTML min/max attributes (react-hook-form compatibility)
  min?: number | string;
  max?: number | string;
  step?: number | string;
  inputRef?: React.Ref<HTMLInputElement>;
  readOnly?: boolean;
  name?: string;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  /** Icon at the start of the field. */
  icon?: React.ReactNode;
}

// PERFORMANCE: Wrapped in React.memo and forwardRef for React Hook Form compatibility
export const InputField = React.memo(
  React.forwardRef<HTMLInputElement, InputFieldProps>(function InputField({
    id,
    label,
    error,
    helperText,
    required,
    disabled,
    className,
    containerClassName,
    type = 'text',
    placeholder,
    value,
    onChange,
    min,
    max,
    step,
    inputRef,
    readOnly,
    name,
    onBlur,
    autoComplete,
    inputMode,
    icon,
  }: InputFieldProps, ref) {
    const t = useTranslations('auth.login');
    const { fieldId, errorId, helpId, describe } = useFieldIds({ id, error, helperText });
    const [showPassword, setShowPassword] = useState(false);
    const stayInField = useStayInField();

    // Determinar el tipo real del input basado en si es password y si se debe mostrar
    const inputType = type === 'password' ? (showPassword ? 'text' : 'password') : type;

    const displayValue = ((): string | number | undefined => {
      if (value === undefined) return undefined
      if (type === 'number') {
        if (value === '' as any) return ''
        // Preserve 0 explicitly; otherwise allow empty string while typing
        if (typeof value === 'number') return Number.isFinite(value) ? value : ''
        return value ?? ''
      }
      return value ?? ''
    })()

    const handleRef = React.useCallback((node: HTMLInputElement | null) => {
      for (const target of [ref, inputRef]) {
        if (typeof target === 'function') target(node)
        else if (target) (target as React.MutableRefObject<HTMLInputElement | null>).current = node
      }
    }, [ref, inputRef])

    return (
      <div className={cn('space-y-1', containerClassName)}>
        {label && <FieldLabel htmlFor={fieldId} required={required}>{label}</FieldLabel>}
        <div className={cn('relative', label ? '!mt-2' : 'mt-1')}>
          {icon && (
            <span className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-muted-foreground [&>svg]:h-4 [&>svg]:w-4">
              {icon}
            </span>
          )}
          <Input
            ref={handleRef}
            id={fieldId}
            name={name}
            type={inputType}
            value={displayValue}
            readOnly={readOnly}
            autoComplete={autoComplete}
            inputMode={inputMode}
            aria-required={required || undefined}
            {...describe}
            {...(type === 'number' && stayInField)}
            onChange={(e) => {
              // Fields registered in react-hook-form (they have a name) need the event to know which one changed
              if (type === 'number' && !name) onChange?.(e.target.value as never)
              else onChange?.(readableAsText(e) as never)
            }}
            onBlur={onBlur}
            onFocus={(e) => {
              // Facilita reemplazar el 0 inicial. En un texto borraría lo escrito con la primera letra.
              if (type === 'number') e.target.select()
            }}
            placeholder={type === 'date' ? undefined : placeholder}
            disabled={disabled}
            min={min ?? (type === 'date' ? DATE_LIMITS.min : undefined)}
            max={max ?? (type === 'date' ? DATE_LIMITS.max : undefined)}
            step={step}
            className={cn(
              'h-11 sm:h-12 focus:border-primary focus:ring-primary',
              icon && 'pl-10',
              type === 'password' && 'pr-12',
              type === 'date' && 'cursor-pointer',
              error && 'border-destructive focus:ring-destructive',
              className
            )}
          />
          {/* For date inputs, rely on the native calendar indicator only (no extra icon) */}
          {type === 'password' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="absolute right-0 top-1/2 h-10 -translate-y-1/2 px-3 py-2 hover:bg-transparent active:scale-100"
              onClick={() => setShowPassword(!showPassword)}
              disabled={disabled}
              aria-label={showPassword ? t('hidePassword') : t('showPassword')}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4 text-muted-foreground" />
              ) : (
                <Eye className="h-4 w-4 text-muted-foreground" />
              )}
            </Button>
          )}
        </div>
        <FieldNote errorId={errorId} helpId={helpId} error={error} helperText={helperText} />
      </div>
    );
  })
);

interface TextareaFieldProps extends BaseFieldProps {
  placeholder?: string;
  value?: string;
  onChange?: (valueOrEvent: string | React.ChangeEvent<HTMLTextAreaElement>) => void;
  rows?: number;
  name?: string;
  onBlur?: React.FocusEventHandler<HTMLTextAreaElement>;
}

// PERFORMANCE: Wrapped in React.memo and forwardRef for React Hook Form compatibility
export const TextareaField = React.memo(
  React.forwardRef<HTMLTextAreaElement, TextareaFieldProps>(function TextareaField({
    id,
    label,
    error,
    helperText,
    required,
    disabled,
    className,
    containerClassName,
    placeholder,
    value,
    onChange,
    rows = 3,
    name,
    onBlur,
  }: TextareaFieldProps, ref) {
    const { fieldId, errorId, helpId, describe } = useFieldIds({ id, error, helperText });

    // FIX: Only pass value prop if explicitly provided (not undefined)
    // This allows react-hook-form's register() to work properly on mobile
    // When using {...form.register('field')}, value is managed internally
    const textareaProps: React.ComponentProps<typeof Textarea> = {
      ref,
      id: fieldId,
      name,
      onChange: onChange && ((e) => onChange(readableAsText(e))),
      onBlur,
      placeholder,
      disabled,
      rows,
      'aria-required': required || undefined,
      ...describe,
      className: cn(
        'mt-1',
        error && 'border-destructive focus:ring-destructive',
        className
      ),
    };

    // Only add value prop if explicitly provided (controlled mode)
    if (value !== undefined) {
      textareaProps.value = value;
    }

    return (
      <div className={cn('space-y-1', containerClassName)}>
        {label && <FieldLabel htmlFor={fieldId} required={required}>{label}</FieldLabel>}
        <Textarea {...textareaProps} />
        <FieldNote errorId={errorId} helpId={helpId} error={error} helperText={helperText} />
      </div>
    );
  })
);

interface SelectOption {
  value: string;
  label: string;
}

interface SelectFieldProps extends BaseFieldProps {
  placeholder?: string;
  value: string;
  onChange?: (value: string) => void;
  options: SelectOption[];
}

// PERFORMANCE: Wrapped in React.memo to prevent unnecessary re-renders when props don't change
export const SelectField = React.memo(function SelectField({
  id,
  label,
  error,
  helperText,
  required,
  disabled,
  className,
  containerClassName,
  placeholder,
  value,
  onChange,
  options,
}: SelectFieldProps) {
  const t = useTranslations('common');
  const { fieldId, errorId, helpId, describe } = useFieldIds({ id, error, helperText });
  // A record can keep a value that is no longer in the list. An empty box would say it has none
  const isMissing = Boolean(value) && options.length > 0 && !options.some((option) => option.value === value);

  return (
    <div className={cn('space-y-1', containerClassName)}>
      {label && <FieldLabel htmlFor={fieldId} required={required}>{label}</FieldLabel>}
      <Select value={value} onValueChange={onChange || (() => { })} disabled={disabled}>
        <SelectTrigger
          id={fieldId}
          {...describe}
          className={cn(
            '!mt-2 w-full sm:h-12',
            error && 'border-destructive focus:ring-destructive',
            className
          )}
        >
          <SelectValue placeholder={placeholder || t('select')} />
        </SelectTrigger>
        <SelectContent>
          {isMissing && <SelectItem value={value}>{value}</SelectItem>}
          {options.length === 0 ? (
            <div className="px-2 py-6 text-center text-sm text-muted-foreground">
              {t('noResults')}
            </div>
          ) : (
            options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
      <FieldNote errorId={errorId} helpId={helpId} error={error} helperText={helperText} />
    </div>
  );
});

// Grid wrapper for responsive form layouts
interface FormGridProps {
  children: React.ReactNode;
  columns?: 1 | 2 | 3 | 4;
  className?: string;
}

export function FormGrid({ children, columns = 2, className }: FormGridProps) {
  const gridClass = {
    1: 'grid-cols-1',
    2: 'grid-cols-1 sm:grid-cols-2',
    3: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3',
    4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
  }[columns];

  return (
    <div className={cn(`grid ${gridClass} gap-4`, className)}>
      {children}
    </div>
  );
}

// Section wrapper for form organization
interface FormSectionProps {
  title?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

export function FormSection({ title, description, children, className }: FormSectionProps) {
  return (
    <div className={cn('space-y-4', className)}>
      {(title || description) && (
        <div className="pb-2 border-b">
          {title && <h3 className="text-lg font-semibold">{title}</h3>}
          {description && <p className="text-sm text-muted-foreground mt-1">{description}</p>}
        </div>
      )}
      {children}
    </div>
  );
}
