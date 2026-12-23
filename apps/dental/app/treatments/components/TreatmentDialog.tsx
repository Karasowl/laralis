'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useForm, useWatch, type FieldErrors } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { TreatmentErrorCode } from '@/app/api/treatments/errors'
import { FormModal } from '@/components/ui/form-modal'
import type { SelectOption } from '@/components/ui/select-with-create'
import type { Patient, SaveResult, Service, Treatment } from '@/hooks/use-treatments'
import { getLocalDateISO } from '@/lib/utils'
import { isMissingSetup } from '../error-messages'
import {
  emptyTreatmentForm,
  getServiceCostBasis,
  getServiceDefaults,
  getStoredCostBasis,
  getTreatmentCostCents,
  marginFromPrice,
  toCreatePayload,
  toUpdatePayload,
  treatmentFormSchema,
  treatmentToFormValues,
  type TreatmentChanges,
  type TreatmentFormData,
} from '../treatment-form-values'
import { DiscardDialog } from './DiscardDialog'
import { TreatmentForm } from './TreatmentForm'

export type TreatmentDialogTarget =
  | { kind: 'create'; values: Partial<TreatmentFormData> }
  | { kind: 'edit'; treatment: Treatment }

interface TreatmentDialogProps {
  /** What to edit or create, or null while it is closed */
  target: TreatmentDialogTarget | null
  onClose: () => void
  clinicId?: string
  patients: Patient[]
  services: Service[]
  loadingOptions: boolean
  loadRelatedData: () => Promise<{ services: Service[] }>
  onCreate: (payload: ReturnType<typeof toCreatePayload>) => Promise<SaveResult>
  onUpdate: (id: string, changes: TreatmentChanges) => Promise<SaveResult>
}

/** From top to bottom, to take the person to the first one that is wrong */
const FIELD_ORDER = [
  'patient_id', 'service_id', 'treatment_date', 'treatment_time', 'minutes', 'quantity',
  'sale_price', 'status', 'pending_balance',
] as const

function showFirstError(errors: FieldErrors<TreatmentFormData>) {
  const field = FIELD_ORDER.find((name) => errors[name])
  // After the messages are painted, which move everything below them
  requestAnimationFrame(() => {
    const element = document.getElementById(`treatment-${field}`)
    const control = element?.matches('div') ? element.querySelector('button') : element
    element?.scrollIntoView({ block: 'center' })
    control?.focus({ preventScroll: true })
  })
}

export function TreatmentDialog({
  target,
  onClose,
  clinicId,
  patients,
  services,
  loadingOptions,
  loadRelatedData,
  onCreate,
  onUpdate,
}: TreatmentDialogProps) {
  const t = useTranslations()
  const form = useForm<TreatmentFormData>({
    resolver: zodResolver(treatmentFormSchema),
    defaultValues: emptyTreatmentForm(getLocalDateISO()),
    mode: 'onBlur',
  })
  /** The values as they were when the form was opened */
  const opened = useRef<TreatmentFormData>(form.getValues())
  const [failedCode, setFailedCode] = useState<TreatmentErrorCode>()
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)
  const editing = target?.kind === 'edit' ? target.treatment : null

  const start = (values: TreatmentFormData) => {
    opened.current = values
    form.reset(values)
    setFailedCode(undefined)
  }

  useEffect(() => {
    if (!target) return
    start(target.kind === 'edit'
      ? treatmentToFormValues(target.treatment)
      : { ...emptyTreatmentForm(getLocalDateISO()), ...target.values })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  // The cost of an existing treatment is the one of its day, not the one of today
  const serviceId = useWatch({ control: form.control, name: 'service_id' })
  const minutes = useWatch({ control: form.control, name: 'minutes' })
  const costBasis = useMemo(
    () => editing
      ? getStoredCostBasis(editing)
      : getServiceCostBasis(services.find((service) => service.id === serviceId)),
    [editing, serviceId, services]
  )

  const patientOptions = useMemo(
    () => withCurrent(patients.map(toPatientOption), editing?.patient && toPatientOption(editing.patient)),
    [patients, editing]
  )
  const serviceOptions = useMemo(
    () => withCurrent(services.map(toServiceOption), editing?.service && toServiceOption(editing.service)),
    [services, editing]
  )

  const applyService = (service: Service | undefined) => {
    if (!service) return
    const defaults = getServiceDefaults(service)
    form.setValue('minutes', defaults.minutes, { shouldDirty: true, shouldValidate: true })
    form.setValue('sale_price', defaults.sale_price, { shouldDirty: true, shouldValidate: true })
    form.setValue('margin_pct', defaults.margin_pct, { shouldDirty: true })
  }

  const handleServiceChange = (value: string) => {
    form.setValue('service_id', value, { shouldDirty: true, shouldValidate: true })
    applyService(services.find((service) => service.id === value))
  }

  const handleServiceCreated = async (option: SelectOption) => {
    const latest = await loadRelatedData()
    if (form.getValues('service_id') === option.value) {
      applyService(latest.services.find((service) => service.id === option.value))
    }
  }

  // A longer visit costs more, but the price agreed with the patient stays
  const handleMinutesChange = (value: number | undefined) => {
    form.setValue('minutes', value, { shouldDirty: true, shouldValidate: Boolean(form.formState.errors.minutes) })
    const price = form.getValues('sale_price')
    if (value !== undefined && price !== undefined) {
      form.setValue('margin_pct', marginFromPrice(getTreatmentCostCents(costBasis, value), price), { shouldDirty: true })
    }
  }

  const createPatient = async (data: any) => {
    const patient = await quickCreate('/api/patients', { ...data, clinic_id: clinicId }, (error) => {
      if (error.error === 'DUPLICATE_PATIENT_NAME') {
        toast.error(t('patients.errors.duplicate_name_detail', { name: error.data?.name ?? '' }))
      }
    })
    await loadRelatedData()
    return toPatientOption(patient)
  }

  const createService = async (data: any) => {
    const service = await quickCreate('/api/services', {
      name: data?.name,
      est_minutes: Number(data?.est_minutes || data?.duration_minutes || 0),
      description: data?.description || undefined,
      category: data?.category || undefined,
      clinic_id: clinicId,
    })
    await loadRelatedData()
    return toServiceOption(service)
  }

  const save = async (values: TreatmentFormData) => {
    if (!editing) return onCreate(toCreatePayload(values))
    const changes = toUpdatePayload(values, opened.current)
    return Object.keys(changes).length > 0 ? onUpdate(editing.id, changes) : { ok: true }
  }

  const submit = form.handleSubmit(async (values) => {
    const result = await save(values)
    setFailedCode(result.code)
    if (result.ok) onClose()
  }, showFirstError)

  const submitAndAddAnother = form.handleSubmit(async (values) => {
    const result = await save(values)
    setFailedCode(result.code)
    if (!result.ok) return
    start({
      ...emptyTreatmentForm(values.treatment_date),
      patient_id: values.patient_id,
    })
    document.getElementById('treatment-service_id')?.scrollIntoView({ block: 'center' })
  }, showFirstError)

  const handleSubmit = (event: FormEvent) => {
    // The quick form to create a patient lives inside this one, and its submit reaches here too
    if (event.target === event.currentTarget) return submit(event)
  }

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
        title={t(editing ? 'treatments.editTreatment' : 'treatments.newTreatment')}
        onSubmit={handleSubmit}
        isSubmitting={form.formState.isSubmitting}
        cancelLabel={t('common.cancel')}
        submitLabel={t('common.save')}
        maxWidth="2xl"
        secondaryAction={editing ? undefined : { label: t('common.saveAndAddAnother'), onClick: submitAndAddAnother }}
      >
        {isMissingSetup(failedCode) && <MissingSetup code={failedCode} />}
        <TreatmentForm
          form={form}
          patients={patientOptions}
          services={serviceOptions}
          loadingOptions={loadingOptions}
          costCents={getTreatmentCostCents(costBasis, minutes)}
          editingId={editing?.id}
          onServiceChange={handleServiceChange}
          onMinutesChange={handleMinutesChange}
          onCreatePatient={createPatient}
          onCreateService={createService}
          onServiceCreated={handleServiceCreated}
        />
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

/** Where to fix what the clinic has not set up yet */
function MissingSetup({ code }: { code?: TreatmentErrorCode }) {
  const t = useTranslations()
  const links = code === 'recipe_missing'
    ? [{ href: '/services', label: t('services.title') }]
    : [{ href: '/time', label: t('time.title') }, { href: '/fixed-costs', label: t('fixedCosts.title') }]

  return (
    <div role="alert" className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
      <p>{t(code === 'recipe_missing' ? 'treatments.errors.recipeMissing' : 'treatments.errors.costPerMinuteMissing')}</p>
      <div className="mt-1 flex flex-wrap gap-x-4">
        {links.map((link) => (
          <Link key={link.href} href={link.href} className="inline-flex min-h-[44px] items-center underline">
            {link.label}
          </Link>
        ))}
      </div>
    </div>
  )
}

const toPatientOption = (patient: Patient): SelectOption => ({
  value: patient.id,
  label: `${patient.first_name} ${patient.last_name ?? ''}`.trim(),
})
const toServiceOption = (service: Pick<Service, 'id' | 'name'>): SelectOption => ({
  value: service.id,
  label: service.name,
})

/** The one already chosen is always in the list, even while the rest arrives */
function withCurrent(options: SelectOption[], current: SelectOption | undefined | null) {
  return current && !options.some((option) => option.value === current.value) ? [current, ...options] : options
}

/** Throws when it is not created, which is how the picker knows it has to stay open */
async function quickCreate(endpoint: string, body: unknown, onError?: (error: any) => void) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    onError?.(result)
    throw new Error(`${endpoint} answered ${response.status}`)
  }
  return result.data ?? result
}
