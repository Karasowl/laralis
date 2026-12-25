/**
 * Raw marketing numbers of a period: what was spent, who arrived and what they left.
 * Dates are YYYY-MM-DD at the clinic and both ends are included.
 */
import { toClinicDateISO } from '@/lib/date-utils'
import { createLeadConversion } from './lead-conversion'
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
  /** Patients whose first completed treatment falls in the period. */
  newPatientsCount: number
  totalLeads: number
  /** The ones who came. Who was only registered as a patient is still a lead. */
  convertedLeads: number
  /** Percentage, 0 to 100. */
  conversionRate: number
  /** Without leads, the patients registered in the period take their place. */
  conversionSource: 'leads' | 'patients'
  totalPatients: number
  /** Patients treated in the period. */
  convertedPatients: number
  /** Price of what the whole clinic did in the period, paid or not. */
  totalRevenueCents: number
  /** Income collected in the period from the patients of a campaign. */
  campaignRevenueCents: number
  /** What the patients paid since the first day of the clinic, and how many they are. */
  lifetimeRevenueCents: number
  lifetimePatients: number
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

export function summarizeMarketing(input: MarketingSummaryInput): MarketingSummary {
  const { from, to } = input
  const inPeriod = (date: string) => date >= from && date <= to
  const day = (value: string | null | undefined) => String(value || '').slice(0, 10)

  const isMarketingExpense = createMarketingExpenseFilter(input.categories)
  const completed = input.treatments.filter(treatment => treatment.status === 'completed' && treatment.patient_id)
  const completedInPeriod = completed.filter(treatment => inPeriod(day(treatment.treatment_date)))
  const treatedPatients = new Set(completed.map(treatment => String(treatment.patient_id)))

  const firstDateByPatient = firstTreatmentDateByPatient(completed)
  const { isLead, isConverted } = createLeadConversion(input.patients, firstDateByPatient)
  // Timestamps are in UTC: the evening of the last day belongs to that day at the clinic
  const leads = input.leads.filter(lead => {
    const contactDay = lead.created_at ? toClinicDateISO(lead.created_at) : ''
    return contactDay !== '' && inPeriod(contactDay) && isLead(lead, contactDay)
  })
  const convertedLeads = leads.filter(isConverted).length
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
    newPatientsCount: Array.from(firstDateByPatient.values()).filter(inPeriod).length,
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
    lifetimeRevenueCents: sum(completed.map(collectedRevenueCents)),
    lifetimePatients: treatedPatients.size,
  }
}
