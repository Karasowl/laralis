'use client'

import { useEffect, useRef } from 'react'
import { useForm, type Resolver } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { ChangedMeanwhile } from '@/app/treatments/components/ChangedMeanwhile'
import { useCarefulClose } from '@/app/treatments/components/DiscardDialog'
import { withCurrentOption } from '@/app/treatments/components/PickerField'
import { useSavedValues } from '@/app/treatments/components/use-saved-values'
import { FIT_SCREEN, useLastShown, useWindowFocus } from '@/app/treatments/components/window-helpers'
import { FormModal } from '@/components/ui/form-modal'
import type { PrescriptionSaveResult } from '@/hooks/use-prescriptions'
import { personName } from '@/lib/patients/patient-options'
import type { Prescription } from '@/lib/types'
import { getLocalDateISO } from '@/lib/utils'
import {
  emptyPrescriptionForm,
  prescriptionFormSchema,
  prescriptionToFormValues,
  savedDay,
  toFormMedication,
  toUpdatePayload,
  type PrescriptionChanges,
  type PrescriptionFormData,
} from '../prescription-form-values'
import { describeMedication } from '../prescription-list'
import type { PatientList } from './PatientPicker'
import { PrescriptionForm } from './PrescriptionForm'

export type PrescriptionDialogTarget = { kind: 'create' } | { kind: 'edit'; prescription: Prescription }

interface PrescriptionDialogProps {
  /** What to write or correct, or null while it is closed */
  target: PrescriptionDialogTarget | null
  onClose: () => void
  patients: PatientList
  onCreate: (prescription: PrescriptionFormData, requestId?: string) => Promise<PrescriptionSaveResult>
  onUpdate: (id: string, changes: PrescriptionChanges) => Promise<PrescriptionSaveResult>
}

export function PrescriptionDialog({ target, onClose, patients, onCreate, onUpdate }: PrescriptionDialogProps) {
  const t = useTranslations()
  const shown = useLastShown(target)
  const editing = shown?.kind === 'edit' ? shown.prescription : null
  const dayBefore = editing ? savedDay(editing) : undefined
  const resolver: Resolver<PrescriptionFormData> = (values, context, options) =>
    zodResolver(prescriptionFormSchema(dayBefore))(values, context, options)
  const form = useForm<PrescriptionFormData>({
    resolver,
    defaultValues: emptyPrescriptionForm(getLocalDateISO()),
    shouldFocusError: false,
  })
  const { isSubmitting, submitCount } = form.formState
  const { maybeSaved, changed, openWith, hasChanges, addSent, showChanged } = useSavedValues(form)
  /** The same one if the form is sent again, so it is not saved twice */
  const requestId = useRef<string>()
  const fields = useRef<HTMLDivElement>(null)
  const { requestClose, question } = useCarefulClose({ isSaving: isSubmitting, hasChanges, onClose })
  useWindowFocus(target !== null)

  useEffect(() => {
    if (!target) return
    openWith(target.kind === 'edit'
      ? prescriptionToFormValues(target.prescription)
      : emptyPrescriptionForm(getLocalDateISO()))
    requestId.current = crypto.randomUUID?.()
    // Somebody may have been registered since this screen was opened
    if (!patients.loading) patients.reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  // To the first field that is wrong, once its message is on screen and has moved what is below
  useEffect(() => {
    const wrong = fields.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"] button')
    wrong?.scrollIntoView({ block: 'center' })
    wrong?.focus({ preventScroll: true })
  }, [submitCount])

  const ownPatient = editing && {
    value: editing.patient_id,
    label: personName(editing.patient) || t('common.notAvailable'),
  }

  const nameOf = (id: string) =>
    patients.options.find(({ value }) => value === id)?.label ?? t('treatments.errors.anotherPatient')

  const save = async (values: PrescriptionFormData): Promise<PrescriptionSaveResult> => {
    if (!editing) return onCreate(values, requestId.current)
    const changes = toUpdatePayload(values, maybeSaved.current)
    return Object.keys(changes).length > 0 ? onUpdate(editing.id, changes) : { ok: true }
  }

  const submit = form.handleSubmit(async (values) => {
    const { ok, isLost, changed: now } = await save(values)
    if (ok) return onClose()
    if (isLost) addSent(values)
    if (now) showChanged({ ...now, ...(now.items && { items: now.items.map(toFormMedication) }) } as Partial<PrescriptionFormData>)
  })

  return (
    <>
      <FormModal
        open={target !== null}
        onOpenChange={(open) => !open && requestClose()}
        asksToDiscard={false}
        title={t(editing ? 'prescriptions.modal.edit_title' : 'prescriptions.modal.create_title')}
        description={editing ? editing.prescription_number : t('prescriptions.modal.create_description')}
        onSubmit={submit}
        isSubmitting={isSubmitting}
        cancelLabel={t('common.cancel')}
        submitLabel={t('common.save')}
        maxWidth="2xl"
        className={FIT_SCREEN}
      >
        <ChangedMeanwhile
          patient={changed?.patient_id && nameOf(changed.patient_id)}
          texts={[
            [t('prescriptions.fields.diagnosis'), changed?.diagnosis],
            [t('prescriptions.fields.medications'), changed?.items?.map(describeMedication).join('\n')],
            [t('prescriptions.fields.notes'), changed?.notes],
          ]}
        />
        <div ref={fields}>
          <PrescriptionForm
            form={form}
            patients={{ ...patients, options: withCurrentOption(patients.options, ownPatient) }}
            dayBefore={dayBefore}
          />
        </div>
      </FormModal>

      {question}
    </>
  )
}
