'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { useForm, useWatch, type Resolver } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import type { TreatmentErrorCode } from '@/app/api/treatments/errors'
import { SameNameDialog } from '@/app/patients/components/SameNameDialog'
import { FormModal } from '@/components/ui/form-modal'
import type { SelectOption } from '@/components/ui/select-with-create'
import type { Patient, SaveResult, Service, Treatment } from '@/hooks/use-treatments'
import { toPatientOptions } from '@/lib/patients/patient-options'
import type { IsAllowed } from '@/lib/patients/use-allowed'
import { centsToPesos } from '@/lib/money'
import { getLocalDateISO } from '@/lib/utils'
import { NOT_SAVED, saysMoney, type Change } from '../change-questions'
import { isMissingSetup } from '../error-messages'
import { balanceWithPrice, moneyToFormValues, toStoredMoney } from '../form-money'
import {
  emptyTreatmentForm,
  errorsOfChanges,
  getServiceCostBasis,
  getServiceDefaults,
  getStoredCostBasis,
  getTreatmentCostCents,
  marginFromPrice,
  toCreatePayload,
  toExpectedMoney,
  toUpdatePayload,
  treatmentFormSchema,
  treatmentToFormValues,
  type NewTreatment,
  type TreatmentChanges,
  type TreatmentFormData,
} from '../treatment-form-values'
import { ChangedMeanwhile } from './ChangedMeanwhile'
import { ChangeWindows } from './ChangeWindows'
import { useCarefulClose } from './DiscardDialog'
import { MissingSetup } from './MissingSetup'
import { focusField, withCurrentOption } from './PickerField'
import { TreatmentForm } from './TreatmentForm'
import { useChangeQuestions } from './use-change-questions'
import { toServiceOption, useQuickCreate } from './use-quick-create'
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
  'sale_price', 'status', 'paid', 'pending_balance',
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
  const { createPatient, createService, sameName } = useQuickCreate(clinicId, loadRelatedData)
  // The calendar opens it for everyone. Who may not change it can still read it
  const readOnly = editing !== null && !isAllowed('treatments.edit')
  const canCharge = isAllowed('treatments.mark_paid')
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
    const money = moneyToFormValues(priceCents, balanceCents, form.getValues('status'))
    const typed = form.getValues('sale_price')
    const price = typed === undefined || typed === maybeSaved.current[0].sale_price ? money.sale_price : typed
    learn(money)
    form.setValue('sale_price', price)
    form.setValue('paid', money.paid)
    form.setValue('pending_balance', balanceWithPrice(money, price))
  }

  const nameOf = (id: string) =>
    patientOptions.find(({ value }) => value === id)?.label ?? t('treatments.errors.anotherPatient')

  /** What the form changes in the one that is saved */
  const changeIn = (treatment: Treatment): Change => ({
    treatment: { ...treatment, ...toStoredMoney(maybeSaved.current[0]) },
    changes: toUpdatePayload(form.getValues(), maybeSaved.current),
  })

  const create = async ({ is_courtesy }: TreatmentChanges) => {
    const values = form.getValues()
    const result = await onCreate({ ...toCreatePayload(values, canCharge), is_courtesy, request_id: requestId.current })
    if (result.isLost) addSent(values)
    return result
  }

  const { asking, start: saveChange, answer: saveAnswer, stopAsking } = useChangeQuestions({
    canCharge,
    save: async ({ treatment, changes }) => {
      if (!editing) return create(changes)
      if (Object.keys(changes).length === 0) return { ok: true }
      const { pending_balance_cents: owed } = changes
      const result = await onUpdate(treatment.id, {
        ...changes,
        ...(saysMoney(changes) && { expected_money: toExpectedMoney(maybeSaved.current) }),
      })
      if (result.isLost) {
        const sent = form.getValues()
        addSent(owed === undefined ? sent : { ...sent, pending_balance: centsToPesos(owed) || undefined })
      }
      return result
    },
    renew: ({ treatment }, current) => {
      showMoney(current)
      return changeIn(treatment)
    },
  })

  const showFirstError = (errors: object) =>
    focusField(`treatment-${FIELD_ORDER.find((name) => name in errors)}`)

  const showFailure = ({ code, current, changed: now }: SaveResult) => {
    // On screen before looking for it, or a slow phone does not find it
    flushSync(() => setFailedCode(code))
    if (isMissingSetup(code)) focusField('missing-setup')
    if (current) showMoney(current)
    if (now) showChanged(now)
  }

  /** What comes once it is saved, which can be after a window asks something */
  const afterSaving = useRef(onClose)

  const submitAnd = (next: (values: TreatmentFormData) => void) => form.handleSubmit(async (values) => {
    afterSaving.current = () => next(values)
    const { status, treatment_date } = values
    // Null while a window asks something
    const result = await saveChange(editing ? changeIn(editing) : { treatment: NOT_SAVED, changes: { status, treatment_date } })
    if (result?.ok) afterSaving.current()
    else if (result) showFailure(result)
  }, showFirstError)

  const submit = submitAnd(onClose)
  const submitAndAddAnother = submitAnd((values) => {
    start({
      ...emptyTreatmentForm(values.treatment_date),
      patient_id: values.patient_id,
    })
    document.getElementById('treatment-service_id')?.scrollIntoView({ block: 'center' })
  })

  const answer = async (answers: TreatmentChanges) => {
    const result = await saveAnswer(answers)
    if (result?.ok) afterSaving.current()
    // The form is where it can be put right. The window stays when it is the money, or the credit, that changed
    else if (result && !result.isLost && !result.current && result.code !== 'not_enough_credit') {
      stopAsking()
      showFailure(result)
    }
    return result
  }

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
          canCharge={canCharge}
          onServiceChange={handleServiceChange}
          onMinutesChange={handleMinutesChange}
          onCreatePatient={isAllowed('patients.create') ? createPatient : undefined}
          onCreateService={isAllowed('services.create') ? createService : undefined}
          onServiceCreated={handleServiceCreated}
        />
      </FormModal>

      <ChangeWindows asking={asking} onClose={stopAsking} onAnswer={answer} />
      <SameNameDialog {...sameName} />
      {question}
    </>
  )
}
