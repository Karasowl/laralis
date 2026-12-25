import { parseLocalDate, toClinicDateISO } from '@/lib/date-utils';
import { collectedRevenueCents, completedBilledRevenueCents } from '@/lib/calc/metrics';
import { countCompletedVisits } from '@/lib/calc/patient-metrics';
import { dayBefore, type Period } from '@/lib/calc/period';
import { buildForecastBase, calculateConfidence, monthlyDeviation, monthlyTrend } from '@/lib/calc/predictions';
import { countFirstHalfByService } from '@/lib/calc/first-half';
import { findDecliningServices } from '@/lib/calc/service-trend';
import { treatmentCostCents } from '@/lib/calc/treatment-cost';

// Lightweight analytics with sendBeacon fallback

export type AnalyticsEventName = 'guard.open' | 'autofix.triggered' | 'unblocked' | 'drawer.open' | 'drawer.apply';

export type AnalyticsPayload = {
  event: AnalyticsEventName;
  actionId?: string;
  clinicId?: string;
  serviceId?: string;
  missing?: string[];
  ts: number;
  href: string;
  sessionId: string;
  // Optional drawer context (kept non-PII):
  minutes?: number;
  costPerMinuteCents?: number;
  variableCostCents?: number;
  marginPct?: number;
  stepCents?: number;
  roundMode?: 'nearest' | 'up' | 'down';
  priceCents?: number;
  roundedCents?: number;
};

function getSessionId(): string {
  try {
    const key = 'laralis-session-id';
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
    sessionStorage.setItem(key, id);
    return id;
  } catch {
    return 'unknown';
  }
}

function getClinicIdFromCookie(): string | undefined {
  try {
    const match = document.cookie.match(/(?:^|; )clinicId=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : undefined;
  } catch {
    return undefined;
  }
}

export function track(base: Partial<AnalyticsPayload> & { event: AnalyticsEventName }): void {
  const payload: AnalyticsPayload = {
    event: base.event,
    actionId: base.actionId,
    clinicId: base.clinicId ?? getClinicIdFromCookie(),
    serviceId: base.serviceId,
    missing: base.missing,
    ts: Date.now(),
    href: typeof location !== 'undefined' ? location.pathname + location.search : '',
    sessionId: getSessionId(),
    minutes: base.minutes,
    costPerMinuteCents: base.costPerMinuteCents,
    variableCostCents: base.variableCostCents,
    marginPct: base.marginPct,
    stepCents: base.stepCents,
    roundMode: base.roundMode,
    priceCents: base.priceCents,
    roundedCents: base.roundedCents,
  };

  try {
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    if (typeof navigator !== 'undefined') {
      const navWithBeacon = navigator as Navigator & {
        sendBeacon?: (url: string | URL, data?: BodyInit | null) => boolean;
      };
      const beacon = typeof navWithBeacon.sendBeacon === 'function'
        ? navWithBeacon.sendBeacon.bind(navWithBeacon)
        : undefined;
      const delivered = beacon ? beacon('/api/analytics', blob) : false;
      if (!delivered) {
        void fetch('/api/analytics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          keepalive: true,
        });
      }
    } else {
      void fetch('/api/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      });
    }

    if (process.env.NEXT_PUBLIC_REQUIREMENTS_DEBUG === '1') {
      // eslint-disable-next-line no-console
      console.debug('[analytics]', payload);
    }
  } catch {
    // ignore network errors – analytics should never block the UI
  }
}

export interface TreatmentData {
  id: string;
  service_id: string;
  patient_id: string;
  treatment_date: string;
  price_cents: number;
  amount_paid_cents?: number;
  is_paid?: boolean;
  is_refunded?: boolean;
  variable_cost_cents: number;
  fixed_per_minute_cents: number;
  minutes: number;
  margin_pct: number;
  status: string;
}

export interface PatientData {
  id: string;
  first_name: string;
  last_name: string;
  created_at: string;
}

export interface RevenuePrediction {
  predictedValue: number;
  trend: 'increasing' | 'decreasing' | 'stable';
  confidence: number;
  confidence_interval: [number, number];
  available: boolean;
  monthsOfData: number;
}

export interface ServicePerformance {
  service_id: string;
  frequency: number;
  roi: number | null;
  average_margin: number;
}

export interface ServiceGrowthOpportunity {
  service_id: string;
  potential_revenue: number;
  frequency: number;
  average_margin: number;
}

export interface DecliningService {
  service_id: string;
  decline_rate: number;
  frequency: number;
}

export interface PatientInsights {
  /** What each patient seen in the period paid on average: times the patients, it is the income. */
  lifetime_value: number;
  retention_rate: number;
  acquisition_rate: number;
}

export interface OperationalMetrics {
  capacity_utilization: number;
  average_minutes_per_day: number;
  available_minutes_per_day: number;
  average_treatment_minutes: number;
}

export interface BusinessInsightOptions {
  workingDaysInPeriod?: number;
  /** Productive time of a working day. Zero while the clinic has not saved its hours. */
  availableMinutesPerDay?: number;
  /** All the treatments of the clinic: a forecast does not depend on the period on screen. */
  history?: TreatmentData[];
  /** Today at the clinic, YYYY-MM-DD. */
  today?: string;
  /** Days of the selected period that already happened. */
  period?: Period;
}

export interface BusinessInsights {
  revenue_predictions: {
    next_month: RevenuePrediction;
    next_quarter: RevenuePrediction;
    year_end: RevenuePrediction;
  };
  service_analysis: {
    most_profitable: ServicePerformance[];
    growth_opportunities: ServiceGrowthOpportunity[];
    declining_services: DecliningService[];
  };
  patient_insights: PatientInsights;
  operational_metrics: OperationalMetrics;
}

function normaliseDate(value: string): Date {
  const parsed = /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value)
    ? parseLocalDate(value.slice(0, 10))
    : new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
}

function clampPercentage(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function emptyPrediction(): RevenuePrediction {
  return {
    predictedValue: 0,
    trend: 'stable',
    confidence: 0,
    confidence_interval: [0, 0],
    available: false,
    monthsOfData: 0,
  };
}

function calculateRevenuePredictions(
  history: TreatmentData[],
  today: string
): BusinessInsights['revenue_predictions'] {
  // What the patients paid, as the income of the panel. The first day of work is the first one even if nobody paid it
  const income = history
    .filter(treatment => treatment.treatment_date && completedBilledRevenueCents(treatment) > 0)
    .map(treatment => ({
      treatment_date: treatment.treatment_date,
      price_cents: collectedRevenueCents(treatment),
    }));
  const { completeMonths, monthsWithIncome, runningMonthRevenue, currentYearRevenue } =
    buildForecastBase(income, today);

  if (monthsWithIncome < 3) {
    const unavailable = { ...emptyPrediction(), monthsOfData: monthsWithIncome };
    return { next_month: unavailable, next_quarter: unavailable, year_end: unavailable };
  }

  const avgRevenue = completeMonths.reduce((sum, row) => sum + row.revenue, 0) / completeMonths.length;
  const trend = monthlyTrend(completeMonths);
  const confidence = calculateConfidence(completeMonths) / 100;
  const deviation = monthlyDeviation(completeMonths);

  /** The money already earned is certain. The rest moves as much as the months did. */
  const forecast = (
    value: number,
    { spread, months, confidenceLoss, alreadyEarned = 0 }: {
      spread: number;
      months: number;
      confidenceLoss: number;
      alreadyEarned?: number;
    }
  ): RevenuePrediction => {
    const predictedValue = Math.round(value);
    const interval = Math.round(Math.max(
      (predictedValue - alreadyEarned) * spread,
      deviation * Math.sqrt(months)
    ));
    return {
      predictedValue,
      trend,
      confidence: clampPercentage(confidence - confidenceLoss),
      confidence_interval: [Math.max(alreadyEarned, predictedValue - interval), predictedValue + interval],
      available: true,
      monthsOfData: monthsWithIncome,
    };
  };

  // What is left of the year at the average pace: part of this month and the ones after it
  const [year, month, day] = today.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  // Today is still to be earned until the first treatment is done
  const workedToday = history.some(row => row.status === 'completed' && row.treatment_date.slice(0, 10) === today);
  const daysLeft = daysInMonth - day + (workedToday ? 0 : 1);
  const monthsLeft = daysLeft / daysInMonth + 12 - month;
  const alreadyEarned = currentYearRevenue + runningMonthRevenue;

  return {
    // Same base for both: a quarter can not be less than one of its months
    next_month: forecast(avgRevenue, { spread: 0.15, months: 1, confidenceLoss: 0 }),
    next_quarter: forecast(avgRevenue * 3, { spread: 0.2, months: 3, confidenceLoss: 0.05 }),
    year_end: forecast(alreadyEarned + avgRevenue * monthsLeft, {
      spread: 0.2,
      months: monthsLeft,
      confidenceLoss: 0.1,
      alreadyEarned,
    }),
  };
}

/** Four in one half and none in the other is what a normal month of a small clinic looks like. */
const MIN_DONE_BEFORE_FALLING = 10;

function calculateServiceInsights(
  treatments: TreatmentData[],
  today: string,
  period?: Period
): BusinessInsights['service_analysis'] {
  const byService = new Map<string, {
    revenue: number;
    cost: number;
    profit: number;
    frequency: number;
    sales: number;
  }>();

  for (const treatment of treatments) {
    // Without a service there is no name to show in these lists
    if (!treatment.service_id) continue;
    const entry = byService.get(treatment.service_id) ?? {
      revenue: 0,
      cost: 0,
      profit: 0,
      frequency: 0,
      sales: 0,
    };
    const price = completedBilledRevenueCents(treatment);
    const cost = treatmentCostCents(treatment);
    const profit = price - cost;
    entry.revenue += price;
    entry.cost += cost;
    entry.profit += profit;
    entry.frequency += 1;
    // A refunded treatment is not a sale: its cost is paid by the other ones
    if (treatment.is_refunded !== true) entry.sales += 1;
    byService.set(treatment.service_id, entry);
  }

  const mostProfitable: ServicePerformance[] = Array.from(byService.entries())
    .filter(([, stats]) => stats.profit > 0)
    .map(([service_id, stats]) => {
      const roi = stats.cost > 0 ? Math.round((stats.profit / stats.cost) * 1000) / 10 : null;
      const averageMargin = Math.round(stats.profit / Math.max(1, stats.sales));
      return { service_id, frequency: stats.frequency, roi, average_margin: averageMargin };
    })
    .sort((a, b) => (b.roi ?? Number.NEGATIVE_INFINITY) - (a.roi ?? Number.NEGATIVE_INFINITY))
    .slice(0, 10);

  const growthOpportunities: ServiceGrowthOpportunity[] = Array.from(byService.entries())
    .filter(([, stats]) => stats.profit > 0)
    .map(([service_id, stats]) => ({
      service_id,
      potential_revenue: Math.max(0, Math.round(stats.profit / Math.max(1, stats.sales))),
      frequency: stats.frequency,
      average_margin: Math.round(stats.profit / Math.max(1, stats.sales)),
    }))
    .sort((a, b) => b.average_margin - a.average_margin)
    .slice(0, 10);

  const dates = treatments.map(treatment => treatment.treatment_date.slice(0, 10)).sort();
  const { from, to } = period ?? { from: dates[0], to: dates[dates.length - 1] };
  // Today is not over. Next to whole days it always looks like a fall
  const lastWholeDay = to === today && from < today ? dayBefore(today) : to;
  const firstHalf = countFirstHalfByService(treatments, { from, to: lastWholeDay });
  const decliningServices: DecliningService[] = treatments.length === 0
    ? []
    : findDecliningServices(treatments, { from, to: lastWholeDay })
      .filter(service => (firstHalf.get(service.service_id) ?? 0) >= MIN_DONE_BEFORE_FALLING)
      .slice(0, 10);

  return {
    most_profitable: mostProfitable,
    growth_opportunities: growthOpportunities,
    declining_services: decliningServices,
  };
}

function calculatePatientInsights(treatments: TreatmentData[], patients: PatientData[]): PatientInsights {
  const byPatient = new Map<string, { revenue: number; treatments: number; firstDate: Date }>();
  for (const treatment of treatments) {
    const entry = byPatient.get(treatment.patient_id) ?? { revenue: 0, treatments: 0, firstDate: normaliseDate(treatment.treatment_date) };
    entry.revenue += collectedRevenueCents(treatment);
    entry.treatments += 1;
    const treatmentDate = normaliseDate(treatment.treatment_date);
    if (treatmentDate < entry.firstDate) entry.firstDate = treatmentDate;
    byPatient.set(treatment.patient_id, entry);
  }

  const totalRevenue = Array.from(byPatient.values()).reduce((sum, patient) => sum + patient.revenue, 0);
  const lifetimeValue = Math.round(totalRevenue / Math.max(1, byPatient.size));

  const repeatPatients = Array.from(byPatient.values()).filter(patient => patient.treatments > 1).length;
  const retentionRate = clampPercentage(repeatPatients / Math.max(1, byPatient.size));

  const acquisitionRate = patients.length;

  return {
    lifetime_value: lifetimeValue,
    retention_rate: retentionRate,
    acquisition_rate: acquisitionRate,
  };
}

function calculateOperationalMetrics(
  treatments: TreatmentData[],
  options: BusinessInsightOptions = {}
): OperationalMetrics {
  const availableMinutesPerDay = Math.max(0, options.availableMinutesPerDay || 0);
  if (!treatments.length) {
    return {
      capacity_utilization: 0,
      average_minutes_per_day: 0,
      available_minutes_per_day: availableMinutesPerDay,
      average_treatment_minutes: 0,
    };
  }
  const minutesByDay = new Map<string, number>();
  for (const treatment of treatments) {
    const date = normaliseDate(treatment.treatment_date);
    const key = date.toISOString().slice(0, 10);
    const current = minutesByDay.get(key) ?? 0;
    minutesByDay.set(key, current + (treatment.minutes || 0));
  }
  const totalMinutes = Array.from(minutesByDay.values()).reduce((sum, minutes) => sum + minutes, 0);
  const workingDays = Math.max(1, Number(options.workingDaysInPeriod || minutesByDay.size));
  const averageMinutesPerDay = totalMinutes / workingDays;
  const utilization = availableMinutesPerDay > 0
    ? clampPercentage(totalMinutes / (workingDays * availableMinutesPerDay))
    : 0;
  return {
    capacity_utilization: utilization,
    average_minutes_per_day: Math.round(averageMinutesPerDay),
    available_minutes_per_day: availableMinutesPerDay,
    average_treatment_minutes: Math.round(totalMinutes / treatments.length),
  };
}

export function calculateKPIs(
  treatments: TreatmentData[],
  patients: PatientData[],
  options?: {
    daysInPeriod?: number;
    workingDaysInPeriod?: number;
    totalPatients?: number;
  }
): {
  avgTreatmentValue: number;
  avgMargin: number;
  avgPatientsPerDay: number;
  avgNewPatientsPerDay: number;
  treatmentCount: number;
  totalTreatments: number;
} {
  const completed = treatments.filter(treatment => treatment.status === 'completed');
  const totalRevenue = completed.reduce((sum, treatment) => sum + completedBilledRevenueCents(treatment), 0);
  const totalCost = completed.reduce((sum, treatment) => sum + treatmentCostCents(treatment), 0);
  const treatmentCount = completed.length;
  // A refunded treatment is not a sale, but its materials and time were spent.
  const salesCount = completed.filter(treatment => treatment.is_refunded !== true).length;
  const avgTreatmentValue = Math.round(totalRevenue / Math.max(1, salesCount));
  const avgMargin = totalRevenue > 0 ? ((totalRevenue - totalCost) / totalRevenue) * 100 : 0;

  // avgPatientsPerDay = visits (a patient on a day) of the period / days. Who comes back takes up a place
  // again, which is what the patients needed to break even count.
  // avgNewPatientsPerDay = patients whose first completed treatment is in the period / days. Used as an acquisition rate KPI.
  const visits = countCompletedVisits(completed);

  let avgPatientsPerDay = 0;
  let avgNewPatientsPerDay = 0;

  const divisorDays = options?.workingDaysInPeriod || options?.daysInPeriod;
  if (divisorDays && divisorDays > 0) {
    avgPatientsPerDay = visits / divisorDays;
    const newPatientsInPeriod = options.totalPatients ?? patients.length;
    avgNewPatientsPerDay = newPatientsInPeriod / divisorDays;
  } else {
    const activeDays = new Set<string>();
    for (const treatment of completed) {
      const date = normaliseDate(treatment.treatment_date);
      activeDays.add(date.toISOString().slice(0, 10));
    }
    avgPatientsPerDay = activeDays.size ? visits / activeDays.size : visits;
    avgNewPatientsPerDay = activeDays.size ? patients.length / activeDays.size : patients.length;
  }

  return {
    avgTreatmentValue,
    avgMargin,
    avgPatientsPerDay,
    avgNewPatientsPerDay,
    treatmentCount,
    totalTreatments: treatments.length,
  };
}

export function generateBusinessInsights(
  treatments: TreatmentData[],
  patients: PatientData[],
  options: BusinessInsightOptions = {}
): BusinessInsights {
  const today = options.today ?? toClinicDateISO();
  const revenuePredictions = calculateRevenuePredictions(options.history ?? treatments, today);

  if (!treatments.length) {
    return {
      revenue_predictions: revenuePredictions,
      service_analysis: {
        most_profitable: [],
        growth_opportunities: [],
        declining_services: [],
      },
      patient_insights: calculatePatientInsights([], patients),
      operational_metrics: calculateOperationalMetrics([], options),
    };
  }

  const completedTreatments = treatments.filter(treatment => treatment.status === 'completed');

  return {
    revenue_predictions: revenuePredictions,
    service_analysis: calculateServiceInsights(completedTreatments, today, options.period),
    patient_insights: calculatePatientInsights(completedTreatments, patients),
    operational_metrics: calculateOperationalMetrics(completedTreatments, options),
  };
}
