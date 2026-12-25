import { NextRequest, NextResponse } from 'next/server'
import { getTranslations } from 'next-intl/server'
import { z } from 'zod'
import { getClinicRecord, isAdvertising } from '@/app/api/expenses/expense-links'
import { findSharesProblem, splitSpend, toCampaignLink, type CampaignLink } from '@/lib/calc/campaign-shares'
import { createMarketingExpenseFilter } from '@/lib/calc/marketing'
import { ALL_TIME_START } from '@/lib/calc/period'
import { listConvexDocumentsByClinic, listConvexTable, patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import { toClinicDateISO } from '@/lib/date-utils'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { clinicActor } from '@/lib/security/clinic-actor'
import type { CampaignOption, CampaignSpend, SpendExpense } from '@/lib/types/campaign-spend'
import { failure, readChange, serverError } from '../../store'

export const dynamic = 'force-dynamic'

type Categories = Parameters<typeof createMarketingExpenseFilter>[0]
/** What this route reads of an expense, a campaign or a category. Convex does not say what each row has. */
type Row = CampaignLink & Categories[number] & {
  legacyId?: string
  clinic_id?: string | null
  platform_id?: string | null
  is_active?: boolean
  is_archived?: boolean
  expense_date?: string
  description?: string | null
  vendor?: string | null
  amount_cents?: number
  category?: string | null
}
type Known = ReadonlySet<string>

const idOf = (row: Row) => String(row.id || row.legacyId)

const spendSchema = z.object({
  expense_id: z.string().min(1),
  /** The one on screen. Somebody else could correct it meanwhile. */
  amount_cents: z.number().int(),
  shares: z.array(z.object({ campaign_id: z.string().min(1), amount_cents: z.number().int().positive() })),
})

async function refuse(status: number, code: string, message: string) {
  const t = await getTranslations()
  return failure(status, code, t(`dashboardComponents.campaignSpend.errors.${message}`)).error
}

async function readCategories(clinicId: string) {
  const rows = (await listConvexTable('categories')) as Row[]
  // The table has the ones of every clinic, and another one can use the same name
  return rows.filter((row) => !row.clinic_id || row.clinic_id === clinicId)
}

/** The ones that are running first, and at the end the ones that were put away. */
async function readOptions(clinicId: string, categories: Row[] = []): Promise<CampaignOption[]> {
  const rows = (await listConvexDocumentsByClinic('marketing_campaigns', clinicId)) as Row[]
  const rank = { active: 0, inactive: 1, archived: 2 }
  return rows
    .map((row): CampaignOption => {
      const platform = categories.find((category) => idOf(category) === String(row.platform_id))
      return {
        id: idOf(row),
        name: String(row.name ?? ''),
        platform_name: platform?.display_name || platform?.name || '',
        status: row.is_archived ? 'archived' : row.is_active ? 'active' : 'inactive',
      }
    })
    .sort((a, b) => rank[a.status] - rank[b.status] || a.name.localeCompare(b.name))
}

function toSpend(row: Row, known: Known): SpendExpense {
  const { shares, unlinkedCents } = splitSpend(row, known)
  return {
    id: idOf(row),
    expense_date: String(row.expense_date ?? '').slice(0, 10),
    description: row.description || '',
    vendor: row.vendor || '',
    amount_cents: Number(row.amount_cents) || 0,
    shares,
    unlinked_cents: unlinkedCents,
  }
}

/**
 * GET /api/marketing/campaigns/spend?clinicId&startDate&endDate
 *
 * What was spent on advertising in the period, how it is shared, and the campaigns to link it to.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl
    const actor = await clinicActor('campaigns.view', searchParams.get('clinicId'))
    if ('error' in actor) return actor.error
    const { userId, clinicId } = actor
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'expenses.view')
    if (forbidden) return forbidden

    const [expenses, categories] = await Promise.all([
      listConvexDocumentsByClinic('expenses', clinicId) as Promise<Row[]>,
      readCategories(clinicId),
    ])
    const campaigns = await readOptions(clinicId, categories)
    const known = new Set(campaigns.map((campaign) => campaign.id))
    const isMarketing = createMarketingExpenseFilter(categories)
    // The same days as the return of the campaigns, so the two add up to the same
    const today = toClinicDateISO()
    const from = searchParams.get('startDate') || ALL_TIME_START
    const until = searchParams.get('endDate') || today
    const to = until < today ? until : today

    const data: CampaignSpend = {
      campaigns,
      expenses: expenses
        .filter(isMarketing)
        .map((row) => toSpend(row, known))
        .filter(({ expense_date }) => expense_date >= from && expense_date <= to)
        .sort((a, b) =>
          Number(b.unlinked_cents > 0) - Number(a.unlinked_cents > 0) || b.expense_date.localeCompare(a.expense_date)),
    }
    return NextResponse.json({ data })
  } catch (error) {
    return serverError('list advertising expenses', error)
  }
}

/** PUT /api/marketing/campaigns/spend: links an expense to its campaigns. Without shares it is left without any. */
export async function PUT(request: NextRequest) {
  try {
    const change = await readChange(request, 'expenses.edit')
    if ('error' in change) return change.error
    const { userId, clinicId } = change
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'campaigns.view')
    if (forbidden) return forbidden
    const parsed = spendSchema.safeParse(change.data)
    if (!parsed.success) return await refuse(400, 'INVALID_SHARES', 'invalid')
    const { expense_id, amount_cents, shares } = parsed.data

    const [expense, campaigns] = await Promise.all([getClinicRecord('expenses', expense_id, clinicId), readOptions(clinicId)])
    if (!expense || !(await isAdvertising(clinicId, expense))) return await refuse(404, 'EXPENSE_NOT_FOUND', 'gone')
    const totalCents = Number(expense.amount_cents) || 0
    if (totalCents !== amount_cents) return await refuse(409, 'AMOUNT_CHANGED', 'amountChanged')

    const problem = findSharesProblem(shares, totalCents)
    if (problem) return await refuse(400, 'INVALID_SHARES', problem === 'amount' ? 'invalid' : problem)
    const known = new Set(campaigns.map((campaign) => campaign.id))
    if (shares.some((share) => !known.has(share.campaign_id))) {
      return await refuse(400, 'CAMPAIGN_NOT_FOUND', 'campaignGone')
    }

    const link = toCampaignLink(shares, totalCents)
    await patchConvexDocumentByLegacyId('expenses', expense_id, { ...link, updated_at: new Date().toISOString() })
    return NextResponse.json({ data: toSpend({ ...expense, ...link }, known) })
  } catch (error) {
    return serverError('link advertising expense', error)
  }
}
