/**
 * Raw marketing numbers of a period: what was spent, who arrived and what they left.
 * Dates are YYYY-MM-DD at the clinic and both ends are included.
 */
import { toClinicDateISO } from '@/lib/date-utils'
import { calculateConversionRate, createMarketingExpenseFilter } from './marketing'
import { collectedRevenueCents, completedBilledRevenueCents, type RevenueTreatment } from './metrics'
import { firstTreatmentDateByPatient } from './patient-metrics'

type MarketingTreatment = RevenueTreatment & {
  patient_id?: string | null
  treatment_date?: string | null
}

interface MarketingLead {
  created_at?: string | null
  status?: string | null
  converted_patient_id?: string | null
  phone?: string | null
}

interface MarketingPatient {
  id: string
  phone?: string | null
  campaign_id?: string | null
  acquisition_date?: string | null
  created_at?: string | null
}

export interface MarketingSummaryInput {
  from: string
  to: string
  expenses: Array<{
    expense_date?: string | null
    amount_cents?: number | null
    category_id?: string | null
    category?: string | null
  }>
  categories: Parameters<typeof createMarketingExpenseFilter>[0]
  treatments: MarketingTreatment[]
  leads: MarketingLead[]
  patients: MarketingPatient[]
}

export interface MarketingSummary {
  marketingExpensesCents: number
  /** Patients whose first treatment falls in the period. */
  newPatientsCount: number
  totalLeads: number
  convertedLeads: number
  /** Percentage, 0 to 100. */
  conversionRate: number
  /** Without leads, the patients registered in the period take their place. */
  conversionSource: 'leads' | 'patients'
  totalPatients: number
  /** Patients treated in the period. */
  convertedPatients: number
  /** Income of the whole clinic in the period. */
  totalRevenueCents: number
  /** Income collected in the period from the patients of a campaign. */
  campaignRevenueCents: number
  /** Income and patients since the first day of the clinic. */
  lifetimeRevenueCents: number
  lifetimePatients: number
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

/** Last ten digits: the same number is stored with and without the country code. */
const phoneKey = (phone: string | null | undefined) => {
  const digits = String(phone || '').replace(/\D/g, '')
  return digits.length >= 10 ? digits.slice(-10) : null
}

export function summarizeMarketing(input: MarketingSummaryInput): MarketingSummary {
  const { from, to } = input
  const inPeriod = (date: string) => date >= from && date <= to
  const day = (value: string | null | undefined) => String(value || '').slice(0, 10)

  const isMarketingExpense = createMarketingExpenseFilter(input.categories)
  const completed = input.treatments.filter(treatment => treatment.status === 'completed' && treatment.patient_id)
  const completedInPeriod = completed.filter(treatment => inPeriod(day(treatment.treatment_date)))
  const treatedPatients = new Set(completed.map(treatment => String(treatment.patient_id)))

  // Timestamps are in UTC: the evening of the last day belongs to that day at the clinic
  const contacts = input.leads
    .map(lead => ({ ...lead, day: lead.created_at ? toClinicDateISO(lead.created_at) : '' }))
    .filter(lead => lead.day && inPeriod(lead.day))
  const firstDateByPatient = firstTreatmentDateByPatient(completed)
  const firstDateByPhone = new Map<string, string>()
  for (const patient of input.patients) {
    const phone = phoneKey(patient.phone)
    const first = firstDateByPatient.get(String(patient.id))
    if (phone && first && first < (firstDateByPhone.get(phone) ?? '9999')) firstDateByPhone.set(phone, first)
  }
  // Every number that writes is saved as a lead, also the patient who confirms a date
  const cameOn = (lead: MarketingLead) => firstDateByPhone.get(phoneKey(lead.phone) ?? '')
  const isMarked = (lead: MarketingLead) => lead.status === 'converted' || Boolean(lead.converted_patient_id)
  const leads = contacts.filter(lead => {
    const firstVisit = cameOn(lead)
    return isMarked(lead) || !firstVisit || firstVisit >= lead.day
  })
  // Someone who wrote and then came is a converted lead, also when nobody marked it
  const convertedLeads = leads.filter(lead => isMarked(lead) || cameOn(lead)).length
  const registered = input.patients.filter(patient => {
    const date = day(patient.acquisition_date) || (patient.created_at ? toClinicDateISO(patient.created_at) : '')
    return inPeriod(date)
  })
  const registeredAndTreated = registered.filter(patient => treatedPatients.has(String(patient.id))).length

  const campaignPatients = new Set(
    input.patients.filter(patient => patient.campaign_id).map(patient => String(patient.id))
  )

  return {
    marketingExpensesCents: sum(input.expenses
      .filter(expense => inPeriod(day(expense.expense_date)) && isMarketingExpense(expense))
      .map(expense => Number(expense.amount_cents) || 0)),
    newPatientsCount: Array.from(firstTreatmentDateByPatient(input.treatments).values()).filter(inPeriod).length,
    totalLeads: leads.length,
    convertedLeads,
    conversionRate: leads.length > 0
      ? calculateConversionRate(convertedLeads, leads.length)
      : calculateConversionRate(registeredAndTreated, registered.length),
    conversionSource: leads.length > 0 ? 'leads' : 'patients',
    totalPatients: input.patients.length,
    convertedPatients: new Set(completedInPeriod.map(treatment => treatment.patient_id)).size,
    totalRevenueCents: sum(completedInPeriod.map(completedBilledRevenueCents)),
    campaignRevenueCents: sum(completedInPeriod
      .filter(treatment => campaignPatients.has(String(treatment.patient_id)))
      .map(collectedRevenueCents)),
    lifetimeRevenueCents: sum(completed.map(completedBilledRevenueCents)),
    lifetimePatients: treatedPatients.size,
  }
}
