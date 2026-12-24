'use client'

import { useCallback, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useFieldError } from '@/components/pricing/use-field-error'
import { Button } from '@/components/ui/button'
import { basicsSchema, type ServiceBasics } from './quick-service'
import { WizardField } from './WizardField'
import { WizardForm } from './WizardForm'

interface BasicsStepProps {
  basics: ServiceBasics
  /** The name that another service already has */
  takenName?: string
  /** Without it the markup is the one that the app proposes */
  canSetPrices: boolean
  onNext: (basics: ServiceBasics) => void
  onCancel: () => void
}

/** Name, minutes and markup of the new service. */
export function BasicsStep({ basics, takenName, canSetPrices, onNext, onCancel }: BasicsStepProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const fieldError = useFieldError()
  const { register, handleSubmit, setError, clearErrors, formState: { errors } } = useForm<ServiceBasics>({
    resolver: zodResolver(basicsSchema),
    defaultValues: basics,
  })

  const refuseName = useCallback(
    () => setError('name', { message: 'services.errors.duplicate_name' }, { shouldFocus: true }),
    [setError]
  )
  useEffect(() => {
    if (takenName) refuseName()
  }, [takenName, refuseName])

  return (
    <WizardForm onSubmit={handleSubmit((typed) => (typed.name === takenName ? refuseName() : onNext(typed)))}>
      <WizardField
        label={t('name')}
        placeholder={t('servicePlaceholder')}
        error={fieldError(errors.name?.message)}
        {...register('name', { onChange: () => clearErrors('name') })}
      />
      <WizardField
        label={t('estMinutes')}
        type="number"
        inputMode="numeric"
        error={fieldError(errors.minutes?.message)}
        {...register('minutes')}
      />
      {canSetPrices && (
        <WizardField
          label={t('fields.margin_pct')}
          type="number"
          inputMode="decimal"
          step="any"
          error={fieldError(errors.markup?.message)}
          {...register('markup')}
        />
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>{tCommon('cancel')}</Button>
        <Button type="submit">{tCommon('next')}</Button>
      </div>
    </WizardForm>
  )
}
