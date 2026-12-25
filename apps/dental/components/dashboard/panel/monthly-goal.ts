/** empty: the month begins and nothing was collected yet, which is neither good nor bad news. */
export type GoalStatus = 'success' | 'ontrack' | 'warning' | 'danger' | 'empty'

export interface MonthlyGoalInput {
  /** Income that covers every cost of the month, without any extra. */
  breakEvenCents: number
  /** What the month is measured against when the clinic has not set its own goal. */
  suggestedTargetCents: number
  /** Goal typed by the clinic. Empty or zero means it has none. */
  manualGoalCents?: number | null
  currentRevenueCents: number
  workedDays: number
  totalWorkDays: number
  remainingWorkDays: number
}

export interface MonthlyGoalSummary {
  targetCents: number
  isManual: boolean
  /** Exact progress. It goes over 100 when the month collected more than the goal. */
  percent: number
  /** Position of the break-even mark, or null when it does not apply. */
  breakEvenMarkPercent: number | null
  breakEvenGapCents: number
  goalGapCents: number
  /** Working days left at the real pace, or null while there is no income. */
  daysAtCurrentPace: number | null
  dailyNeededCents: number
  status: GoalStatus
}

/** A manual goal counts as long as it covers the break-even point. */
export function resolveMonthlyTarget(
  breakEvenCents: number,
  suggestedTargetCents: number,
  manualGoalCents?: number | null
): { targetCents: number; isManual: boolean } {
  if (manualGoalCents && manualGoalCents > 0) {
    return {
      targetCents: Math.max(breakEvenCents, manualGoalCents),
      isManual: manualGoalCents >= breakEvenCents,
    }
  }
  return { targetCents: Math.max(breakEvenCents, suggestedTargetCents), isManual: false }
}

/** A day with income or patients was worked, even when the calendar of the clinic does not count it. */
const countWorked = (workedDays: number, done: number) => (done > 0 ? Math.max(1, workedDays) : workedDays)

/** Working days that a gap takes at the real pace, or null while there is no income to measure it. */
export function daysAtPace(gapCents: number, collectedCents: number, workedDays: number): number | null {
  // Multiplied first: divided in two steps, 27 days can turn into 28
  return collectedCents > 0
    ? Math.ceil((gapCents * countWorked(workedDays, collectedCents)) / collectedCents)
    : null
}

/** Points of the goal behind the calendar that turn a warning into an alarm. */
const FAR_BEHIND_PERCENT = 15

function resolveStatus(
  percent: number,
  { breakEvenCents, currentRevenueCents, totalWorkDays, ...input }: MonthlyGoalInput,
  targetCents: number
): GoalStatus {
  if (percent >= 100) return 'success'

  const workedDays = countWorked(input.workedDays, currentRevenueCents)
  const elapsedPercent = totalWorkDays > 0 ? (workedDays / totalWorkDays) * 100 : 0
  // A month that already paid its costs loses nothing: missing the goal is not an alarm
  const isCovered = breakEvenCents > 0 && currentRevenueCents >= breakEvenCents
  if (!isCovered && elapsedPercent - percent > FAR_BEHIND_PERCENT) return 'danger'
  if (currentRevenueCents <= 0) return 'empty'
  // In whole cents, so it always agrees with the days that the projection needs
  return currentRevenueCents * totalWorkDays >= targetCents * workedDays ? 'ontrack' : 'warning'
}

/** Text of the progress. It never says 100 before the goal is met. */
export function goalPercentText(percent: number, decimals = 0): string {
  if (percent >= 100) return percent.toFixed(decimals)
  return Math.min(100 - 10 ** -decimals, percent).toFixed(decimals)
}

export function summarizeMonthlyGoal(input: MonthlyGoalInput): MonthlyGoalSummary {
  const { breakEvenCents, currentRevenueCents, workedDays, remainingWorkDays } = input
  const { targetCents, isManual } = resolveMonthlyTarget(
    breakEvenCents,
    input.suggestedTargetCents,
    input.manualGoalCents
  )

  const percent = targetCents > 0 ? Math.max(0, (currentRevenueCents / targetCents) * 100) : 0
  const goalGapCents = Math.max(0, targetCents - currentRevenueCents)
  const breakEvenGapCents = Math.max(0, breakEvenCents - currentRevenueCents)

  return {
    targetCents,
    isManual,
    percent,
    breakEvenMarkPercent: breakEvenCents > 0 && breakEvenCents < targetCents
      ? (breakEvenCents / targetCents) * 100
      : null,
    breakEvenGapCents,
    goalGapCents,
    daysAtCurrentPace: daysAtPace(goalGapCents, currentRevenueCents, workedDays),
    dailyNeededCents: remainingWorkDays > 0 ? Math.ceil(goalGapCents / remainingWorkDays) : 0,
    status: resolveStatus(percent, input, targetCents),
  }
}

export interface PatientsNeededInput {
  breakEvenCents: number
  currentRevenueCents: number
  /** Zero while the period has no completed treatment. */
  averageTicketCents: number
  completedTreatments: number
  /** Only needed with few treatments. */
  servicePricesCents: number[]
  workDays: number
  remainingWorkDays: number
  /** A finished period shows what each of its days needed, not a catch-up plan. */
  finished: boolean
}

export interface PatientsPlan {
  /** Patients per working day, without rounding: 1.1 is not 2. */
  perDay: number
  pendingCents: number
  /** The income of the period already pays its costs. */
  isCovered: boolean
  days: number
  ticketCents: number
  ticketSource: TicketSource
}

/** Where the price of a treatment comes from. The assumed one is only a reference. */
export type TicketSource = 'treatments' | 'services' | 'assumed'

const ASSUMED_TICKET_CENTS = 50000
/** Fewer say little about the usual price. The assistant uses the same limit. */
export const MIN_TREATMENTS_FOR_TICKET = 10

function resolveTicket(
  { averageTicketCents, completedTreatments, servicePricesCents }: PatientsNeededInput
): { ticketCents: number; ticketSource: TicketSource } {
  const prices = servicePricesCents.filter((price) => price > 0)
  if (completedTreatments < MIN_TREATMENTS_FOR_TICKET && prices.length > 0) {
    const total = prices.reduce((sum, price) => sum + price, 0)
    return { ticketCents: Math.round(total / prices.length), ticketSource: 'services' }
  }
  return averageTicketCents > 0
    ? { ticketCents: averageTicketCents, ticketSource: 'treatments' }
    : { ticketCents: ASSUMED_TICKET_CENTS, ticketSource: 'assumed' }
}

/** Patients that cover the break-even point. */
export function planPatients(input: PatientsNeededInput): PatientsPlan {
  const { ticketCents, ticketSource } = resolveTicket(input)
  const pendingCents = input.finished
    ? input.breakEvenCents
    : Math.max(0, input.breakEvenCents - input.currentRevenueCents)
  const days = Math.max(1, input.finished ? input.workDays : input.remainingWorkDays)

  return {
    perDay: pendingCents / days / ticketCents,
    pendingCents,
    isCovered: input.currentRevenueCents >= input.breakEvenCents,
    days,
    ticketCents,
    ticketSource,
  }
}

/** One decimal, or two under a tenth, where one says little or that there was nobody. */
export function perDayText(patients: number): string {
  return patients > 0 && patients < 0.1 ? Math.max(0.01, patients).toFixed(2) : patients.toFixed(1)
}

/** With the same number on both cards, a smaller difference says nothing. */
const SAME_NUMBER_PERCENT = 10

export interface PatientPace {
  /** Null when the person may not see the patients. */
  perWorkedDay: number | null
  /** Days that the pace is divided by. */
  workedDays: number
  /** Between the two numbers on screen, so it adds up with them. */
  difference: number
  /** Whole number, as the badge shows it. */
  differencePercent: number
  status: 'ontrack' | 'behind' | 'unknown'
}

/** Both sides are per working day, otherwise a good pace looks like a bad one. */
export function comparePatientPace({ visits, neededPerDay, isCovered = false, ...input }: {
  /** Each day that each patient came: who comes back takes up a place again. */
  visits?: number
  workedDays: number
  neededPerDay?: number
  /** The income already pays the costs, so nobody else was needed. */
  isCovered?: boolean
}): PatientPace {
  const workedDays = countWorked(input.workedDays, visits ?? 0)
  const perWorkedDay = visits === undefined ? null : workedDays > 0 ? visits / workedDays : 0
  if (perWorkedDay === null || neededPerDay === undefined) {
    return { perWorkedDay, workedDays, difference: 0, differencePercent: 0, status: 'unknown' }
  }

  const exact = perWorkedDay - neededPerDay
  const shown = Math.round((Number(perDayText(perWorkedDay)) - Number(perDayText(neededPerDay))) * 100) / 100
  // A rounded zero would show up as "+0%" next to an equal pace
  const percent = neededPerDay > 0 ? Math.round((exact / neededPerDay) * 100) || 0 : 0
  const isBehind = !isCovered && (shown < 0 || percent <= -SAME_NUMBER_PERCENT)
  return {
    perWorkedDay,
    workedDays,
    difference: shown || exact,
    differencePercent: isBehind ? percent : Math.max(0, percent),
    status: isBehind ? 'behind' : 'ontrack',
  }
}
