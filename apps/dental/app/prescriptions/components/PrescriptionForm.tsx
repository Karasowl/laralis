'use client'

import { useWatch, type FieldPath, type UseFormReturn } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import type { PrescriptionFormData } from '../prescription-form-values'
import { MedicationFields } from './MedicationFields'
import { PatientPicker, type PatientList } from './PatientPicker'
import { PrescriptionField } from './PrescriptionField'

interface PrescriptionFormProps {
  form: UseFormReturn<PrescriptionFormData>
  patients: PatientList
}

export function PrescriptionForm({ form, patients }: PrescriptionFormProps) {
  const t = useTranslations('prescriptions')
  const tMessage = useTranslations()
  const patientId = useWatch({ control: form.control, name: 'patient_id' })

  const errorText = (field: FieldPath<PrescriptionFormData>) => {
    const message = form.getFieldState(field, form.formState).error?.message
    return message ? tMessage(message) : undefined
  }
  const field = (name: Exclude<FieldPath<PrescriptionFormData>, 'items' | `items.${string}`>) => ({
    registration: form.register(name),
    error: errorText(name),
  })

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <PatientPicker
          id="prescription-patient"
          label={t('fields.patient')}
          patients={patients}
          value={patientId}
          onChange={(value) => form.setValue('patient_id', value, { shouldDirty: true, shouldValidate: true })}
          error={errorText('patient_id')}
          required
        />
        <PrescriptionField
          label={t('fields.date')}
          type="date"
          required
          // Another day can also make right, or wrong, the day it is valid until
          registration={form.register('prescription_date', { deps: 'valid_until' })}
          error={errorText('prescription_date')}
        />
      </div>

      <div className="space-y-4">
        <h4 className="text-sm font-medium text-muted-foreground">{t('form.prescriber_info')}</h4>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <PrescriptionField
            label={t('fields.prescriber_name')}
            placeholder={t('placeholders.prescriber_name')}
            required
            {...field('prescriber_name')}
          />
          <PrescriptionField
            label={t('fields.prescriber_license')}
            placeholder={t('placeholders.prescriber_license')}
            {...field('prescriber_license')}
          />
          <PrescriptionField
            label={t('fields.prescriber_specialty')}
            placeholder={t('placeholders.prescriber_specialty')}
            {...field('prescriber_specialty')}
          />
        </div>
      </div>

      <PrescriptionField label={t('fields.diagnosis')} placeholder={t('placeholders.diagnosis')} {...field('diagnosis')} />

      <MedicationFields form={form} errorText={errorText} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <PrescriptionField label={t('fields.valid_until')} type="date" {...field('valid_until')} />
        <PrescriptionField
          label={t('fields.notes')}
          placeholder={t('placeholders.notes')}
          hint={t('form.in_pdf_hint')}
          multiline
          {...field('notes')}
        />
      </div>
    </div>
  )
}
