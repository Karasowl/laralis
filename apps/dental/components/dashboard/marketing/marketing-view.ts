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
  /** Size of each point, as the route says it. Without it, the one it picks for that range. */
  unit?: Granularity
}

function pointUnit(range: PeriodRange): Granularity {
  return chooseGranularity(parseLocalDate(range.from), parseLocalDate(range.to))
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Part of a whole day, week or month that a point covers. The period may cut the first and the last one. */
function coveredPart([first, last]: [Date, Date], unit: Granularity): number {
  if (unit === 'day') return 1
  const days = Math.round((last.getTime() - first.getTime()) / DAY_MS) + 1
  return days / (unit === 'week' ? 7 : new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate())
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
  /** The last point is the day, week or month of today, which is not over. */
  lastInProgress: boolean
  /** Second half of the whole points against the first half, in percent. */
  change: number | null
}

const MIN_POINTS_FOR_CHANGE = 4
/** With fewer, one person more or less turns the growth around. */
const MIN_PATIENTS_FOR_CHANGE = 5

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

/** The range has to end today at the latest, as it was asked to the route. */
export function buildAcquisitionView(
  data: AcquisitionPoint[],
  range: PeriodRange,
  { locale, now = new Date(), allTime = false, unit = pointUnit(range) }: ViewOptions
): AcquisitionView {
  const labelled = labelPoints(data.filter((point) => point.projection === undefined), range, unit, locale)
  const real = allTime ? skipEmptyStart(labelled, (point) => point.patients > 0) : labelled
  const projected = data.filter((point) => point.projection !== undefined)

  const counts = real.map((point) => point.patients)
  const parts = pointDays(range, unit, counts.length).map((days) => coveredPart(days, unit))
  const lastInProgress = range.to === formatDateToISO(now)
  // A month that has just begun is not a month with few patients
  const whole = counts.filter((_, index) => (
    (parts[index] ?? 1) === 1 && !(lastInProgress && index === counts.length - 1)
  ))
  const half = Math.floor(whole.length / 2)

  const points: AcquisitionView['points'] = real.map(({ month, patients }) => ({ label: month, patients }))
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
    average: counts.length > 0 ? sum(counts) / sum(parts) : 0,
    last: counts[counts.length - 1] ?? 0,
    lastInProgress,
    change: whole.length < MIN_POINTS_FOR_CHANGE || sum(whole) < MIN_PATIENTS_FOR_CHANGE
      ? null
      : calculatePercentageChange(sum(whole.slice(-half)), sum(whole.slice(0, half))),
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

interface CacOptions extends ViewOptions {
  /** Everything spent in the period, the same number as in the summary card. */
  spentCents?: number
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
  { locale, allTime = false, unit = pointUnit(range), spentCents }: CacOptions
): CacView {
  const accumulated = unit !== 'month'
  const labelled = labelPoints(trend, range, unit, locale)
  const shown = allTime
    ? skipEmptyStart(labelled, (point) => point.expensesCents > 0 || point.newPatients > 0)
    : labelled

  // The route may start at the first patient and leave out what was spent before
  const listedCents = sum(trend.map((point) => point.expensesCents))
  let spendCents = Math.max(listedCents, spentCents ?? 0) - listedCents
  let newPatients = 0
  const points = shown.map((point) => {
    spendCents += point.expensesCents
    newPatients += point.newPatients
    return {
      label: point.month,
      cacCents: accumulated
        ? costPerNewPatient(spendCents, newPatients)
        : costPerNewPatient(point.expensesCents, point.newPatients),
    }
  })

  return { accumulated, points, spendCents, newPatients, cacCents: costPerNewPatient(spendCents, newPatients) }
}

/** The line joins points in a row. One without neighbours needs its own dot to be seen. */
export function isLonePoint(points: CacView['points'], index: number): boolean {
  const hasCost = (at: number) => (points[at]?.cacCents ?? null) !== null
  return hasCost(index) && !hasCost(index - 1) && !hasCost(index + 1)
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

/** A finished campaign keeps its results in the periods where it had any. */
export function campaignsOfPeriod<T extends CampaignResult & { status: string }>(campaigns: T[]): T[] {
  return campaigns.filter((campaign) => (
    campaign.status !== 'archived' ||
    campaign.investmentCents > 0 ||
    campaign.revenueCents > 0 ||
    campaign.patientsCount > 0
  ))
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
