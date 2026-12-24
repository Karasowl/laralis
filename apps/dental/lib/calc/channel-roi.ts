/**
 * Return of each marketing campaign in a period: what was spent on it, and what the patients
 * who were new in the period paid in it. Dates are YYYY-MM-DD, both ends included.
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
  /** Day of the first completed treatment of each patient. */
  firstVisitDates: Map<string, string>
}

export interface ChannelRoi {
  campaign: { id: string; name?: string | null; code?: string | null; isActive?: boolean | null }
  /** The ones who were new in the period. Who came back is a result of the period when they arrived. */
  patients: number
  /** What those patients paid in the period. */
  revenueCents: number
  /** Only what was linked to the campaign. */
  investmentCents: number
  roi: { value: number | null; formatted: string }
}

type RankedChannel = { name?: string | null; roi: number | null; patients: number }

export interface ChannelRoiResult {
  channels: ChannelRoi[]
  /** Marketing money that nobody linked to a campaign, so it is not known who it brought. */
  withoutCampaignCents: number
  summary: {
    totalPatients: number
    totalMarketingExpensesCents: number
    bestChannel: RankedChannel | null
    worstChannel: RankedChannel | null
  }
}

/** Percentage, null when nothing was spent. */
const returnOf = (revenueCents: number, investmentCents: number) =>
  investmentCents > 0 ? ((revenueCents - investmentCents) / investmentCents) * 100 : null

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
  const isMarketingExpense = createMarketingExpenseFilter(input.categories)
  // An expense that stopped being marketing can keep the campaign it had, and it is not in this list
  const marketingExpenses = input.expenses.filter(expense =>
    inPeriod(expense.expense_date) && isMarketingExpense(expense))

  const channels = input.campaigns.map((campaign): ChannelRoi => {
    const campaignId = String(campaign.id)
    const revenueCents = input.treatments
      .filter(treatment =>
        campaignByPatient.get(String(treatment.patient_id)) === campaignId && inPeriod(treatment.treatment_date))
      .reduce((sum, treatment) => sum + collectedRevenueCents(treatment), 0)
    const investmentCents = sumCents(
      marketingExpenses.filter(expense => String(expense.campaign_id || '') === campaignId)
    )
    const value = returnOf(revenueCents, investmentCents)

    return {
      campaign: { id: campaign.id, name: campaign.name, code: campaign.code, isActive: campaign.is_active },
      patients: Array.from(campaignByPatient.values()).filter(id => id === campaignId).length,
      revenueCents,
      investmentCents,
      roi: { value, formatted: value === null ? 'No investment basis' : `${value.toFixed(1)}%` },
    }
  }).sort((a, b) => (b.roi.value ?? Number.NEGATIVE_INFINITY) - (a.roi.value ?? Number.NEGATIVE_INFINITY))

  const known = new Set(input.campaigns.map(campaign => String(campaign.id)))
  const comparable = channels.filter(channel => channel.roi.value !== null)
  const worstFirst = [...comparable].reverse()

  return {
    channels,
    withoutCampaignCents: sumCents(
      marketingExpenses.filter(expense => !expense.campaign_id || !known.has(String(expense.campaign_id)))
    ),
    summary: {
      totalPatients: campaignByPatient.size,
      totalMarketingExpensesCents: sumCents(marketingExpenses),
      bestChannel: toRanked(comparable.find(channel => channel.patients > 0) || comparable[0]),
      worstChannel: toRanked(worstFirst.find(channel => channel.patients > 0) || worstFirst[0]),
    },
  }
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

/** Everything that was spent and earned, and the return of the campaigns that cost something. */
export function totalCampaigns(
  campaigns: Array<{ investmentCents: number; revenueCents: number }>,
  withoutCampaignCents = 0
) {
  // What a free campaign brings is not the return of the money of another one
  const paid = campaigns.filter(campaign => campaign.investmentCents > 0)
  const paidInvestmentCents = sum(paid.map(campaign => campaign.investmentCents))
  const paidRevenueCents = sum(paid.map(campaign => campaign.revenueCents))

  return {
    investmentCents: paidInvestmentCents + withoutCampaignCents,
    revenueCents: sum(campaigns.map(campaign => campaign.revenueCents)),
    paidInvestmentCents,
    paidRevenueCents,
    roi: returnOf(paidRevenueCents, paidInvestmentCents),
    /** Pesos that came back for each peso spent. */
    roas: paidInvestmentCents > 0 ? paidRevenueCents / paidInvestmentCents : null,
  }
}
