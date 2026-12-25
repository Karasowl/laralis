'use client'

import { useEffect, useId, type ReactNode } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { useForm } from 'react-hook-form'
import { leaveNumberOnWheel } from '@/components/pricing/leave-number-on-wheel'
import { useFieldError } from '@/components/pricing/use-field-error'
import { FormGrid, FormSection } from '@/components/ui/form-field'
import { FormModal } from '@/components/ui/form-modal'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { discountOf, discountSchema, type Discount, type DiscountDraft, type DiscountRules } from './discount-form'
import { FocusedContent } from './FocusedContent'

export interface DiscountDialogState {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Saves it. False keeps the dialog open with everything that was typed */
  onApply: (discount: Discount) => Promise<boolean>
}

interface DiscountDialogProps extends DiscountDialogState {
  title: string
  description: string
  applyLabel: string
  maxWidth: 'lg' | '2xl'
  initial: DiscountDraft
  rules: DiscountRules
  notice?: (draft: DiscountDraft) => ReactNode
  preview: (draft: DiscountDraft) => ReactNode
}

const LABEL = 'mb-2 block'
const AFFIX = 'pointer-events-none absolute top-1/2 -translate-y-1/2 text-sm text-muted-foreground'

/** The form that the discount of one service and the discount of all of them share. */
export function DiscountDialog({
  open,
  onOpenChange,
  onApply,
  title,
  description,
  applyLabel,
  maxWidth,
  initial,
  rules,
  notice,
  preview,
}: DiscountDialogProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const fieldError = useFieldError()
  const id = useId()
  const form = useForm<DiscountDraft>({ resolver: zodResolver(discountSchema(rules)), defaultValues: initial })
  const draft = form.watch()
  const type = draft.discount_type

  // Each time it starts with the stored discount, not with what somebody left half typed
  useEffect(() => {
    if (open) form.reset(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const submit = form.handleSubmit(async (values) => {
    if ((await onApply(discountOf(values))) !== false) onOpenChange(false)
  })

  const errorOf = (name: keyof DiscountDraft) => fieldError(form.formState.errors[name]?.message)
  const errorProps = (name: keyof DiscountDraft) =>
    errorOf(name) ? { 'aria-invalid': true, 'aria-describedby': `${id}-${name}-error` } : {}
  const errorText = (name: keyof DiscountDraft) =>
    errorOf(name) && <p id={`${id}-${name}-error`} className="text-sm text-destructive mt-1">{errorOf(name)}</p>

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      onSubmit={submit}
      maxWidth={maxWidth}
      // On a short screen the fields give up height, so the buttons are never cut off.
      // The name of the service may be one long word, and it is read whole.
      className="flex flex-col [overflow-wrap:anywhere]"
      cancelLabel={tCommon('cancel')}
      submitLabel={type === 'none' && rules.removable ? t('remove_discount') : applyLabel}
    >
      <FocusedContent className="space-y-6" onWheel={leaveNumberOnWheel}>
        {notice?.(draft)}

        <FormSection title={t('discount_configuration')}>
          <FormGrid columns={2}>
            <div>
              <Label htmlFor={`${id}-type`} className={LABEL}>{t('fields.discount_type')}</Label>
              <select
                id={`${id}-type`}
                // The amount follows other rules with each kind, so its error has to be worked out again
                {...form.register('discount_type', { deps: ['discount_value'] })}
                {...errorProps('discount_type')}
                className="flex h-11 w-full rounded-md border border-border bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="none">{t('discount_types.none')}</option>
                <option value="percentage">{t('discount_types.percentage')}</option>
                <option value="fixed">{t('discount_types.fixed')}</option>
              </select>
              {errorText('discount_type')}
            </div>

            {type !== 'none' && (
              <div>
                <Label htmlFor={`${id}-value`} className={LABEL}>
                  {type === 'percentage' ? t('fields.discount_percentage') : t('fields.discount_amount')}
                </Label>
                <div className="relative">
                  {type === 'fixed' && <span className={cn(AFFIX, 'left-3')}>$</span>}
                  <Input
                    id={`${id}-value`}
                    type="number"
                    inputMode="decimal"
                    step="any"
                    placeholder={type === 'percentage' ? '10' : '50'}
                    className={cn('border-border', type === 'fixed' ? 'pl-8' : 'pr-8')}
                    {...form.register('discount_value')}
                    {...errorProps('discount_value')}
                  />
                  {type === 'percentage' && <span className={cn(AFFIX, 'right-3')}>%</span>}
                </div>
                {errorText('discount_value')}
              </div>
            )}
          </FormGrid>

          {type !== 'none' && (
            <div>
              <Label htmlFor={`${id}-reason`} className={LABEL}>{t('fields.discount_reason')}</Label>
              <Textarea
                id={`${id}-reason`}
                rows={2}
                className="min-h-[60px] border-border"
                placeholder={t('discount_reason_placeholder')}
                aria-describedby={`${id}-reason-help`}
                {...form.register('discount_reason')}
                {...errorProps('discount_reason')}
              />
              {errorText('discount_reason')}
              <p id={`${id}-reason-help`} className="text-xs text-muted-foreground mt-1">{t('discount_reason_helper')}</p>
            </div>
          )}
        </FormSection>

        {type !== 'none' && preview(draft)}
      </FocusedContent>
    </FormModal>
  )
}
