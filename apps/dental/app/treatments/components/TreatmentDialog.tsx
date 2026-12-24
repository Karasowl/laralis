'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useForm, useWatch, type Resolver } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { TreatmentErrorCode } from '@/app/api/treatments/errors'
import { describePatientError } from '@/app/patients/error-messages'
import { FormModal } from '@/components/ui/form-modal'
import type { SelectOption } from '@/components/ui/select-with-create'
import type { Patient, SaveResult, Service, Treatment } from '@/hooks/use-treatments'
import type { IsAllowed } from '@/lib/patients/use-allowed'
import { getLocalDateISO } from '@/lib/utils'
import { isMissingSetup } from '../error-messages'
import {
  balanceWithPrice,
  emptyTreatmentForm,
  errorsOfChanges,
  getServiceCostBasis,
  getServiceDefaults,
  getStoredCostBasis,
  getTreatmentCostCents,
  marginFromPrice,
  moneyToFormValues,
  toCreatePayload,
  toUpdatePayload,
  treatmentFormSchema,
  treatmentToFormValues,
  type NewTreatment,
  type TreatmentChanges,
  type TreatmentFormData,
} from '../treatment-form-values'
import { DiscardDialog } from './DiscardDialog'
import { focusField, withCurrentOption } from './PickerField'
import { TreatmentForm } from './TreatmentForm'
import { FIT_SCREEN, useLastShown, useWindowFocus } from './window-helpers'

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
  /** They could not be brought. The ones there are, if any, may be old */
  optionsFailed?: boolean
  loadRelatedData: () => Promise<{ services: Service[] }>
  isAllowed: IsAllowed
  onCreate: (payload: NewTreatment) => Promise<SaveResult>
  onUpdate: (id: string, changes: TreatmentChanges) => Promise<SaveResult>
}

/** From top to bottom, to take the person to the first one that is wrong */
const FIELD_ORDER = [
  'patient_id', 'service_id', 'treatment_date', 'treatment_time', 'minutes', 'quantity',
  'sale_price', 'status', 'pending_balance',
] as const

const validate = zodResolver(treatmentFormSchema)

export function TreatmentDialog({
  target,
  onClose,
  clinicId,
  patients,
  services,
  loadingOptions,
  optionsFailed = false,
  loadRelatedData,
  isAllowed,
  onCreate,
  onUpdate,
}: TreatmentDialogProps) {
  const t = useTranslations()
  const shown = useLastShown(target)
  const editing = shown?.kind === 'edit' ? shown.treatment : null

  const resolver: Resolver<TreatmentFormData> = async (values, context, options) => {
    const result = await validate(values, context, options as never)
    if (!editing) return result
    const errors = errorsOfChanges(result.errors, values, opened.current)
    return Object.keys(errors).length > 0 ? { values: {}, errors } : { values, errors: {} }
  }
  const form = useForm<TreatmentFormData>({
    resolver,
    defaultValues: emptyTreatmentForm(getLocalDateISO()),
    mode: 'onBlur',
  })
  /** The values as they were when the form was opened */
  const opened = useRef<TreatmentFormData>(form.getValues())
  /** The same until it is saved, so trying again after losing the connection does not add another one */
  const requestId = useRef<string>()
  const [failedCode, setFailedCode] = useState<TreatmentErrorCode>()
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)
  // The calendar opens it for everyone. Who may not change it can still read it
  const readOnly = editing !== null && !isAllowed('treatments.edit')
  useWindowFocus(target !== null)

  const start = (values: TreatmentFormData) => {
    opened.current = values
    requestId.current = crypto.randomUUID?.()
    applied.current = undefined
    form.reset(values)
    setFailedCode(undefined)
  }

  useEffect(() => {
    if (!target) return
    start(target.kind === 'edit'
      ? treatmentToFormValues(target.treatment)
      : { ...emptyTreatmentForm(getLocalDateISO()), ...target.values })
    // This screen can be open since the morning, and since then there are other patients and prices
    if (!loadingOptions) void loadRelatedData()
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
    () => withCurrentOption(patients.map(toPatientOption), editing?.patient && toPatientOption(editing.patient)),
    [patients, editing]
  )
  const serviceOptions = useMemo(
    () => withCurrentOption(
      services.filter((service) => service.is_active !== false).map(toServiceOption),
      editing?.service && toServiceOption(editing.service)
    ),
    [services, editing]
  )

  /** What the service chosen put in the form */
  const applied = useRef<ReturnType<typeof getServiceDefaults>>()

  const applyService = (service: Service | undefined) => {
    if (!service) return
    const defaults = getServiceDefaults(service)
    applied.current = defaults
    form.setValue('minutes', defaults.minutes, { shouldDirty: true, shouldValidate: true })
    form.setValue('sale_price', defaults.sale_price, { shouldDirty: true, shouldValidate: true })
    form.setValue('margin_pct', defaults.margin_pct, { shouldDirty: true })
  }

  // The list of now arrives a moment after the form opens. If the service was chosen before that, and
  // nobody touched what it put, its price of now goes in
  useEffect(() => {
    if (editing || !applied.current) return
    const isUntouched = (Object.keys(applied.current) as (keyof typeof applied.current)[])
      .every((name) => form.getValues(name) === applied.current?.[name])
    if (isUntouched) applyService(services.find((service) => service.id === form.getValues('service_id')))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services])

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

  /** Somebody charged with the form open: what is owed now goes on screen, to look at it before saving again */
  const showMoney = ({ priceCents, balanceCents }: NonNullable<SaveResult['current']>) => {
    const money = moneyToFormValues(priceCents, balanceCents)
    const typed = form.getValues('sale_price')
    const price = typed === undefined || typed === opened.current.sale_price ? money.sale_price : typed
    opened.current = { ...opened.current, ...money }
    form.setValue('sale_price', price)
    form.setValue('paid', money.paid)
    form.setValue('pending_balance', balanceWithPrice(money, price))
  }

  const createPatient = async (data: any) => {
    try {
      return toPatientOption(await quickCreate('/api/patients', { ...data, clinic_id: clinicId }, (status, error) => {
        const reason = describePatientError(t, status, error, '')
        if (reason) toast.error(reason)
      }))
    } finally {
      // Also when it was refused: the patient may exist already, and has to be there to choose
      await loadRelatedData()
    }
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
    if (!editing) return onCreate({ ...toCreatePayload(values), request_id: requestId.current })
    const changes = toUpdatePayload(values, opened.current)
    return Object.keys(changes).length > 0 ? onUpdate(editing.id, changes) : { ok: true }
  }

  const showFirstError = (errors: object) =>
    focusField(`treatment-${FIELD_ORDER.find((name) => name in errors)}`)

  const submit = form.handleSubmit(async (values) => {
    const result = await save(values)
    setFailedCode(result.code)
    if (result.current) showMoney(result.current)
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
        title={t(
          readOnly ? 'treatments.treatmentDetails' : editing ? 'treatments.editTreatment' : 'treatments.newTreatment'
        )}
        showFooter={!readOnly}
        onSubmit={handleSubmit}
        isSubmitting={form.formState.isSubmitting}
        cancelLabel={t('common.cancel')}
        submitLabel={t('common.save')}
        maxWidth="2xl"
        className={FIT_SCREEN}
        secondaryAction={editing ? undefined : { label: t('common.saveAndAddAnother'), onClick: submitAndAddAnother }}
      >
        {isMissingSetup(failedCode) && <MissingSetup />}
        <TreatmentForm
          form={form}
          patients={patientOptions}
          services={serviceOptions}
          loadingOptions={loadingOptions}
          optionsFailed={optionsFailed}
          onReloadOptions={() => void loadRelatedData()}
          costCents={getTreatmentCostCents(costBasis, minutes)}
          editingId={editing?.id}
          readOnly={readOnly}
          onServiceChange={handleServiceChange}
          onMinutesChange={handleMinutesChange}
          onCreatePatient={isAllowed('patients.create') ? createPatient : undefined}
          onCreateService={isAllowed('services.create') ? createService : undefined}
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
function MissingSetup() {
  const t = useTranslations()
  const links = [{ href: '/time', label: t('time.title') }, { href: '/fixed-costs', label: t('fixedCosts.title') }]

  return (
    <div role="alert" className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
      <p>{t('treatments.errors.costPerMinuteMissing')}</p>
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

/** Throws when it is not created, which is how the picker knows it has to stay open */
async function quickCreate(endpoint: string, body: unknown, onError?: (status: number, error: any) => void) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    onError?.(response.status, result)
    throw new Error(`${endpoint} answered ${response.status}`)
  }
  return result.data ?? result
}
