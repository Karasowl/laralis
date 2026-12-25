/**
 * Return of each marketing campaign in a period: what was spent on it, and what the patients
 * who were new in the period paid in it. Dates are YYYY-MM-DD, both ends included.
 */
import { backPerPeso } from './ad-verdict'
import { splitSpend, type CampaignLink } from './campaign-shares'
import { createMarketingExpenseFilter } from './marketing'
import { collectedRevenueCents, type RevenueTreatment } from './metrics'

export interface ChannelRoiInput {
  from: string
  to: string
  campaigns: Array<{ id: string; name?: string | null; code?: string | null; is_active?: boolean | null }>
  patients: Array<{ id: string; campaign_id?: string | null }>
  treatments: Array<RevenueTreatment & { patient_id?: string | null; treatment_date?: string | null }>
  expenses: Array<CampaignLink & {
    amount_cents?: number | null
    expense_date?: string | null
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

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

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

  const campaignByPatient = new Map(
    input.patients
      .filter(patient => patient.campaign_id && inPeriod(input.firstVisitDates.get(String(patient.id))))
      .map(patient => [String(patient.id), String(patient.campaign_id)])
  )
  const isMarketingExpense = createMarketingExpenseFilter(input.categories)
  // An expense that stopped being marketing can keep the campaign it had, and it is not in this list
  const marketingExpenses = input.expenses.filter(expense =>
    inPeriod(expense.expense_date) && isMarketingExpense(expense))

  const known = new Set(input.campaigns.map(campaign => String(campaign.id)))
  const parts = marketingExpenses.map(expense => splitSpend(expense, known))
  const spentOn = new Map<string, number>()
  for (const { campaign_id, amount_cents } of parts.flatMap(({ shares }) => shares)) {
    spentOn.set(campaign_id, (spentOn.get(campaign_id) ?? 0) + amount_cents)
  }

  const channels = input.campaigns.map((campaign): ChannelRoi => {
    const campaignId = String(campaign.id)
    const revenueCents = input.treatments
      .filter(treatment =>
        campaignByPatient.get(String(treatment.patient_id)) === campaignId && inPeriod(treatment.treatment_date))
      .reduce((sum, treatment) => sum + collectedRevenueCents(treatment), 0)
    const investmentCents = spentOn.get(campaignId) ?? 0
    const value = returnOf(revenueCents, investmentCents)

    return {
      campaign: { id: campaign.id, name: campaign.name, code: campaign.code, isActive: campaign.is_active },
      patients: Array.from(campaignByPatient.values()).filter(id => id === campaignId).length,
      revenueCents,
      investmentCents,
      roi: { value, formatted: value === null ? 'No investment basis' : `${value.toFixed(1)}%` },
    }
  }).sort((a, b) => (b.roi.value ?? Number.NEGATIVE_INFINITY) - (a.roi.value ?? Number.NEGATIVE_INFINITY))

  const comparable = channels.filter(channel => channel.roi.value !== null)
  const worstFirst = [...comparable].reverse()

  return {
    channels,
    withoutCampaignCents: sum(parts.map(({ unlinkedCents }) => unlinkedCents)),
    summary: {
      totalPatients: campaignByPatient.size,
      totalMarketingExpensesCents: sum(marketingExpenses.map(expense => Number(expense.amount_cents) || 0)),
      bestChannel: toRanked(comparable.find(channel => channel.patients > 0) || comparable[0]),
      worstChannel: toRanked(worstFirst.find(channel => channel.patients > 0) || worstFirst[0]),
    },
  }
}

/**
 * Everything that was spent and earned, and the return of that money. While some of it has no campaign,
 * the return counts all of it with all that the campaigns brought: without it, it looked much better
 * than it was. Once all of it is linked, only the campaigns that cost something count.
 */
export function totalCampaigns(
  campaigns: Array<{ investmentCents: number; revenueCents: number }>,
  withoutCampaignCents = 0
) {
  // What a free campaign brings is not the return of the money of another one
  const paid = campaigns.filter(campaign => campaign.investmentCents > 0)
  const paidInvestmentCents = sum(paid.map(campaign => campaign.investmentCents))
  const paidRevenueCents = sum(paid.map(campaign => campaign.revenueCents))
  const investmentCents = paidInvestmentCents + withoutCampaignCents
  const revenueCents = sum(campaigns.map(campaign => campaign.revenueCents))

  // When no campaign spent or brought anything, nobody knows what the advertising did. It did not lose it all
  const isKnown = paid.length > 0 || revenueCents > 0
  const costCents = withoutCampaignCents > 0 ? investmentCents : paidInvestmentCents
  const broughtCents = withoutCampaignCents > 0 ? revenueCents : paidRevenueCents

  return {
    investmentCents,
    revenueCents,
    paidInvestmentCents,
    paidRevenueCents,
    roi: isKnown ? returnOf(broughtCents, costCents) : null,
    /** Cents that came back for each peso, as every campaign says it. */
    backPerPesoCents: isKnown ? backPerPeso(broughtCents, costCents) : null,
    /** Pesos that came back for each peso spent. */
    roas: isKnown && costCents > 0 ? broughtCents / costCents : null,
  }
}
