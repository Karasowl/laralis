'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { useForm, useWatch, type Resolver } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import type { TreatmentErrorCode } from '@/app/api/treatments/errors'
import { describePatientError } from '@/app/patients/error-messages'
import { FormModal } from '@/components/ui/form-modal'
import type { SelectOption } from '@/components/ui/select-with-create'
import type { Patient, SaveResult, Service, Treatment } from '@/hooks/use-treatments'
import { toPatientOptions } from '@/lib/patients/patient-options'
import { sendChange } from '@/lib/patients/send-change'
import type { IsAllowed } from '@/lib/patients/use-allowed'
import { getLocalDateISO } from '@/lib/utils'
import { describeTreatmentError, isMissingSetup } from '../error-messages'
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
import { ChangedMeanwhile } from './ChangedMeanwhile'
import { useCarefulClose } from './DiscardDialog'
import { focusField, withCurrentOption } from './PickerField'
import { TreatmentForm } from './TreatmentForm'
import { useSavedValues } from './use-saved-values'
import { CALM_MESSAGES, FIT_SCREEN, useLastShown, useWindowFocus } from './window-helpers'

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
    const errors = errorsOfChanges(result.errors, values, maybeSaved.current)
    return Object.keys(errors).length > 0 ? { values: {}, errors } : { values, errors: {} }
  }
  const form = useForm<TreatmentFormData>({
    resolver,
    defaultValues: emptyTreatmentForm(getLocalDateISO()),
    ...CALM_MESSAGES,
  })
  const { maybeSaved, changed, openWith, hasChanges, addSent, learn, showChanged } = useSavedValues(form)
  /** The same until it is saved, so trying again after losing the connection does not add another one */
  const requestId = useRef<string>()
  const [failedCode, setFailedCode] = useState<TreatmentErrorCode>()
  const { isSubmitting } = form.formState
  const { requestClose, question } = useCarefulClose({ isSaving: isSubmitting, hasChanges, onClose })
  // The calendar opens it for everyone. Who may not change it can still read it
  const readOnly = editing !== null && !isAllowed('treatments.edit')
  useWindowFocus(target !== null)

  const start = (values: TreatmentFormData) => {
    openWith(values)
    requestId.current = crypto.randomUUID?.()
    applied.current = undefined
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

  // What a field asks for can be put right in another one, like the price of a completed treatment
  useEffect(() => {
    const changes = form.watch((_values, { name: changed }) => {
      // Without a field it is another form being opened, and the errors are of the one before
      if (!changed) return
      const wrong = FIELD_ORDER.filter((name) => form.getFieldState(name).error)
      if (wrong.length > 0) void form.trigger(wrong)
    })
    return () => changes.unsubscribe()
  }, [form])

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
    () => withCurrentOption(toPatientOptions(patients), editing?.patient && toPatientOptions([editing.patient])[0]),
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

  const applyService = (service: Service | undefined, written?: Parameters<typeof getServiceDefaults>[1]) => {
    if (!service) return
    applied.current = getServiceDefaults(service)
    const values = getServiceDefaults(service, written)
    form.setValue('minutes', values.minutes, { shouldDirty: true, shouldValidate: true })
    form.setValue('sale_price', values.sale_price, { shouldDirty: true, shouldValidate: true })
    form.setValue('margin_pct', values.margin_pct, { shouldDirty: true })
  }

  // The list of now arrives a moment after the form opens, or when the person comes back to the app. If
  // nobody touched what the service put, its price of now goes in. Not once it is written how much is
  // owed, or what the price went up by itself would count as paid
  useEffect(() => {
    if (editing || !applied.current || form.getValues('pending_balance') !== undefined) return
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
    const openForm = requestId.current
    const before = form.getValues()
    const latest = await loadRelatedData()
    const now = form.getValues()
    // The list can take long too, and then the treatment that is open may be another one with that service
    if (requestId.current !== openForm || now.service_id !== option.value) return
    // Or the person did not wait for it, and what they wrote is what they are going to charge
    applyService(latest.services.find((service) => service.id === option.value), {
      minutes: now.minutes === before.minutes ? undefined : now.minutes,
      sale_price: now.sale_price === before.sale_price ? undefined : now.sale_price,
    })
  }

  // A longer visit costs more, but the price agreed with the patient stays
  const handleMinutesChange = (value: number | undefined) => {
    form.setValue('minutes', value, { shouldDirty: true })
    const price = form.getValues('sale_price')
    if (value !== undefined && price !== undefined) {
      form.setValue('margin_pct', marginFromPrice(getTreatmentCostCents(costBasis, value), price), { shouldDirty: true })
    }
  }

  /** Somebody charged with the form open: what is owed now goes on screen, to look at it before saving again */
  const showMoney = ({ priceCents, balanceCents }: NonNullable<SaveResult['current']>) => {
    const money = moneyToFormValues(priceCents, balanceCents)
    const typed = form.getValues('sale_price')
    const price = typed === undefined || typed === maybeSaved.current[0].sale_price ? money.sale_price : typed
    learn(money)
    form.setValue('sale_price', price)
    form.setValue('paid', money.paid)
    form.setValue('pending_balance', balanceWithPrice(money, price))
  }

  /** Throws when it is not created, which is how the picker knows it has to stay open */
  const quickCreate = async (endpoint: string, body: object, describe: typeof describePatientError) => {
    const answer = await sendChange(endpoint, 'POST', body, clinicId)
      .then(async (response) => ({ response, result: await response.json().catch(() => ({})) }))
      .catch(() => null)
    // Also when it was refused, or its answer got lost: it may exist, and has to be there to choose
    void loadRelatedData()
    if (answer?.response.ok) return answer.result.data ?? answer.result

    const reason = answer
      ? describe(t, answer.response.status, answer.result, '')
      : t('treatments.errors.connectionLost')
    // The picker only says that it failed. The reason goes after that, or it would be behind it
    if (reason) setTimeout(() => toast.error(reason))
    throw new Error(`${endpoint} did not create it`)
  }

  /**
   * The last one that was tried. It may be saved even if its answer got lost, so corrected in the same
   * quick window, or sent again just the same, it is that patient and not a second one.
   */
  const quickPatient = useRef<{ window?: Element; sent: string; id?: string }>()

  const createPatient = async (data: any) => {
    const sent = JSON.stringify(data)
    const quickWindow = Array.from(document.querySelectorAll('[role="dialog"]')).pop()
    const last = quickPatient.current
    const isSamePatient = last !== undefined && (last.window === quickWindow || last.sent === sent)
    const id = isSamePatient ? last.id : crypto.randomUUID?.()
    quickPatient.current = { window: quickWindow, sent, id }
    return toPatientOptions([await quickCreate('/api/patients', { ...data, request_id: id }, describePatientError)])[0]
  }

  const createService = async (data: any) => toServiceOption(await quickCreate('/api/services', {
    name: data?.name,
    est_minutes: Number(data?.est_minutes || data?.duration_minutes || 0),
    description: data?.description || undefined,
    category: data?.category || undefined,
  }, describeTreatmentError))

  const nameOf = (id: string) =>
    patientOptions.find(({ value }) => value === id)?.label ?? t('treatments.errors.anotherPatient')

  const save = async (values: TreatmentFormData) => {
    if (!editing) return onCreate({ ...toCreatePayload(values), request_id: requestId.current })
    const changes = toUpdatePayload(values, maybeSaved.current)
    return Object.keys(changes).length > 0 ? onUpdate(editing.id, changes) : { ok: true }
  }

  const showFirstError = (errors: object) =>
    focusField(`treatment-${FIELD_ORDER.find((name) => name in errors)}`)

  const showFailure = ({ code, current, changed: now }: SaveResult) => {
    // On screen before looking for it, or a slow phone does not find it
    flushSync(() => setFailedCode(code))
    if (isMissingSetup(code)) focusField('missing-setup')
    if (current) showMoney(current)
    if (now) showChanged(now)
  }

  const submit = form.handleSubmit(async (values) => {
    const result = await save(values)
    if (result.isLost) addSent(values)
    if (result.ok) onClose()
    else showFailure(result)
  }, showFirstError)

  const submitAndAddAnother = form.handleSubmit(async (values) => {
    const result = await save(values)
    if (!result.ok) return showFailure(result)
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

  return (
    <>
      <FormModal
        open={target !== null}
        onOpenChange={(open) => !open && requestClose()}
        asksToDiscard={false}
        title={t(
          readOnly ? 'treatments.treatmentDetails' : editing ? 'treatments.editTreatment' : 'treatments.newTreatment'
        )}
        showFooter={!readOnly}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
        cancelLabel={t('common.cancel')}
        submitLabel={t('common.save')}
        maxWidth="2xl"
        className={FIT_SCREEN}
        secondaryAction={editing ? undefined : { label: t('common.saveAndAddAnother'), onClick: submitAndAddAnother }}
      >
        {isMissingSetup(failedCode) && <MissingSetup />}
        <ChangedMeanwhile
          patient={changed?.patient_id && nameOf(changed.patient_id)}
          texts={[[t('treatments.fields.notes'), changed?.notes]]}
        />
        <TreatmentForm
          form={form}
          patients={patientOptions}
          services={serviceOptions}
          loadingOptions={loadingOptions}
          optionsFailed={optionsFailed}
          onReloadOptions={() => void loadRelatedData()}
          costCents={getTreatmentCostCents(costBasis, minutes)}
          editingId={editing?.id}
          requestId={requestId}
          readOnly={readOnly}
          isRefunded={editing?.is_refunded === true}
          onServiceChange={handleServiceChange}
          onMinutesChange={handleMinutesChange}
          onCreatePatient={isAllowed('patients.create') ? createPatient : undefined}
          onCreateService={isAllowed('services.create') ? createService : undefined}
          onServiceCreated={handleServiceCreated}
        />
      </FormModal>

      {question}
    </>
  )
}

/** Where to fix what the clinic has not set up yet. In another tab, because this one has what they wrote */
function MissingSetup() {
  const t = useTranslations()
  const links = [{ href: '/time', label: t('time.title') }, { href: '/fixed-costs', label: t('fixedCosts.title') }]

  return (
    <div id="missing-setup" role="alert" className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
      <p>{t('treatments.errors.costPerMinuteMissing')}</p>
      <div className="mt-1 flex flex-wrap gap-x-4">
        {links.map((link) => (
          <Link key={link.href} href={link.href} target="_blank" className="inline-flex min-h-[44px] items-center gap-1 underline">
            {link.label}
            <ExternalLink aria-hidden className="h-3.5 w-3.5" />
          </Link>
        ))}
      </div>
    </div>
  )
}

const toServiceOption = (service: Pick<Service, 'id' | 'name'>): SelectOption => ({
  value: service.id,
  label: service.name,
})
