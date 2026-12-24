import { chooseGranularity, type Granularity } from '@/lib/calc/buckets'
import { calculateCAC } from '@/lib/calc/marketing'
import { calculatePercentageChange } from '@/lib/calc/metrics'
import { formatDateToISO, parseLocalDate } from '@/lib/date-utils'
import { labelPoints, pointDays, skipEmptyStart } from '../panel/chart-points'
import type { PeriodRange } from '../panel/panel-period'

interface ViewOptions {
  locale: string
  now?: Date
  /** The range starts long before the clinic did. */
  allTime?: boolean
}

/** Size of each point. The routes pick it with this same function. */
function pointUnit(range: PeriodRange): Granularity {
  return chooseGranularity(parseLocalDate(range.from), parseLocalDate(range.to))
}

export interface AcquisitionPoint {
  month: string
  patients: number
  projection?: number
}

export interface AcquisitionView {
  unit: Granularity
  points: { label: string; patients?: number; projection?: number }[]
  hasProjection: boolean
  average: number
  last: number
  /** Second half of the elapsed time against the first one, in percent. */
  change: number | null
}

const MIN_POINTS_FOR_CHANGE = 4

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

export function buildAcquisitionView(
  data: AcquisitionPoint[],
  range: PeriodRange,
  { locale, now = new Date(), allTime = false }: ViewOptions
): AcquisitionView {
  const unit = pointUnit(range)
  const days = pointDays(range, unit)

  const labelled = labelPoints(data.filter((point) => point.projection === undefined), range, unit, locale)
    .map((point, index) => ({
      label: point.month,
      patients: point.patients,
      // A later day that already has patients is real, an empty one is just not here yet
      elapsed: point.patients > 0 || !days[index] || days[index][0] <= now,
    }))
  const real = allTime ? skipEmptyStart(labelled, (point) => point.patients > 0) : labelled

  const counts = real.filter((point) => point.elapsed).map((point) => point.patients)
  const half = Math.floor(counts.length / 2)
  const projected = data.filter((point) => point.projection !== undefined)

  const points: AcquisitionView['points'] = real.map((point) =>
    point.elapsed ? { label: point.label, patients: point.patients } : { label: point.label }
  )
  if (projected.length > 0 && points.length > 0) {
    // The dashed line starts where the real one ends
    points[points.length - 1].projection = points[points.length - 1].patients
  }
  // The route projects the months that follow the current one
  const month = new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric' })
  points.push(...projected.map((point, index) => ({
    label: month.format(new Date(now.getFullYear(), now.getMonth() + 1 + index, 1)),
    projection: point.projection,
  })))

  return {
    unit,
    points,
    hasProjection: projected.length > 0,
    average: counts.length > 0 ? sum(counts) / counts.length : 0,
    last: counts[counts.length - 1] ?? 0,
    change: counts.length < MIN_POINTS_FOR_CHANGE
      ? null
      : calculatePercentageChange(sum(counts.slice(-half)), sum(counts.slice(0, half))),
  }
}

export interface CacTrendPoint {
  month: string
  period: string
  expensesCents: number
  newPatients: number
}

export interface CacView {
  /** Each point adds up the period so far, not only its own day or week. */
  accumulated: boolean
  points: { label: string; cacCents: number | null }[]
  spendCents: number
  newPatients: number
  cacCents: number | null
}

/** Money spent with nobody new has no cost per patient, and that is not a cost of zero. */
export function costPerNewPatient(spendCents: number, newPatients: number): number | null {
  return newPatients > 0 ? calculateCAC(spendCents, newPatients) : null
}

/**
 * The spending of a month is registered on one or two days, so the cost of a
 * single day or week says nothing. Those points add up the period so far and end
 * on the same number as the summary card. Whole months stand on their own.
 */
export function buildCacView(
  trend: CacTrendPoint[],
  range: PeriodRange,
  { locale, now = new Date(), allTime = false }: ViewOptions
): CacView {
  const unit = pointUnit(range)
  const accumulated = unit !== 'month'
  const today = formatDateToISO(now)
  const labelled = labelPoints(trend, range, unit, locale)
  const shown = allTime
    ? skipEmptyStart(labelled, (point) => point.expensesCents > 0 || point.newPatients > 0)
    : labelled
  const lastShown = shown.reduce(
    (last, point, index) =>
      point.period <= today || point.expensesCents > 0 || point.newPatients > 0 ? index : last,
    -1
  )

  let spendCents = 0
  let newPatients = 0
  const points = shown.map((point, index) => {
    spendCents += point.expensesCents
    newPatients += point.newPatients
    if (index > lastShown) return { label: point.month, cacCents: null }
    return {
      label: point.month,
      cacCents: accumulated
        ? costPerNewPatient(spendCents, newPatients)
        : costPerNewPatient(point.expensesCents, point.newPatients),
    }
  })

  return { accumulated, points, spendCents, newPatients, cacCents: costPerNewPatient(spendCents, newPatients) }
}

export interface CampaignResult {
  id: string
  name: string
  investmentCents: number
  revenueCents: number
  patientsCount: number
  /** Percentage, null without investment. */
  roi: number | null
}

export function totalCampaigns(campaigns: CampaignResult[]) {
  const investmentCents = sum(campaigns.map((campaign) => campaign.investmentCents))
  const revenueCents = sum(campaigns.map((campaign) => campaign.revenueCents))

  return {
    investmentCents,
    revenueCents,
    roi: investmentCents > 0 ? ((revenueCents - investmentCents) / investmentCents) * 100 : null,
    /** Pesos that came back for each peso spent. */
    roas: investmentCents > 0 ? revenueCents / investmentCents : null,
  }
}

type ComparableCampaign<T> = T & { roi: number }

export function compareCampaigns<T extends CampaignResult>(
  campaigns: T[]
): { best: ComparableCampaign<T>; worst: ComparableCampaign<T> } | null {
  const comparable = campaigns
    .filter((campaign): campaign is ComparableCampaign<T> => campaign.roi !== null)
    .sort((a, b) => b.roi - a.roi)
  const best = comparable[0]
  const worst = comparable[comparable.length - 1]

  return best && worst && best.roi !== worst.roi ? { best, worst } : null
}
