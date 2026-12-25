import type { CampaignShare } from '@/lib/calc/campaign-shares'

/** An advertising expense and which part of it belongs to each campaign */
export interface SpendExpense {
  id: string
  expense_date: string
  description: string
  vendor: string
  amount_cents: number
  shares: CampaignShare[]
  unlinked_cents: number
}

export interface CampaignOption {
  id: string
  name: string
  platform_name: string
  status: 'active' | 'inactive' | 'archived'
}

export interface CampaignSpend {
  /** The ones with money to link first */
  expenses: SpendExpense[]
  /** The ones that are running first */
  campaigns: CampaignOption[]
}
