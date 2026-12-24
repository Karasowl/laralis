/** What to send to save each record, the same way its screen does */
import { toMonthlyCents } from '@/lib/calc/fixed-costs'
import { calculateRequiredMargin } from '@/lib/calc/tarifa'
import { toClinicDateISO } from '@/lib/date-utils'
import { pesosToCents } from '@/lib/money'
import type { FixedCostFrequency } from '@/lib/types'
import type { EntityType } from '../contexts/EntityContextBuilder'

export interface EntryValue {
  value: string | number
  label?: string
  detail?: Record<string, unknown>
}

export type EntryData = Record<string, EntryValue | undefined>

export interface EntryRequest {
  url: string
  body: Record<string, unknown>
}

const CATEGORY_TYPES: Record<string, string> = { service: 'services', supply: 'supplies', expense: 'expenses' }

/** What a fixed cost takes in a month, as its screen counts it. The person sees it before saving */
export const monthlyCents = (pesos: number, frequency: string): number =>
  toMonthlyCents(pesosToCents(pesos), frequency as FixedCostFrequency)

/** Same default as the Treatments form when the service has no cost */
const DEFAULT_MARKUP_PCT = 60

function treatmentBody(plain: Record<string, unknown>, service: Record<string, unknown>) {
  const price = Number(service.price_cents) || 0
  const cost = Number(service.total_cost_cents) || 0
  return {
    ...plain,
    minutes: plain.minutes ?? service.est_minutes,
    price_cents: price,
    amount_paid_cents: price,
    variable_cost_cents: Number(service.variable_cost_cents) || 0,
    margin_pct:
      price > 0 && cost > 0 ? Math.max(0, Math.round(calculateRequiredMargin(cost, price) * 1000) / 10) : DEFAULT_MARKUP_PCT,
  }
}

interface EntryContext {
  clinicId: string
  /** Only a new clinic needs it */
  workspaceId?: string
  /** The same one in every try to save these answers */
  requestId?: string
}

/** Creates the record in the clinic */
export function entryRequest(entity: EntityType, data: EntryData, { clinicId, workspaceId, requestId }: EntryContext): EntryRequest {
  const plain: Record<string, unknown> = Object.fromEntries(
    Object.entries(data).flatMap(([name, entry]) => (entry ? [[name, entry.value]] : []))
  )
  const inClinic = { ...plain, clinic_id: clinicId }
  // Some endpoints ignore the clinic of the body and take the one of the cookie, which another tab may have changed
  const at = (path: string) => `/api/${path}${path.includes('?') ? '&' : '?'}clinicId=${clinicId}`
  // The endpoints that recognize a repeated try read one name or the other
  const once = { ...inClinic, ...(requestId && { id: requestId }) }
  const onceByRequest = { ...inClinic, ...(requestId && { request_id: requestId }) }

  switch (entity) {
    case 'patient':
      // The form of the screen opens with today as the first visit
      return { url: at('patients'), body: { first_visit_date: toClinicDateISO(), ...onceByRequest } }
    case 'treatment':
      return { url: at('treatments'), body: treatmentBody(onceByRequest, data.service_id?.detail ?? {}) }
    case 'service': {
      const { base_price_cents, ...service } = inClinic as Record<string, unknown>
      // The person says what the patient pays. A base price would get the margin on top
      return { url: at('services'), body: { ...service, original_price_cents: base_price_cents } }
    }
    case 'supply':
      return { url: at('supplies'), body: once }
    case 'asset':
      return { url: at('assets'), body: once }
    case 'fixedCost':
      // What is paid each time and how often. The endpoint works out the month, as it does for its screen
      return { url: at('fixed-costs'), body: once }
    case 'expense':
      return { url: at('expenses'), body: { ...once, ...data.category?.detail } }
    case 'campaign':
      return { url: at('marketing/campaigns'), body: inClinic }
    case 'platform':
      return { url: at('marketing/platforms'), body: { display_name: plain.name, clinic_id: clinicId } }
    case 'category':
      return { url: at(`categories?type=${CATEGORY_TYPES[String(plain.type)]}`), body: { name: plain.name } }
    case 'clinic':
      return { url: `/api/workspaces/${workspaceId}/clinics`, body: plain }
    case 'workspace':
      return { url: '/api/workspaces', body: plain }
    case 'timeSetting':
      return { url: at('settings/time'), body: inClinic }
    case 'patientSource':
      return { url: at('patient-sources'), body: inClinic }
  }
}
