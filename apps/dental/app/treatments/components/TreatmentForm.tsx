'use client'

import { useMemo } from 'react'
import { useWatch, type UseFormReturn } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { FormGrid, FormSection, SelectField, TextareaField } from '@/components/ui/form-field'
import { SelectWithCreate, type SelectOption } from '@/components/ui/select-with-create'
import { cn } from '@/lib/utils'
import type { TreatmentFormData } from '../treatment-form-values'
import { FIELD_HEIGHT, ListNotUpdated, PICKER_CLASS, PickerField } from './PickerField'
import { PendingBalanceFields, PriceFields } from './PricingFields'
import { ScheduleFields } from './ScheduleFields'
import { keepNumber } from './window-helpers'

interface TreatmentFormProps {
  form: UseFormReturn<TreatmentFormData>
  patients: SelectOption[]
  services: SelectOption[]
  /** The lists are still on their way: an empty list would look like there is nobody */
  loadingOptions: boolean
  optionsFailed: boolean
  onReloadOptions: () => void
  /** Cost of the treatment for the duration in the form */
  costCents: number
  /** The treatment being edited. Its service stays as it was saved */
  editingId?: string
  /** Names this form. When it is a new one, what it saved may be there already */
  requestId: { current?: string }
  readOnly: boolean
  /** The money was given back: its price, what is owed and its state stay as they are */
  isRefunded: boolean
  onServiceChange: (serviceId: string) => void
  onMinutesChange: (minutes: number | undefined) => void
  /** Missing when this person may not add them */
  onCreatePatient?: (data: any) => Promise<SelectOption>
  onCreateService?: (data: any) => Promise<SelectOption>
  onServiceCreated: (option: SelectOption) => void
}

export function TreatmentForm({
  form,
  patients,
  services,
  loadingOptions,
  optionsFailed,
  onReloadOptions,
  costCents,
  editingId,
  requestId,
  readOnly,
  isRefunded,
  onServiceChange,
  onMinutesChange,
  onCreatePatient,
  onCreateService,
  onServiceCreated,
}: TreatmentFormProps) {
  const t = useTranslations()
  const isEditing = editingId !== undefined
  const patientId = useWatch({ control: form.control, name: 'patient_id' })
  const serviceId = useWatch({ control: form.control, name: 'service_id' })
  const status = useWatch({ control: form.control, name: 'status' })
  const notes = form.register('notes')
  const { errors } = form.formState

  const errorText = (field: keyof TreatmentFormData) => {
    const message = errors[field]?.message
    return message ? t(message) : undefined
  }
  const serviceName = services.find((service) => service.value === serviceId)?.label
  const statusOptions = useMemo(() => (['pending', 'completed', 'cancelled'] as const).map((value) => ({
    value,
    label: t(`treatments.states.${isRefunded ? 'refunded' : value}`),
  })), [isRefunded, t])

  return (
    <fieldset
      disabled={readOnly}
      onWheel={keepNumber}
      // To be read, with the same contrast as always
      className={cn('min-w-0 space-y-6', readOnly && 'pointer-events-none [&_:disabled]:opacity-100')}
    >
      <FormSection title={t('treatments.patientAndService')}>
        {optionsFailed && !readOnly && (
          <ListNotUpdated message={t('treatments.errors.optionsNotUpdated')} onRetry={onReloadOptions} />
        )}
        <FormGrid columns={2}>
          <PickerField id="treatment-patient_id" label={t('treatments.fields.patient')} error={errorText('patient_id')} required>
            <SelectWithCreate
              value={patientId}
              onValueChange={(value) => form.setValue('patient_id', value, { shouldDirty: true, shouldValidate: true })}
              options={patients}
              placeholder={loadingOptions ? t('common.loading') : t('treatments.selectPatient')}
              disabled={loadingOptions && patients.length === 0}
              className={PICKER_CLASS}
              canCreate={onCreatePatient !== undefined}
              createLabel={t('patients.addPatient')}
              entityName={t('entities.patient')}
              createDialogTitle={t('patients.create_title')}
              createDialogDescription={t('patients.create_quick_description')}
              createFields={[
                { name: 'first_name', label: t('fields.first_name'), type: 'text', required: true },
                { name: 'last_name', label: t('fields.last_name'), type: 'text', required: true },
                { name: 'phone', label: t('fields.phone'), type: 'tel', required: false },
              ]}
              onCreateSubmit={onCreatePatient}
            />
          </PickerField>

          <PickerField id="treatment-service_id" label={t('treatments.fields.service')} error={errorText('service_id')} required>
            <SelectWithCreate
              value={serviceId}
              onValueChange={onServiceChange}
              options={services}
              placeholder={loadingOptions ? t('common.loading') : t('treatments.selectService')}
              disabled={isEditing || (loadingOptions && services.length === 0)}
              className={PICKER_CLASS}
              canCreate={!isEditing && onCreateService !== undefined}
              createLabel={t('services.addService')}
              entityName={t('entities.service')}
              createMode="serviceWizard"
              createDialogTitle={t('services.create_title')}
              createDialogDescription={t('services.create_quick_description')}
              onCreatedOption={onServiceCreated}
              createFields={[
                { name: 'name', label: t('fields.name'), type: 'text', required: true },
                { name: 'est_minutes', label: t('fields.duration'), type: 'number', placeholder: '30', required: true },
              ]}
              onCreateSubmit={onCreateService}
            />
            {isEditing && (
              <div className="mt-3 rounded-md border border-dashed border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
                <p className="font-semibold">{t('treatments.serviceLockedTitle')}</p>
                <p>{t('treatments.serviceLockedMessage', { service: serviceName || t('common.notAvailable') })}</p>
              </div>
            )}
          </PickerField>
        </FormGrid>
      </FormSection>

      <FormSection title={t('treatments.treatmentDetails')}>
        <ScheduleFields
          form={form}
          showQuantityField={!isEditing}
          treatmentId={editingId}
          requestId={requestId}
          readOnly={readOnly}
          onMinutesChange={onMinutesChange}
          errorText={errorText}
        />
        <PriceFields form={form} costCents={costCents} errorText={errorText} disabled={isRefunded} />
        <SelectField
          id="treatment-status"
          label={t('treatments.fields.status')}
          value={status}
          onChange={(value) => form.setValue('status', value as TreatmentFormData['status'], {
            shouldDirty: true,
            shouldValidate: true,
          })}
          options={statusOptions}
          placeholder={t('treatments.selectStatus')}
          className={FIELD_HEIGHT}
          error={errorText('status')}
          helperText={isRefunded ? t('treatments.refund.alreadyRefunded') : undefined}
          disabled={isRefunded}
          required
        />
      </FormSection>

      {!isRefunded && <PendingBalanceFields form={form} errorText={errorText} />}

      <FormSection title={t('treatments.additionalInformation')}>
        <TextareaField
          id="treatment-notes"
          label={t('treatments.fields.notes')}
          {...notes}
          onChange={(event) => typeof event !== 'string' && notes.onChange(event)}
          placeholder={t('treatments.notesPlaceholder')}
          rows={3}
        />
      </FormSection>
    </fieldset>
  )
}
