'use client'

import type { UseFormReturn } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { FIELD_HEIGHT } from '@/app/treatments/components/PickerField'
import { FormGrid, FormSection, InputField, TextareaField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { PatientOrigins } from '@/hooks/use-patients'
import type { Patient } from '@/lib/types'
import { cn } from '@/lib/utils'
import type { ZPatientForm } from '@/lib/zod'
import { needsLastName } from '../patient-form-values'
import { PatientOriginFields } from './PatientOriginFields'

interface PatientFormUnifiedProps {
  form: UseFormReturn<ZPatientForm>
  /** Everyone who may have referred this patient */
  patients: Patient[]
  origins: PatientOrigins
  /** The patient being edited */
  patient?: Patient
}

export function PatientFormUnified({ form, patients, origins, patient }: PatientFormUnifiedProps) {
  const t = useTranslations()
  const { register, formState: { errors } } = form
  const notes = register('notes')

  const errorText = (name: keyof ZPatientForm) => {
    const message = errors[name]?.message
    return message ? t(message) : undefined
  }

  /** What every box of the form has. Typing in one of them does not repaint the rest */
  const field = (name: keyof ZPatientForm) => ({
    id: `patient-${name}`,
    label: t(`patients.fields.${name}`),
    className: FIELD_HEIGHT,
    error: errorText(name),
    ...register(name),
  })

  return (
    <div className="space-y-6" data-cy="pf-unified-v2">
      <FormSection title={t('patients.personal_information')}>
        <FormGrid columns={2}>
          <InputField {...field('first_name')} required />
          <InputField {...field('last_name')} required={needsLastName(patient)} />
          <InputField type="email" {...field('email')} />
          <div className="space-y-1">
            <Label htmlFor="patient-phone" className="text-xs font-medium sm:text-sm">
              {t('patients.fields.phone')}
            </Label>
            <Input
              id="patient-phone"
              // Opens the numeric keyboard on the phone
              type="tel"
              className={cn('!mt-2 border-border bg-background/50', FIELD_HEIGHT)}
              {...register('phone')}
            />
          </div>
          <InputField type="date" {...field('birth_date')} />
          <div className="space-y-1">
            <Label htmlFor="patient-gender" className="text-xs font-medium sm:text-sm">
              {t('patients.fields.gender')}
            </Label>
            <select
              id="patient-gender"
              className={cn('!mt-2 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary', FIELD_HEIGHT)}
              {...register('gender')}
            >
              <option value="">{t('patients.select_gender')}</option>
              {(['male', 'female', 'other'] as const).map((gender) => (
                <option key={gender} value={gender}>{t(`patients.gender.${gender}`)}</option>
              ))}
            </select>
          </div>
        </FormGrid>
      </FormSection>

      <FormSection title={t('patients.address_information')}>
        <FormGrid columns={1}>
          <InputField {...field('address')} />
        </FormGrid>
        <FormGrid columns={2}>
          <InputField {...field('city')} />
          <InputField {...field('postal_code')} />
        </FormGrid>
      </FormSection>

      <FormSection title={t('patients.acquisition_information')}>
        <FormGrid columns={2}>
          <InputField type="date" {...field('first_visit_date')} />
          <PatientOriginFields
            form={form}
            patients={patients}
            origins={origins}
            patient={patient}
            campaignError={errorText('campaign_id')}
          />
        </FormGrid>

        <TextareaField
          id="patient-notes"
          label={t('patients.fields.notes')}
          {...notes}
          onChange={(event) => typeof event !== 'string' && notes.onChange(event)}
          placeholder={t('patients.notes_placeholder')}
          rows={3}
        />
      </FormSection>
    </div>
  )
}
