'use client'

import * as React from 'react'
import { ListChecks, Plus, Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { flushSync } from 'react-dom'
import { Controller, useFieldArray, useFormContext, useWatch } from 'react-hook-form'
import { LoadFailedLine } from '@/components/pricing/LoadFailedLine'
import { useDoubleTapGuard } from '@/components/pricing/use-double-tap-guard'
import { useFieldError } from '@/components/pricing/use-field-error'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SelectWithCreate } from '@/components/ui/select-with-create'
import { cn } from '@/lib/utils'
import type { RecipeDraftLine } from './service-draft'
import type { ClinicSupplies, SupplyOption } from './use-recipe-supplies'

export const EMPTY_LINE: RecipeDraftLine = { supply_id: '', quantity: '1' }

interface RecipeLinesProps {
  options: SupplyOption[]
  clinicSupplies: ClinicSupplies
  onAddSeveral: () => void
}

/** Supplies of a service. The form around it keeps them in its "supplies" field. */
export const RecipeLines = React.memo(function RecipeLines({ options, clinicSupplies, onAddSeveral }: RecipeLinesProps) {
  const { loading, loadFailed, retry } = clinicSupplies
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const tSupplies = useTranslations('supplies')
  const fieldError = useFieldError()
  const { control } = useFormContext<{ supplies: RecipeDraftLine[] }>()
  const { fields, append, remove } = useFieldArray({ control, name: 'supplies' })
  const lines = useWatch({ control, name: 'supplies' })
  const box = React.useRef<HTMLDivElement>(null)
  const addOne = React.useRef<HTMLButtonElement>(null)
  // When a line goes away the next one takes its place, with its own button to remove it
  const leaveOutDoubleTap = useDoubleTapGuard(fields.length)

  /** Without that line, the closest control is the button that adds one. */
  const focusSupply = (index: number) => {
    const supply = box.current?.querySelectorAll<HTMLElement>('[role=combobox]')[index]
    ;(supply ?? addOne.current)?.focus()
  }

  // The button that was pressed goes away in both cases, and the keyboard would go back to the start of the window
  const retryFromNotice = () => {
    focusSupply(0)
    void retry()
  }
  const removeLine = (index: number) => {
    flushSync(() => remove(index))
    focusSupply(index)
  }

  // A service may use no material, so this only reminds of it
  if (!loading && !loadFailed && options.length === 0 && !lines.some((line) => line.supply_id)) {
    return <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">{t('no_supplies_yet')}</p>
  }

  return (
    <div ref={box} className="space-y-3">
      {loadFailed && <LoadFailedLine title={t('wizard.supplies_error')} onRetry={retryFromNotice} />}
      {fields.map((field, index) => {
        const quantityId = `recipe-quantity-${index}`
        const labelClass = cn('mb-2 block', index > 0 && 'sr-only')
        const name = options.find(({ value }) => value === lines[index]?.supply_id)?.name
        return (
          <div key={field.id} className="space-y-2" onClickCapture={leaveOutDoubleTap}>
            <div role="group" aria-label={t('fields.supply')}>
              {index === 0 && <span className="text-sm font-medium mb-2 block">{t('fields.supply')}</span>}
              <Controller
                control={control}
                name={`supplies.${index}.supply_id`}
                render={({ field: { value, onChange } }) => (
                  <SelectWithCreate
                    value={value}
                    onValueChange={onChange}
                    options={options}
                    placeholder={t('select_supply')}
                    searchPlaceholder={tSupplies('search_supply')}
                    emptyText={loading ? tCommon('loading') : loadFailed ? t('wizard.supplies_error') : tSupplies('no_supplies_found')}
                    // The whole name, because two supplies may only differ at the end
                    className="h-auto min-h-11 sm:h-auto py-2 text-left [overflow-wrap:anywhere] [&>span]:whitespace-normal"
                  />
                )}
              />
            </div>
            <Controller
              control={control}
              name={`supplies.${index}.quantity`}
              render={({ field: quantity, fieldState }) => (
                <div>
                  <Label htmlFor={quantityId} className={labelClass}>{t('fields.quantity')}</Label>
                  <div className="flex gap-2 items-center">
                    <Input
                      id={quantityId}
                      type="number"
                      inputMode="decimal"
                      step="any"
                      className={cn('max-w-[120px] h-11', fieldState.error && 'border-destructive')}
                      aria-label={name && t('wizard.quantity_of', { name })}
                      aria-invalid={Boolean(fieldState.error)}
                      aria-describedby={fieldState.error ? `${quantityId}-error` : undefined}
                      {...quantity}
                      onFocus={(event) => event.target.select()}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-11 w-11"
                      aria-label={name ? t('wizard.remove_from_recipe', { name }) : t('remove_supply')}
                      onClick={() => removeLine(index)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  {fieldState.error && (
                    <p id={`${quantityId}-error`} className="text-sm text-destructive mt-1">{fieldError(fieldState.error.message)}</p>
                  )}
                </div>
              )}
            />
          </div>
        )
      })}
      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        <Button type="button" variant="default" onClick={onAddSeveral} className="flex-1 h-12 px-4 py-3">
          <ListChecks className="h-4 w-4 mr-2" />
          {t('add_multiple_supplies_button')}
        </Button>
        <Button
          ref={addOne}
          type="button"
          variant="outline"
          onClick={() => append(EMPTY_LINE, { shouldFocus: false })}
          className="flex-1 h-12 px-4 py-3"
        >
          <Plus className="h-4 w-4 mr-2" />
          {t('add_single_supply')}
        </Button>
      </div>
    </div>
  )
})
