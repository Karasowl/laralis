/**
 * How much of an advertising expense belongs to each campaign. The expense is one real charge and stays
 * one: whole in `campaign_id`, or in parts in `campaign_shares`, which may leave some of it without a campaign.
 */
export interface CampaignShare {
  campaign_id: string
  amount_cents: number
}

export interface CampaignLink {
  campaign_id?: string | null
  campaign_shares?: CampaignShare[] | null
}

type LinkedSpend = CampaignLink & { amount_cents?: number | null }

export const sharedCents = (shares: CampaignShare[] | null | undefined): number =>
  (shares ?? []).reduce((sum, share) => sum + share.amount_cents, 0)

/**
 * The part of each campaign and what nobody linked, which always add up to the expense. A campaign that
 * is not `known` was deleted, and nobody can see its money there.
 */
export function splitSpend(
  { amount_cents, campaign_id, campaign_shares }: LinkedSpend,
  known?: ReadonlySet<string>
): { shares: CampaignShare[]; unlinkedCents: number } {
  const totalCents = Number(amount_cents) || 0
  const isKnown = (id: string) => !known || known.has(id)
  if (campaign_id) {
    return isKnown(String(campaign_id))
      ? { shares: [{ campaign_id: String(campaign_id), amount_cents: totalCents }], unlinkedCents: 0 }
      : { shares: [], unlinkedCents: totalCents }
  }

  const shares: CampaignShare[] = []
  let unlinkedCents = totalCents
  for (const share of campaign_shares ?? []) {
    // Another program could store more than what was spent, and a campaign never cost that
    const cents = Math.min(Number(share.amount_cents) || 0, unlinkedCents)
    if (cents <= 0 || !isKnown(String(share.campaign_id))) continue
    shares.push({ campaign_id: String(share.campaign_id), amount_cents: cents })
    unlinkedCents -= cents
  }
  return { shares, unlinkedCents }
}

export type SharesProblem = 'amount' | 'repeated' | 'tooMuch'

/** Why an expense cannot be linked like this, or null when it can. The screen and the server ask the same. */
export function findSharesProblem(shares: CampaignShare[], totalCents: number): SharesProblem | null {
  if (shares.some(({ amount_cents }) => !Number.isSafeInteger(amount_cents) || amount_cents <= 0)) return 'amount'
  if (new Set(shares.map((share) => share.campaign_id)).size < shares.length) return 'repeated'
  return sharedCents(shares) > totalCents ? 'tooMuch' : null
}

/** The fields that store it. A whole expense goes in the one that every expense already had. */
export function toCampaignLink(shares: CampaignShare[], totalCents: number): Required<CampaignLink> {
  const [first] = shares
  if (shares.length === 1 && first.amount_cents === totalCents) {
    return { campaign_id: first.campaign_id, campaign_shares: null }
  }
  return { campaign_id: null, campaign_shares: first ? shares : null }
}

export const isLinkedTo = ({ campaign_id, campaign_shares }: CampaignLink, campaignId: string): boolean =>
  campaign_id === campaignId || Boolean(campaign_shares?.some((share) => share.campaign_id === campaignId))

/** The fields once a campaign is deleted. Its money is left without a campaign, and the other parts stay. */
export function withoutCampaign({ campaign_id, campaign_shares }: CampaignLink, campaignId: string): Required<CampaignLink> {
  const others = (campaign_shares ?? []).filter((share) => share.campaign_id !== campaignId)
  return {
    campaign_id: campaign_id === campaignId ? null : campaign_id ?? null,
    campaign_shares: others.length > 0 ? others : null,
  }
}
