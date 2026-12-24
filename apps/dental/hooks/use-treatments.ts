'use client'

import { useCallback, useMemo, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { TreatmentErrorCode } from '@/app/api/treatments/errors'
import { showCalendarSyncToast } from '@/app/treatments/calendar-sync-toast'
import { describeSavedChange } from '@/app/treatments/change-questions'
import { describeTreatmentError } from '@/app/treatments/error-messages'
import type { NewTreatment, TreatmentChanges } from '@/app/treatments/treatment-form-values'
import { normalizeTreatmentForList, summarizeTreatments, type TreatmentTotals } from '@/convex/treatmentList'
import { changeCachedLists, useLoadFailed, withoutRow, withSavedRow } from '@/lib/patients/cached-lists'
import { sendChange } from '@/lib/patients/send-change'
import { useChoices } from '@/lib/patients/use-choices'
import { useClinicId } from '@/lib/patients/use-clinic-id'
import { useSwrCrud } from './use-swr-crud'

export interface Patient {
  id: string
  first_name: string
  last_name: string
}

export interface Service {
  id: string
  name: string
  variable_cost_cents: number
  fixed_cost_cents?: number
  total_cost_cents?: number
  price_cents?: number
  est_minutes?: number
  is_active?: boolean
}

export interface Treatment {
  id: string
  clinic_id: string
  patient_id: string
  patient?: Patient
  service_id: string
  service?: Service
  treatment_date: string
  treatment_time?: string
  minutes: number
  duration_minutes?: number
  fixed_per_minute_cents: number
  fixed_cost_per_minute_cents?: number
  variable_cost_cents: number
  margin_pct: number
  price_cents: number
  amount_paid_cents: number
  is_paid: boolean
  // Explicit pending balance (user-marked)
  pending_balance_cents?: number | null
  status: 'pending' | 'completed' | 'cancelled'
  notes?: string
  /** The part of what was paid that came from the credit of the patient */
  credit_used_cents?: number | null
  /** What cancelling it left in the credit of the patient */
  credit_left_cents?: number | null
  // Refund fields
  is_refunded?: boolean
  refunded_at?: string
  refund_reason?: string
  created_at: string
  updated_at: string
}

/** `code` says why it was not saved, when the server gave a reason */
export interface SaveResult {
  ok: boolean
  /** As it was stored */
  saved?: Treatment
  code?: TreatmentErrorCode
  /** Trying again would end the same: somebody else cancelled it, gave its money back or deleted it */
  isFinal?: boolean
  /** No answer came, or the server broke halfway, so it may be saved */
  isLost?: boolean
  /** The money that is saved now, when it is not what the person had on screen */
  current?: { priceCents: number; balanceCents: number }
  /** What cancelling it left in favor of the patient, and what they have now: not that much */
  credit?: { leftCents: number; availableCents: number }
  /** What it says now, when somebody else wrote in it with the form open */
  changed?: { patient_id?: string; notes?: string }
}

/** What is charged of a treatment, and what was owed on screen by then */
export interface Charge {
  /** What the patient pays now */
  amountCents: number
  /** What is paid with the money that the patient has in favor */
  creditCents: number
  balanceCents: number
}

const FINAL_REASONS = [
  'ALREADY_REFUNDED', 'CANNOT_REFUND_CANCELLED', 'nothing_to_refund', 'payment_not_allowed', 'refund_not_allowed',
]

/** These ones have a window that asks the person, so they need no message */
const ASKED_IN_A_WINDOW = ['money_answer_required', 'credit_used', 'price_required']

/** These answers bring the money of now */
const MONEY_CHANGED = ['balance_changed', 'paid_changed', 'money_answer_required', 'credit_used']

interface UseTreatmentsOptions {
  /** Also bring the patients and services the form offers */
  autoLoad?: boolean
  patientId?: string
  listQuery?: {
    page: number
    pageSize: number
    dateFrom?: string
    dateTo?: string
    statuses?: string[]
    serviceIds?: string[]
    patientIds?: string[]
    priceFrom?: number
    priceTo?: number
    hasBalance?: boolean
    typeFilter?: 'all' | 'appointments' | 'treatments'
    today: string
    search?: string
  }
}

export function useTreatments(options: UseTreatmentsOptions = {}) {
  const { autoLoad = true, patientId, listQuery } = options
  const t = useTranslations()

  const clinicId = useClinicId()
  const patientChoices = useChoices<Patient>('/api/patients', autoLoad)
  const serviceChoices = useChoices<Service>('/api/services', autoLoad)
  const { rows: patients, reload: loadPatients } = patientChoices
  const { rows: services, reload: loadServices } = serviceChoices
  const normalizedSearch = listQuery?.search?.trim().toLowerCase() || ''
  const hasListQuery = listQuery !== undefined
  const listPage = listQuery?.page ?? 0
  const listPageSize = listQuery?.pageSize ?? 50
  const listToday = listQuery?.today ?? ''
  const listDateFrom = listQuery?.dateFrom ?? ''
  const listDateTo = listQuery?.dateTo ?? ''
  const listStatuses = listQuery?.statuses?.join(',') ?? ''
  const listServiceIds = listQuery?.serviceIds?.join(',') ?? ''
  const listPatientIds = listQuery?.patientIds?.join(',') ?? ''
  const listPriceFrom = listQuery?.priceFrom
  const listPriceTo = listQuery?.priceTo
  const listHasBalance = listQuery?.hasBalance === true
  const listTypeFilter = listQuery?.typeFilter ?? 'all'
  const staticParams = useMemo(() => {
    const params: Record<string, string> = {}
    if (patientId) params.patient_id = patientId
    if (!hasListQuery) return Object.keys(params).length > 0 ? params : undefined

    params.paginated = 'true'
    params.page = String(listPage)
    params.page_size = String(listPageSize)
    params.today = listToday
    if (listDateFrom) params.date_from = listDateFrom
    if (listDateTo) params.date_to = listDateTo
    if (listStatuses) params.statuses = listStatuses
    if (listServiceIds) params.service_ids = listServiceIds
    if (listPatientIds) params.patient_ids = listPatientIds
    if (listPriceFrom !== undefined) params.price_from = String(listPriceFrom)
    if (listPriceTo !== undefined) params.price_to = String(listPriceTo)
    if (listHasBalance) params.has_balance = 'true'
    if (listTypeFilter !== 'all') params.type_filter = listTypeFilter
    if (normalizedSearch) params.search = normalizedSearch
    return params
  }, [
    patientId,
    hasListQuery,
    listPage,
    listPageSize,
    listToday,
    listDateFrom,
    listDateTo,
    listStatuses,
    listServiceIds,
    listPatientIds,
    listPriceFrom,
    listPriceTo,
    listHasBalance,
    listTypeFilter,
    normalizedSearch,
  ])

  // Use SWR-based CRUD for treatments with caching
  const crud = useSwrCrud<Treatment>({
    endpoint: '/api/treatments',
    entityName: t('entities.treatment'),
    includeClinicId: true,
    staticParams,
    revalidateOnFocus: true,
  })
  const loadFailed = useLoadFailed(crud, JSON.stringify([clinicId, staticParams]))

  const uniqueTreatments = useMemo(() => {
    const patientsById = new Map<string, Patient>(
      patients.map((patient: Patient) => [patient.id, patient] as const)
    )
    const servicesById = new Map<string, Service>(
      services.map((service: Service) => [service.id, service] as const)
    )
    const map = new Map<string, Treatment>();
    (crud.items || []).forEach(item => {
      if (!item?.id) return
      map.set(item.id, {
        ...item,
        patient: item.patient || patientsById.get(item.patient_id),
        service: item.service || servicesById.get(item.service_id),
      })
    });
    return Array.from(map.values());
  }, [crud.items, patients, services]);

  // Same account the server makes, for the lists that come without pages
  const localSummary = useMemo(() => summarizeTreatments(uniqueTreatments as any[]), [uniqueTreatments])
  const summary = crud.response?.overallSummary || localSummary
  // A page comes without them when the person may not see the reports. What its rows add up to would pass for the total
  const filteredSummary: TreatmentTotals | undefined = crud.response?.pagination ? crud.response.filteredSummary : localSummary
  const pagination = crud.response?.pagination || {
    page: 0,
    pageSize: uniqueTreatments.length || 1,
    total: uniqueTreatments.length,
    pageCount: 1,
    truncated: false,
  }
  const paginationReady = Boolean(crud.response?.pagination)

  // Brings again what the form offers: another computer, or the form itself, may have added to it
  const loadRelatedData = useCallback(async () => {
    const [, latestServices] = await Promise.all([loadPatients(), loadServices()])
    return { services: latestServices }
  }, [loadPatients, loadServices])

  /** The last change, when no answer came */
  const lostChange = useRef('')

  /** Sends one change and shows it in the list. The person always hears how it ended */
  const { refresh } = crud
  const save = useCallback(async (
    path: string,
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    body: object | undefined,
    messages: {
      failed: string
      saved: (result: any) => string
      /** The server says no because what was asked is already so. `isRetry`: the answer to the same change got lost */
      wasDone?: (status: number, result: any, isRetry: boolean) => boolean
    }
  ): Promise<SaveResult> => {
    // None for a new one: the list comes by pages, and only the server knows which one it goes in
    const id = path.split('/')[1]
    // What may be saved grows after losing an answer, and it is still the same change
    const change = JSON.stringify([path, { ...body, expected_money: undefined }])
    const isRetry = lostChange.current === change
    lostChange.current = ''
    try {
      const response = await sendChange(`/api/treatments${path}`, method, body, clinicId)
      const result = await response.json().catch(() => ({}))

      if (!response.ok && !messages.wasDone?.(response.status, result, isRetry)) {
        const { code, price_cents: priceCents, balance_cents: balanceCents, left_cents: leftCents, credit_cents: availableCents } = result
        // With another code, what is not there is the patient or the service
        const isGone = Boolean(id) && response.status === 404 && (!code || code === 'NOT_FOUND')
        const isLost = response.status >= 500
        if (isLost) lostChange.current = change
        if (!ASKED_IN_A_WINDOW.includes(code)) {
          toast.error(isGone
            ? t('treatments.errors.treatmentNotFound')
            : describeTreatmentError(t, response.status, result, messages.failed))
        }
        return {
          ok: false,
          code,
          isLost,
          changed: result.changed,
          isFinal: isGone || FINAL_REASONS.includes(code),
          ...(MONEY_CHANGED.includes(code) && { current: { priceCents, balanceCents } }),
          ...(code === 'credit_used' && { credit: { leftCents, availableCents } }),
        }
      }

      showCalendarSyncToast(result.calendarSync, t)
      toast.success(messages.saved(result))
      // The treatment is now of somebody else, and its prescription stayed with who received it
      const stayed: string[] = result.released_prescriptions ?? []
      if (stayed.length > 0) {
        toast.info(t('treatments.prescriptionsStay', { count: stayed.length, numbers: stayed.join(', ') }), { duration: 10_000 })
      }
      const saved = result.data && normalizeTreatmentForList(result.data)
      void changeCachedLists<Treatment>('/api/treatments', (rows) => method === 'DELETE'
        ? withoutRow(rows, id)
        : withSavedRow(rows, id, saved, { patient_id: 'patient' }))
      return { ok: true, saved }
    } catch (error) {
      console.error('Error saving treatment:', error)
      toast.error(t('treatments.errors.connectionLost'))
      lostChange.current = change
      return { ok: false, isLost: true }
    } finally {
      // However it ended: another tab may have changed it, and it may be saved even without an answer
      void refresh()
    }
  }, [clinicId, refresh, t])

  const entity = t('entities.treatment')

  const createTreatment = useCallback((payload: NewTreatment) =>
    save('', 'POST', payload, {
      failed: t('common.createError', { entity }),
      saved: (result) => Number(result.created_count) > 1
        ? t('treatments.batchCreateSuccess', { count: Number(result.created_count) })
        : t('common.createSuccess', { entity }),
    }), [entity, save, t])

  const updateTreatment = useCallback((id: string, changes: TreatmentChanges) =>
    save(`/${id}`, 'PUT', changes, {
      failed: t('common.updateError', { entity }),
      saved: ({ data }) => describeSavedChange(t, changes, data) ?? t('common.updateSuccess', { entity }),
      wasDone: (_status, { code, price_cents: price, balance_cents: nowOwed }, isRetry) => isRetry && (
        // The money is the one that was sent
        (code === 'balance_changed' && nowOwed === changes.pending_balance_cents && price === (changes.price_cents ?? price))
        || (code === 'ALREADY_REFUNDED' && changes.money_answer === 'returned')),
    }), [entity, save, t])

  const deleteTreatment = useCallback((id: string) =>
    save(`/${id}`, 'DELETE', undefined, {
      failed: t('common.deleteError', { entity }),
      saved: () => t('common.deleteSuccess', { entity }),
      // From another tab, or by a first try whose answer got lost
      wasDone: (status) => status === 404,
    }), [entity, save, t])

  /** With the balance the person has on screen, so a second try does not charge twice */
  const registerPayment = useCallback((id: string, { amountCents, creditCents, balanceCents }: Charge) =>
    save(`/${id}/payment`, 'POST', {
      amount_cents: amountCents,
      ...(creditCents > 0 && { credit_cents: creditCents }),
      expected_balance_cents: balanceCents,
    }, {
      failed: t('treatments.payment.paymentError'),
      saved: () => t('treatments.payment.paymentSuccess'),
      // What is owed went down by just that
      wasDone: (_status, { code, balance_cents: nowOwed }, isRetry) =>
        isRetry && code === 'balance_changed' && nowOwed === balanceCents - amountCents - creditCents,
    }), [save, t])

  /** With what the window says that is given back, in case somebody charged meanwhile */
  const refundTreatment = useCallback((id: string, reason: string, paidCents: number) =>
    save(`/${id}/refund`, 'PATCH', { refund_reason: reason, expected_paid_cents: paidCents }, {
      failed: t('treatments.refund.error'),
      saved: () => t('treatments.refund.success'),
      wasDone: (_status, { code }, isRetry) => isRetry && code === 'ALREADY_REFUNDED',
    }), [save, t])

  return {
    // List
    treatments: uniqueTreatments,
    loading: crud.loading,
    loadFailed,
    fetchTreatments: refresh,

    // What the form offers
    patients,
    services,
    loadingOptions: patientChoices.loading || serviceChoices.loading,
    readingPatients: patientChoices.isReading,
    optionsFailed: patientChoices.failed || serviceChoices.failed,
    loadRelatedData,

    // Calculated data
    summary,
    filteredSummary,
    pagination,
    paginationReady,

    // Operations
    createTreatment,
    updateTreatment,
    deleteTreatment,
    registerPayment,
    refundTreatment,
  }
}
