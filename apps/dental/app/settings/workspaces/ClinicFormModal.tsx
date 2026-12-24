'use client'

import { useEffect } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { FormGrid, InputField, SelectField } from '@/components/ui/form-field'
import { FormModal } from '@/components/ui/form-modal'
import { SUPPORTED_CURRENCIES, SUPPORTED_LOCALES } from '@/hooks/use-clinic-currency'

export interface Clinic {
  id: string
  workspace_id: string
  name: string
  address?: string | null
  phone?: string | null
  email?: string | null
  currency?: string | null
  locale?: string | null
}

const clinicSchema = z.object({
  name: z.string().trim().min(1, 'nameRequired'),
  address: z.string().trim(),
  phone: z.string().trim(),
  email: z.string().trim().email('emailInvalid').or(z.literal('')),
  currency: z.string(),
  locale: z.string(),
})

export type ClinicFormValues = z.infer<typeof clinicSchema>

const valuesOf = (clinic: Clinic | null): ClinicFormValues => ({
  name: clinic?.name ?? '',
  address: clinic?.address ?? '',
  phone: clinic?.phone ?? '',
  email: clinic?.email ?? '',
  currency: clinic?.currency ?? 'MXN',
  locale: clinic?.locale ?? 'es-MX',
})

interface ClinicFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The clinic to edit, or null to create one. */
  clinic: Clinic | null
  onSubmit: (values: ClinicFormValues) => Promise<void>
}

export function ClinicFormModal({ open, onOpenChange, clinic, onSubmit }: ClinicFormModalProps) {
  const t = useTranslations('settings.places')
  const tFields = useTranslations('settings.clinics.fields')
  const tCommon = useTranslations('common')
  const form = useForm<ClinicFormValues>({ resolver: zodResolver(clinicSchema), defaultValues: valuesOf(clinic) })
  const { errors, isSubmitting } = form.formState

  useEffect(() => {
    if (open) form.reset(valuesOf(clinic))
  }, [open, clinic, form])

  const errorOf = (field: 'name' | 'email') => {
    const message = errors[field]?.message
    return message ? t(`errors.${message}`) : undefined
  }

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={t(clinic ? 'editClinic' : 'createClinic')}
      submitLabel={t(clinic ? 'saveClinic' : 'createClinic')}
      cancelLabel={tCommon('cancel')}
      isSubmitting={isSubmitting}
      onSubmit={form.handleSubmit(onSubmit)}
      maxWidth="md"
    >
      <div className="space-y-4">
        <FormGrid columns={1}>
          <InputField
            id="clinic-name"
            label={tFields('name')}
            required
            error={errorOf('name')}
            {...form.register('name')}
          />
          <InputField id="clinic-address" label={tFields('address')} {...form.register('address')} />
          <InputField id="clinic-phone" label={tFields('phone')} {...form.register('phone')} />
          <InputField id="clinic-email" label={tFields('email')} error={errorOf('email')} {...form.register('email')} />
        </FormGrid>
        <FormGrid columns={2}>
          <Controller
            control={form.control}
            name="currency"
            render={({ field }) => (
              <SelectField
                label={tFields('currency')}
                value={field.value}
                onChange={field.onChange}
                options={SUPPORTED_CURRENCIES.map(({ value, label }) => ({ value, label }))}
              />
            )}
          />
          <Controller
            control={form.control}
            name="locale"
            render={({ field }) => (
              <SelectField
                label={tFields('locale')}
                value={field.value}
                onChange={field.onChange}
                options={SUPPORTED_LOCALES.map(({ value, label }) => ({ value, label }))}
              />
            )}
          />
        </FormGrid>
      </div>
    </FormModal>
  )
}
