'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useFieldError } from '@/components/pricing/use-field-error'
import { Button } from '@/components/ui/button'
import { useProblemText } from './use-problem-text'
import type { NewSupplyForm } from './use-new-supply-form'
import type { Recipe } from './use-recipe'
import { WizardField } from './WizardField'
import { WizardForm } from './WizardForm'

interface QuickSupplyFormProps {
  form: NewSupplyForm
  /** The person tried to go on without adding what is written here */
  reminded: boolean
  onCreate: Recipe['createSupply']
  onAdded: () => void
}

/** A supply that the clinic did not have. It is stored in the catalog and goes into the recipe. */
export function QuickSupplyForm({ form, reminded, onCreate, onAdded }: QuickSupplyFormProps) {
  const t = useTranslations()
  const fieldError = useFieldError()
  const problemText = useProblemText()
  const [problem, setProblem] = useState<string | null>(null)
  const [added, setAdded] = useState<string | null>(null)
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = form

  const add = handleSubmit(async (supply) => {
    setProblem(null)
    setAdded(null)
    const result = await onCreate(supply)
    if (!result.ok) return setProblem(problemText(result, t('supplies.saveError')))
    setAdded(t(result.data.existed ? 'services.wizard.supply_existed' : 'services.wizard.supply_added', { name: supply.name }))
    reset()
    onAdded()
  })
  const warning = problem ?? (reminded ? t('services.wizard.supply_not_added') : null)

  return (
    <WizardForm
      onSubmit={add}
      onChange={() => setProblem(null)}
      busy={isSubmitting}
      className="space-y-3 border-t border-border pt-3"
      aria-label={t('services.wizard.new_supply')}
    >
      <p className="text-sm font-medium">{t('services.wizard.new_supply')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <WizardField label={t('supplies.name')} placeholder={t('services.supplyNamePlaceholder')} error={fieldError(errors.name?.message)} {...register('name')} />
        <WizardField label={t('supplies.presentation')} placeholder={t('services.supplyPresentationPlaceholder')} error={fieldError(errors.presentation?.message)} {...register('presentation')} />
        <WizardField label={t('supplies.pricePerPresentation')} type="number" inputMode="decimal" step="any" placeholder="0" error={fieldError(errors.price_pesos?.message)} {...register('price_pesos')} />
        <div className="space-y-1">
          <WizardField label={t('supplies.form.portions')} type="number" inputMode="numeric" placeholder="0" error={fieldError(errors.portions?.message)} {...register('portions')} />
          <p className="text-xs text-muted-foreground">{t('supplies.form.portionsHelp')}</p>
        </div>
      </div>
      {warning && <p role="alert" className="text-sm text-destructive">{warning}</p>}
      {added && !warning && <p role="status" className="text-sm text-muted-foreground break-words">{added}</p>}
      <div className="flex justify-end">
        <Button type="submit" className="aria-disabled:opacity-50" aria-disabled={isSubmitting}>{t(isSubmitting ? 'common.saving' : 'common.add')}</Button>
      </div>
    </WizardForm>
  )
}
