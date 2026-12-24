'use client'

import { useEffect, useRef, type FormEvent } from 'react'
import { useForm, type Resolver } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { ChangedMeanwhile } from '@/app/treatments/components/ChangedMeanwhile'
import { useCarefulClose } from '@/app/treatments/components/DiscardDialog'
import { focusField } from '@/app/treatments/components/PickerField'
import { useSavedValues } from '@/app/treatments/components/use-saved-values'
import { CALM_MESSAGES, FIT_SCREEN, useLastShown, useWindowFocus } from '@/app/treatments/components/window-helpers'
import { FormModal } from '@/components/ui/form-modal'
import { usePatientOrigins, type PatientSaveResult } from '@/hooks/use-patients'
import type { Patient } from '@/lib/types'
import { getLocalDateISO } from '@/lib/utils'
import type { ZPatientForm } from '@/lib/zod'
import {
  emptyPatientForm,
  errorsOfChanges,
  isMissingCampaign,
  patientFormSchema,
  patientToFormValues,
  toPatientChanges,
  type PatientChanges,
} from '../patient-form-values'
import { PatientFormUnified } from './PatientFormUnified'

/** Without a patient it is a new one */
export interface PatientDialogTarget {
  patient?: Patient
}

interface PatientDialogProps {
  /** Null while it is closed */
  target: PatientDialogTarget | null
  onClose: () => void
  /** Everyone in the clinic, to say who referred this patient */
  patients: Patient[]
  canCreateCampaigns: boolean
  onCreate: (patient: ZPatientForm, requestId?: string) => Promise<PatientSaveResult>
  onUpdate: (id: string, changes: PatientChanges) => Promise<PatientSaveResult>
}

/** From top to bottom, to take the person to the first one that is wrong */
const FIELD_ORDER = ['first_name', 'last_name', 'email', 'birth_date', 'first_visit_date'] as const

export function PatientDialog({
  target,
  onClose,
  patients,
  canCreateCampaigns,
  onCreate,
  onUpdate,
}: PatientDialogProps) {
  const t = useTranslations()
  const origins = usePatientOrigins(target !== null, canCreateCampaigns)
  const patient = useLastShown(target)?.patient

  const resolver: Resolver<ZPatientForm> = async (values, context, options) => {
    const result = await zodResolver(patientFormSchema(patient))(values, context, options)
    if (!patient) return result
    const errors = errorsOfChanges(result.errors, values, maybeSaved.current)
    return Object.keys(errors).length > 0 ? { values: {}, errors } : { values, errors: {} }
  }
  const form = useForm<ZPatientForm>({
    resolver,
    defaultValues: emptyPatientForm(getLocalDateISO()),
    ...CALM_MESSAGES,
  })
  const { maybeSaved, changed, openWith, hasChanges, addSent, showChanged } = useSavedValues(form)
  /** The same until it is saved, so trying again after losing the connection is the same patient */
  const requestId = useRef<string>()
  const { isSubmitting } = form.formState
  const { requestClose, question } = useCarefulClose({ isSaving: isSubmitting, hasChanges, onClose })
  useWindowFocus(target !== null)

  useEffect(() => {
    if (!target) return
    openWith(target.patient ? patientToFormValues(target.patient) : emptyPatientForm(getLocalDateISO()))
    requestId.current = crypto.randomUUID?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  const showError = (field: keyof ZPatientForm, message: string) => {
    form.setError(field, { message })
    focusField(`patient-${field}`)
  }

  const save = async (values: ZPatientForm): Promise<PatientSaveResult> => {
    if (!patient) return onCreate(values, requestId.current)
    const changes = toPatientChanges(values, maybeSaved.current)
    return Object.keys(changes).length > 0 ? onUpdate(patient.id, changes) : { ok: true }
  }

  const submit = form.handleSubmit(async (values) => {
    // Without the list there is nothing to choose, and the patient is in front of the desk
    if (origins.status !== 'unavailable' && isMissingCampaign(values, maybeSaved.current)) {
      return showError('campaign_id', 'patients.campaign_required')
    }
    const result = await save(values)
    if (result.isLost) addSent(values)
    if (result.ok) onClose()
    else if (result.fieldError) showError(result.fieldError.field, result.fieldError.message)
    else if (result.changed) showChanged(result.changed)
  }, (errors) => focusField(`patient-${FIELD_ORDER.find((field) => errors[field])}`))

  return (
    <>
      <FormModal
        open={target !== null}
        onOpenChange={(open) => !open && requestClose()}
        asksToDiscard={false}
        title={t(patient ? 'patients.edit_patient' : 'patients.create_patient')}
        description={patient ? undefined : t('patients.formDescription')}
        onSubmit={(event: FormEvent) => submit(event)}
        isSubmitting={isSubmitting}
        cancelLabel={t('common.cancel')}
        submitLabel={t('common.save')}
        maxWidth="2xl"
        className={FIT_SCREEN}
      >
        <ChangedMeanwhile texts={[[t('patients.notes'), changed?.notes]]} />
        <PatientFormUnified form={form} patients={patients} origins={origins} patient={patient} />
      </FormModal>

      {question}
    </>
  )
}
