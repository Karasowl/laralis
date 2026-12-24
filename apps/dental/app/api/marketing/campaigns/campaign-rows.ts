import type { ChannelRoiInput } from '@/lib/calc/channel-roi'
import { getFirstTreatmentDateByPatient } from '@/lib/calc/patient-acquisition'
import { firstTreatmentDateByPatient } from '@/lib/calc/patient-metrics'
import { listConvexDocumentsByClinic, listConvexTable } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { supabaseAdmin } from '@/lib/supabaseAdmin'

export type CampaignRow = ChannelRoiInput['campaigns'][number] & {
  name: string
  platform_id: string
  is_archived?: boolean | null
}

type CampaignRows = Omit<ChannelRoiInput, 'from' | 'to' | 'campaigns'> & {
  /** All of them, because the archived ones also spent and brought patients. */
  campaigns: CampaignRow[]
}

type Dates = Pick<ChannelRoiInput, 'from' | 'to'>

async function fromConvex(clinicId: string): Promise<CampaignRows> {
  const [campaigns, patients, treatments, expenses, categories] = await Promise.all([
    listConvexDocumentsByClinic('marketing_campaigns', clinicId, 10000),
    listConvexDocumentsByClinic('patients', clinicId, 10000),
    listConvexDocumentsByClinic('treatments', clinicId, 10000),
    listConvexDocumentsByClinic('expenses', clinicId, 10000),
    listConvexTable('categories', 10000),
  ])
  return {
    campaigns,
    patients,
    treatments,
    expenses,
    // The table has the ones of every clinic, and another one can use the same name
    categories: categories.filter(row => !row.clinic_id || row.clinic_id === clinicId),
    firstVisitDates: firstTreatmentDateByPatient(treatments),
  } as unknown as CampaignRows
}

async function fromSupabase(clinicId: string, { from, to }: Dates): Promise<CampaignRows> {
  const [campaigns, patients, treatments, expenses, categories, firstVisitDates] = await Promise.all([
    // The production table does not have the description, start_date and end_date columns:
    // selecting them fails with 42703.
    supabaseAdmin
      .from('marketing_campaigns')
      .select('id, name, code, platform_id, is_active, is_archived')
      .eq('clinic_id', clinicId),
    supabaseAdmin.from('patients').select('id, campaign_id').eq('clinic_id', clinicId).not('campaign_id', 'is', null),
    supabaseAdmin
      .from('treatments')
      .select('patient_id, price_cents, amount_paid_cents, is_paid, is_refunded, status, treatment_date')
      .eq('clinic_id', clinicId)
      .eq('status', 'completed')
      .gte('treatment_date', from)
      .lte('treatment_date', to),
    supabaseAdmin
      .from('expenses')
      .select('amount_cents, expense_date, campaign_id, category_id, category')
      .eq('clinic_id', clinicId)
      .gte('expense_date', from)
      .lte('expense_date', to),
    supabaseAdmin
      .from('categories')
      .select('id, name, display_name, parent_id')
      .or(`clinic_id.eq.${clinicId},is_system.eq.true`),
    getFirstTreatmentDateByPatient(clinicId),
  ])
  for (const { error } of [campaigns, patients, treatments, expenses, categories]) {
    if (error) throw error
  }
  return {
    campaigns: campaigns.data || [],
    patients: patients.data || [],
    treatments: treatments.data || [],
    expenses: expenses.data || [],
    categories: categories.data || [],
    firstVisitDates,
  }
}

/** What the return of the campaigns is made of. The two routes that give it read it here. */
export function readCampaignRows(clinicId: string, dates: Dates): Promise<CampaignRows> {
  return shouldReturnConvexData('marketing_campaigns') ? fromConvex(clinicId) : fromSupabase(clinicId, dates)
}
