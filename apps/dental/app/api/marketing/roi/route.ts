import { NextRequest, NextResponse } from 'next/server'
import { withPermission } from '@/lib/middleware/with-permission'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { collectedRevenueCents, normalizeCostCategory } from '@/lib/calc/metrics'

export const dynamic = 'force-dynamic'


interface MarketingROIData {
  period: string // YYYY-MM format
  investmentCents: number
  revenueCents: number
  patientsCount: number
  roi: number
  avgRevenuePerPatientCents: number
}

type ImportedRecord = Record<string, any>

function normalizeConvexRecord(row: ImportedRecord) {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row
  return rest
}

/** Marketing expenses, completed treatments and new patients of the clinic between two dates. */
async function getMarketingROIFromConvex(
  clinicId: string,
  startDateOnly: string,
  endDateOnly: string,
  startTimestamp: string,
  endTimestamp: string
) {
  const [expenses, treatments, patients] = await Promise.all([
    listConvexDocumentsByClinic('expenses', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('treatments', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('patients', clinicId, 10000) as Promise<ImportedRecord[]>,
  ])

  const filteredExpenses = expenses
    .map(normalizeConvexRecord)
    .filter((row) => {
      const date = String(row.expense_date ?? '')
      if (!date) return false
      if (date < startDateOnly || date > endDateOnly) return false
      return normalizeCostCategory(row.category) === 'Marketing'
    })

  const filteredTreatments = treatments
    .map(normalizeConvexRecord)
    .filter((row) => {
      if (row.status !== 'completed') return false
      const date = String(row.treatment_date ?? '')
      if (!date) return false
      return date >= startDateOnly && date <= endDateOnly
    })

  const filteredPatients = patients
    .map(normalizeConvexRecord)
    .filter((row) => {
      const createdAt = String(row.created_at ?? '')
      if (!createdAt) return false
      return createdAt >= startTimestamp && createdAt <= endTimestamp
    })

  return { expenses: filteredExpenses, treatments: filteredTreatments, patients: filteredPatients }
}

export const GET = withPermission('campaigns.view', async (request: NextRequest, context) => {
  try {
    const searchParams = request.nextUrl.searchParams
    const clinicId = context.clinicId
    const months = parseInt(searchParams.get('months') || '6')

    // Calculate date range
    const endDate = new Date()
    const startDate = new Date()
    startDate.setMonth(startDate.getMonth() - months)

    // clinicId is already verified for this person by withPermission.
    const { expenses, treatments, patients } = await getMarketingROIFromConvex(
      clinicId,
      startDate.toISOString().split('T')[0],
      endDate.toISOString().split('T')[0],
      startDate.toISOString(),
      endDate.toISOString()
    )

    // Group data by month
    const monthlyData = new Map<string, MarketingROIData>()

    // Process expenses
    expenses.forEach((expense) => {
      const period = expense.expense_date.substring(0, 7) // YYYY-MM
      if (!monthlyData.has(period)) {
        monthlyData.set(period, {
          period,
          investmentCents: 0,
          revenueCents: 0,
          patientsCount: 0,
          roi: 0,
          avgRevenuePerPatientCents: 0
        })
      }
      const data = monthlyData.get(period)!
      data.investmentCents += expense.amount_cents || 0
    })

    // Process treatments
    treatments.forEach((treatment) => {
      const period = treatment.treatment_date.substring(0, 7) // YYYY-MM
      if (!monthlyData.has(period)) {
        monthlyData.set(period, {
          period,
          investmentCents: 0,
          revenueCents: 0,
          patientsCount: 0,
          roi: 0,
          avgRevenuePerPatientCents: 0
        })
      }
      const data = monthlyData.get(period)!
      data.revenueCents += collectedRevenueCents(treatment)
    })

    // Process patients
    patients.forEach((patient) => {
      const period = patient.created_at.substring(0, 7) // YYYY-MM
      if (!monthlyData.has(period)) {
        monthlyData.set(period, {
          period,
          investmentCents: 0,
          revenueCents: 0,
          patientsCount: 0,
          roi: 0,
          avgRevenuePerPatientCents: 0
        })
      }
      const data = monthlyData.get(period)!
      data.patientsCount += 1
    })

    // Calculate ROI and averages
    const result: MarketingROIData[] = []
    monthlyData.forEach((data) => {
      if (data.investmentCents > 0) {
        data.roi = ((data.revenueCents - data.investmentCents) / data.investmentCents) * 100
      }
      if (data.patientsCount > 0) {
        data.avgRevenuePerPatientCents = Math.round(data.revenueCents / data.patientsCount)
      }
      result.push(data)
    })

    // Sort by period descending
    result.sort((a, b) => b.period.localeCompare(a.period))

    // Calculate totals
    const totals = result.reduce(
      (acc, curr) => ({
        totalInvestment: acc.totalInvestment + curr.investmentCents,
        totalRevenue: acc.totalRevenue + curr.revenueCents,
        totalPatients: acc.totalPatients + curr.patientsCount
      }),
      { totalInvestment: 0, totalRevenue: 0, totalPatients: 0 }
    )

    const overallROI = totals.totalInvestment > 0
      ? ((totals.totalRevenue - totals.totalInvestment) / totals.totalInvestment) * 100
      : 0

    const avgRevenuePerPatient = totals.totalPatients > 0
      ? Math.round(totals.totalRevenue / totals.totalPatients)
      : 0

    return NextResponse.json({
      periods: result,
      summary: {
        totalInvestmentCents: totals.totalInvestment,
        totalRevenueCents: totals.totalRevenue,
        totalPatients: totals.totalPatients,
        overallROI: Math.round(overallROI * 10) / 10,
        avgRevenuePerPatientCents: avgRevenuePerPatient,
        avgInvestmentPerPatientCents: totals.totalPatients > 0
          ? Math.round(totals.totalInvestment / totals.totalPatients)
          : 0
      }
    })
  } catch (error) {
    console.error('Error in marketing ROI API:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
})
