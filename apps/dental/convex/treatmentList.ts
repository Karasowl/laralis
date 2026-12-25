import { getOwedCents } from '../lib/calc/treatment-payment'

export type MirroredTreatment = Record<string, unknown>

export type NormalizedTreatment = MirroredTreatment & {
  minutes: unknown
  fixed_per_minute_cents: unknown
  amount_paid_cents: unknown
  is_paid: unknown
  status: string
}

export interface TreatmentListFilters {
  patientId?: string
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
  matchingPatientIds?: string[]
  matchingServiceIds?: string[]
}

function normalizeStatus(status: unknown) {
  if (status === 'scheduled' || status === 'in_progress') return 'pending'
  return typeof status === 'string' && status ? status : 'pending'
}

function numberValue(value: unknown) {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? number : 0
}

// Also the signs nobody sees, which come with a text copied from another app
const NOT_SEARCHED = /[\u0300-\u036f'’‘´`\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g

/** People search without accents or apostrophes: "maria" has to find "María", and "ofarrill" "O'Farrill" */
export function normalizeSearchText(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(NOT_SEARCHED, '')
    .toLowerCase()
    .trim()
}

export function normalizeTreatmentForList(row: MirroredTreatment): NormalizedTreatment {
  return {
    ...row,
    minutes: row.duration_minutes ?? row.minutes ?? 0,
    fixed_per_minute_cents:
      row.fixed_cost_per_minute_cents ?? row.fixed_per_minute_cents ?? 0,
    amount_paid_cents: row.amount_paid_cents ?? 0,
    is_paid: row.is_paid ?? false,
    status: normalizeStatus(row.status),
  }
}

export type TreatmentTotals = ReturnType<typeof summarizeTreatments>
/** What the patients owe, which is all that is told of the money to who may not see the reports */
export type OwedTotals = Pick<TreatmentTotals, 'treatmentsWithBalance' | 'pendingBalanceCents' | 'bookedBalanceCents'>
  & Partial<Pick<TreatmentTotals, 'openPastAppointments'>>

/** An appointment whose day already passed and that nobody marked as done or cancelled, so it does not count yet */
export function isOpenPastAppointment(row: MirroredTreatment, today: string) {
  const day = String(row.treatment_date ?? '').slice(0, 10)
  return normalizeStatus(row.status) === 'pending' && row.is_refunded !== true && day !== '' && day < today
}

/** With `today` it also counts the appointments that are still open from days before */
export function summarizeTreatments(rows: MirroredTreatment[], today?: string) {
  const activeRows = rows.filter((row) => normalizeStatus(row.status) !== 'cancelled')
  const completedRows = activeRows.filter((row) => normalizeStatus(row.status) === 'completed')
  const successfulRows = completedRows.filter((row) => row.is_refunded !== true)
  const refundedRows = activeRows.filter((row) => row.is_refunded === true)
  const owed = rows.map(getOwedCents)
  const totalRevenue = successfulRows.reduce(
    (sum, row) => sum + numberValue(row.price_cents),
    0
  )
  const refundLoss = refundedRows.reduce((sum, row) => {
    const minutes = numberValue(row.duration_minutes ?? row.minutes)
    const fixedPerMinute = numberValue(
      row.fixed_cost_per_minute_cents ?? row.fixed_per_minute_cents
    )
    return sum + fixedPerMinute * minutes + numberValue(row.variable_cost_cents)
  }, 0)

  return {
    totalTreatments: activeRows.length,
    completedTreatments: completedRows.length,
    successfulTreatments: successfulRows.length,
    pendingTreatments: activeRows.filter((row) => normalizeStatus(row.status) === 'pending').length,
    refundedTreatments: refundedRows.length,
    totalRevenue,
    refundLoss,
    netRevenue: totalRevenue - refundLoss,
    averagePrice: successfulRows.length > 0 ? totalRevenue / successfulRows.length : 0,
    completionRate: activeRows.length > 0 ? (completedRows.length / activeRows.length) * 100 : 0,
    treatmentsWithBalance: owed.filter(({ doneCents }) => doneCents > 0).length,
    pendingBalanceCents: owed.reduce((sum, { doneCents }) => sum + doneCents, 0),
    bookedBalanceCents: owed.reduce((sum, { bookedCents }) => sum + bookedCents, 0),
    // Missing without a day, and also from a server that does not send it yet
    openPastAppointments: today ? rows.filter((row) => isOpenPastAppointment(row, today)).length : undefined,
  }
}

export function matchesFilters(row: MirroredTreatment, filters: TreatmentListFilters) {
  const status = normalizeStatus(row.status)
  const treatmentDate = String(row.treatment_date ?? '').slice(0, 10)
  const patientId = String(row.patient_id ?? '')
  const serviceId = String(row.service_id ?? '')
  const price = numberValue(row.price_cents)

  if (filters.patientId && patientId !== filters.patientId) return false
  if (filters.dateFrom && treatmentDate < filters.dateFrom) return false
  if (filters.dateTo && treatmentDate > filters.dateTo) return false
  if (filters.statuses?.length && !filters.statuses.includes(status)) return false
  if (filters.serviceIds?.length && !filters.serviceIds.includes(serviceId)) return false
  if (filters.patientIds?.length && !filters.patientIds.includes(patientId)) return false
  if (filters.priceFrom !== undefined && price < filters.priceFrom) return false
  if (filters.priceTo !== undefined && price > filters.priceTo) return false
  if (filters.hasBalance) {
    const { doneCents, bookedCents } = getOwedCents(row)
    // Nothing is done yet among the appointments, so there it finds the ones with something left to pay
    if ((filters.typeFilter === 'appointments' ? bookedCents : doneCents) === 0) return false
  }

  if (filters.typeFilter === 'appointments') {
    if (treatmentDate < filters.today || status === 'completed' || status === 'cancelled') return false
  } else if (filters.typeFilter === 'treatments') {
    const isCompleted = status === 'completed' || status === 'cancelled'
    if (treatmentDate >= filters.today && !isCompleted) return false
  }

  const search = normalizeSearchText(filters.search)
  if (search) {
    const patient = row.patient as Record<string, unknown> | null | undefined
    const service = row.service as Record<string, unknown> | null | undefined
    const text = normalizeSearchText(
      [patient?.first_name, patient?.last_name, service?.name, row.notes].filter(Boolean).join(' ')
    )
    // In any order, as in the list of patients: people also type the last name first
    const textMatch = search.split(/\s+/).every((word) => text.includes(word))
    const patientMatch = filters.matchingPatientIds?.includes(patientId) ?? false
    const serviceMatch = filters.matchingServiceIds?.includes(serviceId) ?? false
    if (!textMatch && !patientMatch && !serviceMatch) return false
  }

  return true
}

/** A page of the list for who may not see the reports: without what the clinic makes */
export function withoutIncome<Page extends { filteredSummary?: unknown; overallSummary: OwedTotals }>(page: Page) {
  const { filteredSummary, overallSummary, ...rest } = page
  const { treatmentsWithBalance, pendingBalanceCents, bookedBalanceCents } = overallSummary
  return { ...rest, overallSummary: { treatmentsWithBalance, pendingBalanceCents, bookedBalanceCents } }
}

function newestFirst(left: MirroredTreatment, right: MirroredTreatment) {
  for (const field of ['treatment_date', 'treatment_time', 'created_at']) {
    const order = String(right[field] ?? '').localeCompare(String(left[field] ?? ''))
    if (order !== 0) return order
  }
  return 0
}

export function createTreatmentListPage(params: {
  rows: MirroredTreatment[]
  filters: TreatmentListFilters
  page: number
  pageSize: number
  truncated?: boolean
}) {
  const pageSize = Math.max(1, Math.min(Math.floor(params.pageSize), 100))
  const requestedPage = Math.max(0, Math.floor(params.page))
  const normalizedRows = params.rows.map(normalizeTreatmentForList)
  const scopedRows = params.filters.patientId
    ? normalizedRows.filter(
        (row) => String(row.patient_id ?? '') === params.filters.patientId
      )
    : normalizedRows
  const filteredRows = scopedRows
    .filter((row) => matchesFilters(row, params.filters))
    // The appointments start with the next one, or a full agenda would leave the one of tomorrow at the end
    .sort((left, right) =>
      params.filters.typeFilter === 'appointments' ? newestFirst(right, left) : newestFirst(left, right)
    )
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize))
  const page = Math.min(requestedPage, pageCount - 1)
  const offset = page * pageSize

  return {
    data: filteredRows.slice(offset, offset + pageSize),
    pagination: {
      page,
      pageSize,
      total: filteredRows.length,
      pageCount,
      truncated: params.truncated === true,
    },
    filteredSummary: summarizeTreatments(filteredRows),
    overallSummary: summarizeTreatments(scopedRows, params.filters.today),
  }
}
