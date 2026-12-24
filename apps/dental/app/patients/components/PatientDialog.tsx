'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { DiscardDialog } from '@/app/treatments/components/DiscardDialog'
import { focusField } from '@/app/treatments/components/PickerField'
import { FIT_SCREEN, useLastShown, useWindowFocus } from '@/app/treatments/components/window-helpers'
import { FormModal } from '@/components/ui/form-modal'
import { usePatientOrigins, type PatientSaveResult } from '@/hooks/use-patients'
import type { Patient } from '@/lib/types'
import { getLocalDateISO } from '@/lib/utils'
import { zPatientForm, type ZPatientForm } from '@/lib/zod'
import { emptyPatientForm, isMissingCampaign, patientToFormValues, toPatientChanges } from '../patient-form-values'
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
  onUpdate: (id: string, changes: Partial<ZPatientForm>) => Promise<PatientSaveResult>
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
  const form = useForm<ZPatientForm>({
    resolver: zodResolver(zPatientForm),
    defaultValues: emptyPatientForm(getLocalDateISO()),
    mode: 'onBlur',
  })
  /** The values as they were when the form was opened */
  const opened = useRef<ZPatientForm>(form.getValues())
  /** The same until it is saved, so trying again after losing the connection is the same patient */
  const requestId = useRef<string>()
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)
  const patient = useLastShown(target)?.patient
  useWindowFocus(target !== null)

  useEffect(() => {
    if (!target) return
    opened.current = target.patient ? patientToFormValues(target.patient) : emptyPatientForm(getLocalDateISO())
    requestId.current = crypto.randomUUID?.()
    form.reset(opened.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  const showError = (field: keyof ZPatientForm, message: string) => {
    form.setError(field, { message })
    focusField(`patient-${field}`)
  }

  const save = async (values: ZPatientForm): Promise<PatientSaveResult> => {
    if (!patient) return onCreate(values, requestId.current)
    const changes = toPatientChanges(values, opened.current)
    return Object.keys(changes).length > 0 ? onUpdate(patient.id, changes) : { ok: true }
  }

  const submit = form.handleSubmit(async (values) => {
    // Without the list there is nothing to choose, and the patient is in front of the desk
    if (origins.status !== 'unavailable' && isMissingCampaign(values, opened.current)) {
      return showError('campaign_id', 'patients.campaign_required')
    }
    const result = await save(values)
    if (result.ok) onClose()
    else if (result.fieldError) showError(result.fieldError.field, result.fieldError.message)
  }, (errors) => focusField(`patient-${FIELD_ORDER.find((field) => errors[field])}`))

  const requestClose = () => {
    const hasChanges = JSON.stringify(form.getValues()) !== JSON.stringify(opened.current)
    if (hasChanges) setConfirmingDiscard(true)
    else onClose()
  }

  return (
    <>
      <FormModal
        open={target !== null}
        onOpenChange={(open) => !open && requestClose()}
        title={t(patient ? 'patients.edit_patient' : 'patients.create_patient')}
        description={patient ? undefined : t('patients.formDescription')}
        onSubmit={(event: FormEvent) => submit(event)}
        cancelLabel={t('common.cancel')}
        submitLabel={t('common.save')}
        maxWidth="2xl"
        className={FIT_SCREEN}
      >
        <PatientFormUnified form={form} patients={patients} origins={origins} patient={patient} />
      </FormModal>

      <DiscardDialog
        open={confirmingDiscard}
        onKeepEditing={() => setConfirmingDiscard(false)}
        onDiscard={() => {
          setConfirmingDiscard(false)
          onClose()
        }}
      />
    </>
  )
}
