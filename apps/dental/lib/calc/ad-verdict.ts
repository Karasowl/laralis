/**
 * Whether the advertising of a period was worth it: what it cost, who came through the
 * campaigns and what those people paid in the same period. All amounts in cents.
 */
export interface AdResults {
  /** Everything spent on advertising, with and without a campaign. */
  spendCents: number
  /** What the new patients of the campaigns paid in the period. It is not the profit. */
  revenueCents: number
  /** New patients of the period with a campaign. */
  campaignPatients: number
  /** Every new patient of the period. */
  newPatients: number
  /** The clinic created a campaign at some point, even if it is over. */
  hasCampaigns: boolean
}

export type AdVerdictCase =
  | 'worth_it'
  | 'less_back'
  | 'nobody_new'
  /** Money spent by a clinic without campaigns: nobody can say who it brought. */
  | 'spend_without_campaigns'
  /** Patients of a campaign with no spending written down. */
  | 'patients_without_spend'
  | 'no_spend'
  | 'no_campaigns'

export interface AdVerdict {
  case: AdVerdictCase
  /** Cents that came back for each peso, rounded down. Null when nothing was spent. */
  backPerPesoCents: number | null
  /** New patients without a campaign, who are not in these numbers. */
  uncountedPatients: number
}

/** Cents that came back for each peso. Rounded up, $0.996 would read as if all the money had come back. */
export const backPerPeso = (revenueCents: number, spendCents: number): number | null =>
  spendCents > 0 ? Math.floor((revenueCents * 100) / spendCents) : null

function caseOf({ spendCents, revenueCents, campaignPatients, hasCampaigns }: AdResults): AdVerdictCase {
  if (spendCents <= 0) {
    if (campaignPatients > 0) return 'patients_without_spend'
    return hasCampaigns ? 'no_spend' : 'no_campaigns'
  }
  if (!hasCampaigns) return 'spend_without_campaigns'
  if (campaignPatients <= 0) return 'nobody_new'
  return revenueCents < spendCents ? 'less_back' : 'worth_it'
}

export function judgeAds(results: AdResults): AdVerdict {
  const { spendCents, revenueCents, campaignPatients, newPatients } = results
  const hasSomething = spendCents > 0 || campaignPatients > 0

  return {
    case: caseOf(results),
    backPerPesoCents: backPerPeso(revenueCents, spendCents),
    uncountedPatients: hasSomething ? Math.max(0, newPatients - campaignPatients) : 0,
  }
}
