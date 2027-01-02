/**
 * Profitability of each service: what it sold, what it cost and what it left.
 */
import { completedBilledRevenueCents } from './metrics'
import { familyKey, normalizeFamilyName } from './service-family'
import { treatmentFixedCostCents, treatmentMinutes } from './treatment-cost'

/** Groups the treatments that no longer have a service. */
export const UNKNOWN_SERVICE_ID = 'unknown'

/** One or two sales say what those patients paid, not how good the service is. */
export const MIN_SALES_TO_CLASSIFY = 5

/** Completed treatment with the service it belongs to, or null when it was deleted. */
export type RoiTreatmentRow = {
  id: string
  service_id: string | null
  price_cents: number | null
  fixed_cost_per_minute_cents: number | null
  variable_cost_cents: number | null
  minutes: number | null
  duration_minutes?: number | null
  is_refunded?: boolean | null
  treatment_date: string | null
  status: string | null
  services: { id: string; name: string | null; family_name?: string | null; is_active?: boolean } | null
}

/** Texts that the person reads, in the language of the app. */
export interface RoiLabels {
  unknownService?: string
  categories?: Record<ServiceROI['category'], string>
}

const DEFAULT_CATEGORY_LABELS: Record<ServiceROI['category'], string> = {
  star: 'Estrella',
  gem: 'Joya Oculta',
  volume: 'Volumen',
  review: 'Revisar',
  few_sales: 'Pocos datos',
}

export interface ServiceROI {
  service_id: string
  service_name: string
  family_name?: string | null
  is_active?: boolean
  /** Only on a rollup, so a service is counted once even when the breakdown is open. */
  members?: ServiceROI[]

  // Métricas básicas
  total_sales: number           // Frecuencia de venta
  total_revenue_cents: number   // Ingresos totales
  total_cost_cents: number      // Costos totales (fijos + variables)
  total_profit_cents: number    // Ganancia total

  // Métricas por unidad
  avg_profit_per_sale_cents: number  // Ganancia promedio/venta
  avg_revenue_per_sale_cents: number // Ticket promedio
  avg_cost_per_sale_cents: number    // Costo promedio/venta

  // Eficiencia
  total_minutes: number              // Total de minutos trabajados
  profit_per_hour_cents: number      // Ganancia/hora trabajada
  roi_percentage: number | null      // ROI real, null without a cost basis

  // Clasificación automática, 'few_sales' when there is too little data to give one
  category: 'star' | 'gem' | 'volume' | 'review' | 'few_sales'
  category_label: string
}

export interface ROIAnalysis {
  services: ServiceROI[]
  period_start: string
  period_end: string
  totals: {
    total_profit_cents: number
    total_revenue_cents: number
    total_sales: number
    avg_roi_percentage: number | null
  }
  insights: {
    top_profit_service: ServiceROI | null
    top_profit_per_sale_service: ServiceROI | null
    top_frequency_service: ServiceROI | null
    hidden_gems: ServiceROI[]
    needs_review: ServiceROI[]
  }
}

function classifyService(
  service: Omit<ServiceROI, 'category' | 'category_label'>,
  medianSales: number,
  medianProfitPerSale: number
): ServiceROI['category'] {
  if (service.total_sales < MIN_SALES_TO_CLASSIFY) return 'few_sales'
  const isHighFrequency = service.total_sales >= medianSales
  // Being the best of a losing group is not a high profit
  const isHighProfit = service.avg_profit_per_sale_cents > 0
    && service.avg_profit_per_sale_cents >= medianProfitPerSale

  if (isHighProfit) return isHighFrequency ? 'star' : 'gem'
  return isHighFrequency ? 'volume' : 'review'
}

function calculateMedian(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid]
}

type RevenueAndCost = Pick<ServiceROI,
  'service_id' | 'service_name' | 'family_name' | 'is_active' | 'members' |
  'total_sales' | 'total_revenue_cents' | 'total_cost_cents' | 'total_minutes'
>

/**
 * A sale is a completed treatment that was not refunded. The refunded ones only
 * add what they cost, and the ones of deleted services go together in one row.
 */
export function buildRoiAnalysis(
  treatments: RoiTreatmentRow[],
  startDateStr: string,
  endDateStr: string,
  labels: RoiLabels = {}
): ROIAnalysis {
  const services = new Map<string, RevenueAndCost>()
  for (const treatment of treatments ?? []) {
    const serviceId = (treatment.services && treatment.service_id) || UNKNOWN_SERVICE_ID
    const service = services.get(serviceId) ?? {
      service_id: serviceId,
      service_name: treatment.services?.name || labels.unknownService || 'Unknown Service',
      family_name: normalizeFamilyName(treatment.services?.family_name),
      is_active: treatment.services?.is_active !== false,
      total_sales: 0,
      total_revenue_cents: 0,
      total_cost_cents: 0,
      total_minutes: 0,
    }
    if (treatment.is_refunded !== true) service.total_sales += 1
    service.total_revenue_cents += completedBilledRevenueCents(treatment)
    service.total_cost_cents += treatmentFixedCostCents(treatment) + (treatment.variable_cost_cents || 0)
    service.total_minutes += treatmentMinutes(treatment)
    services.set(serviceId, service)
  }
  return analyzeTotals(Array.from(services.values()), startDateStr, endDateStr, labels)
}

/** Use period sums, never rounded averages or today's catalog prices. Unassigned services stand alone. */
export function groupRoiByFamily(data: ROIAnalysis, labels: RoiLabels = {}): ROIAnalysis {
  const groups = new Map<string, RevenueAndCost>()
  for (const service of data.services) {
    const name = normalizeFamilyName(service.family_name)
    const key = familyKey(name)
    if (!key || !name) {
      groups.set(service.service_id, service)
      continue
    }
    const family: RevenueAndCost = groups.get(key) ?? {
      service_id: key,
      service_name: name,
      family_name: name,
      members: [],
      total_sales: 0,
      total_revenue_cents: 0,
      total_cost_cents: 0,
      total_minutes: 0,
    }
    family.members?.push(service)
    family.total_sales += service.total_sales
    family.total_revenue_cents += service.total_revenue_cents
    family.total_cost_cents += service.total_cost_cents
    family.total_minutes += service.total_minutes
    groups.set(key, family)
  }
  const grouped = analyzeTotals(Array.from(groups.values()), data.period_start, data.period_end, labels)
  // A change of view must not change the clinic's return, which excludes services with no cost basis.
  return { ...grouped, totals: data.totals }
}

function analyzeTotals(rows: RevenueAndCost[], startDateStr: string, endDateStr: string, labels: RoiLabels): ROIAnalysis {
  const servicesWithoutCategory = rows.map(service => {
    const totalCostCents = service.total_cost_cents
    const totalProfitCents = service.total_revenue_cents - totalCostCents
    const perSale = (cents: number) => service.total_sales > 0 ? Math.round(cents / service.total_sales) : 0
    const profitPerHourCents = service.total_minutes > 0
      ? Math.round((totalProfitCents / service.total_minutes) * 60)
      : 0
    const roiPercentage: number | null = totalCostCents > 0
      ? Math.round((totalProfitCents / totalCostCents) * 100)
      : null

    return {
      ...service,
      total_profit_cents: totalProfitCents,
      avg_profit_per_sale_cents: perSale(totalProfitCents),
      avg_revenue_per_sale_cents: perSale(service.total_revenue_cents),
      avg_cost_per_sale_cents: perSale(totalCostCents),
      profit_per_hour_cents: profitPerHourCents,
      roi_percentage: roiPercentage
    }
  })

  // Calculate medians for classification. Every service sold counts here, also the ones with too
  // few sales to get a group. Services that no longer exist are not one service, and nobody can
  // promote them or change their price.
  const rankedServices = servicesWithoutCategory.filter(s => s.service_id !== UNKNOWN_SERVICE_ID && s.total_sales > 0)
  const salesValues = rankedServices.map(s => s.total_sales)
  const profitPerSaleValues = rankedServices.map(s => s.avg_profit_per_sale_cents)

  const medianSales = calculateMedian(salesValues)
  const medianProfitPerSale = calculateMedian(profitPerSaleValues)

  // Classify services
  const services: ServiceROI[] = servicesWithoutCategory.map(service => {
    if (service.service_id === UNKNOWN_SERVICE_ID) {
      return { ...service, category: 'review' as const, category_label: service.service_name }
    }
    const category = classifyService(service, medianSales, medianProfitPerSale)
    return {
      ...service,
      category,
      category_label: labels.categories?.[category] ?? DEFAULT_CATEGORY_LABELS[category]
    }
  })

  // Sort by total profit (most important)
  services.sort((a, b) => b.total_profit_cents - a.total_profit_cents)

  // Calculate totals and insights
  const totalProfitCents = services.reduce((sum, s) => sum + s.total_profit_cents, 0)
  const totalRevenueCents = services.reduce((sum, s) => sum + s.total_revenue_cents, 0)
  const totalSales = services.reduce((sum, s) => sum + s.total_sales, 0)
  // What a service without costs earned came from no investment, so it has no return to average
  const withCost = services.filter(s => s.total_cost_cents > 0)
  const totalCostCents = withCost.reduce((sum, s) => sum + s.total_cost_cents, 0)
  const avgRoiPercentage: number | null = totalCostCents > 0
    ? Math.round((withCost.reduce((sum, s) => sum + s.total_profit_cents, 0) / totalCostCents) * 100)
    : null

  const existing = services.filter(s => s.service_id !== UNKNOWN_SERVICE_ID)
  const topProfitService = existing[0] || null
  const sold = existing.filter(s => s.total_sales > 0)
  const topProfitPerSaleService = [...sold].sort((a, b) =>
    b.avg_profit_per_sale_cents - a.avg_profit_per_sale_cents
  )[0] || null
  const topFrequencyService = [...sold].sort((a, b) =>
    b.total_sales - a.total_sales
  )[0] || null

  const hiddenGems = existing.filter(s => s.category === 'gem')
  const needsReview = existing.filter(s => s.category === 'review')

  return {
    services,
    period_start: startDateStr,
    period_end: endDateStr,
    totals: {
      total_profit_cents: totalProfitCents,
      total_revenue_cents: totalRevenueCents,
      total_sales: totalSales,
      avg_roi_percentage: avgRoiPercentage
    },
    insights: {
      top_profit_service: topProfitService,
      top_profit_per_sale_service: topProfitPerSaleService,
      top_frequency_service: topFrequencyService,
      hidden_gems: hiddenGems,
      needs_review: needsReview
    }
  }
}
