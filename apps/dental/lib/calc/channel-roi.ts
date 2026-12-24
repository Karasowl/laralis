/**
 * Return of each marketing campaign in a period: what was invested in it and what the
 * patients who arrived because of it left. Dates are YYYY-MM-DD, both ends included.
 */
import { createMarketingExpenseFilter } from './marketing'
import { collectedRevenueCents, type RevenueTreatment } from './metrics'

export interface ChannelRoiInput {
  from: string
  to: string
  campaigns: Array<{ id: string; name?: string | null; code?: string | null; is_active?: boolean | null }>
  patients: Array<{ id: string; campaign_id?: string | null }>
  treatments: Array<RevenueTreatment & { patient_id?: string | null; treatment_date?: string | null }>
  expenses: Array<{
    amount_cents?: number | null
    expense_date?: string | null
    campaign_id?: string | null
    category_id?: string | null
    category?: string | null
  }>
  categories: Parameters<typeof createMarketingExpenseFilter>[0]
  /** Day of the first visit of each patient. */
  firstVisitDates: Map<string, string>
}

export interface ChannelRoi {
  campaign: { id: string; name?: string | null; code?: string | null; isActive?: boolean | null }
  patients: number
  revenueCents: number
  investmentCents: number
  roi: { value: number | null; formatted: string }
}

type RankedChannel = { name?: string | null; roi: number | null; patients: number }

export interface ChannelRoiResult {
  channels: ChannelRoi[]
  summary: {
    totalPatients: number
    totalMarketingExpensesCents: number
    bestChannel: RankedChannel | null
    worstChannel: RankedChannel | null
  }
}

const toRanked = (channel: ChannelRoi | undefined): RankedChannel | null => channel
  ? { name: channel.campaign.name, roi: channel.roi.value, patients: channel.patients }
  : null

export function buildChannelRoi(input: ChannelRoiInput): ChannelRoiResult {
  const inPeriod = (date: string | null | undefined) => {
    const day = String(date || '').slice(0, 10)
    return day >= input.from && day <= input.to
  }
  const sumCents = (rows: Array<{ amount_cents?: number | null }>) =>
    rows.reduce((sum, row) => sum + (Number(row.amount_cents) || 0), 0)

  const campaignByPatient = new Map(
    input.patients
      .filter(patient => patient.campaign_id && inPeriod(input.firstVisitDates.get(String(patient.id))))
      .map(patient => [String(patient.id), String(patient.campaign_id)])
  )
  const totalPatients = campaignByPatient.size

  const isMarketingExpense = createMarketingExpenseFilter(input.categories)
  const marketingExpenses = input.expenses.filter(expense =>
    inPeriod(expense.expense_date) && isMarketingExpense(expense))
  // An expense that stopped being marketing can keep the campaign it had before, and
  // it is not in this list
  const directCentsOf = (campaignId: string) =>
    sumCents(marketingExpenses.filter(expense => String(expense.campaign_id || '') === campaignId))
  // Money without a campaign is shared by the patients of the campaigns without expenses
  const sharedCents = sumCents(marketingExpenses.filter(expense => !expense.campaign_id))
  const sharingPatients = Array.from(campaignByPatient.values()).filter(id => directCentsOf(id) <= 0).length

  const channels = input.campaigns.map((campaign): ChannelRoi => {
    const campaignId = String(campaign.id)
    const patients = Array.from(campaignByPatient.values()).filter(id => id === campaignId).length
    const revenueCents = input.treatments
      .filter(treatment =>
        campaignByPatient.get(String(treatment.patient_id)) === campaignId && inPeriod(treatment.treatment_date))
      .reduce((sum, treatment) => sum + collectedRevenueCents(treatment), 0)

    const directCents = directCentsOf(campaignId)
    const investmentCents = directCents > 0 || sharingPatients === 0
      ? directCents
      : Math.round((patients / sharingPatients) * sharedCents)
    const value = investmentCents > 0 ? ((revenueCents - investmentCents) / investmentCents) * 100 : null

    return {
      campaign: { id: campaign.id, name: campaign.name, code: campaign.code, isActive: campaign.is_active },
      patients,
      revenueCents,
      investmentCents,
      roi: { value, formatted: value === null ? 'No investment basis' : `${value.toFixed(1)}%` },
    }
  }).sort((a, b) => (b.roi.value ?? Number.NEGATIVE_INFINITY) - (a.roi.value ?? Number.NEGATIVE_INFINITY))

  const comparable = channels.filter(channel => channel.roi.value !== null)
  const worstFirst = [...comparable].reverse()

  return {
    channels,
    summary: {
      totalPatients,
      totalMarketingExpensesCents: sumCents(marketingExpenses),
      bestChannel: toRanked(comparable.find(channel => channel.patients > 0) || comparable[0]),
      worstChannel: toRanked(worstFirst.find(channel => channel.patients > 0) || worstFirst[0]),
    },
  }
}
