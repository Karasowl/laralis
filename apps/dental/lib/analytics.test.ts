import { describe, expect, it } from 'vitest'
import { calculateKPIs, generateBusinessInsights, type PatientData, type TreatmentData } from './analytics'

const treatment = (overrides: Partial<TreatmentData> = {}): TreatmentData => ({
  id: 't-1',
  patient_id: 'p-1',
  service_id: 's-1',
  treatment_date: '2026-07-01',
  price_cents: 10000,
  variable_cost_cents: 2000,
  fixed_per_minute_cents: 100,
  minutes: 30,
  margin_pct: 999,
  is_paid: true,
  status: 'completed',
  ...overrides,
})

const patient = (id: string): PatientData => ({ id, first_name: '', last_name: '', created_at: '2026-07-01' })

describe('business analytics contracts', () => {
  it('uses actual cost margin and working days for KPIs', () => {
    const result = calculateKPIs([treatment()], [patient('p-1')], {
      workingDaysInPeriod: 20,
      totalPatients: 1,
    })

    expect(result.avgMargin).toBe(50)
    expect(result.avgPatientsPerDay).toBe(0.05)
    expect(result.avgNewPatientsPerDay).toBe(0.05)
  })

  it('counts every visit in the patients per day, which is what the needed ones are', () => {
    // Ana came five times and Beto once, with two treatments that day
    const visits = [1, 3, 10, 20, 24].map(day => treatment({
      id: `ana-${day}`, patient_id: 'ana', treatment_date: `2026-07-${String(day).padStart(2, '0')}`,
    }))
    const beto = ['b-1', 'b-2'].map(id => treatment({ id, patient_id: 'beto', treatment_date: '2026-07-03' }))
    const booked = treatment({ id: 'c-1', patient_id: 'carla', status: 'scheduled' })

    expect(calculateKPIs([...visits, ...beto, booked], [], { workingDaysInPeriod: 20 }).avgPatientsPerDay).toBe(0.3)
    // Without the days of the period, the ones with patients: 1, 3, 10, 20 and 24
    expect(calculateKPIs([...visits, ...beto, booked], []).avgPatientsPerDay).toBe(1.2)
  })

  it('keeps new-patient metrics even when there are no treatments', () => {
    const result = calculateKPIs([], [patient('p-1'), patient('p-2')], {
      workingDaysInPeriod: 20,
      totalPatients: 2,
    })
    expect(result.treatmentCount).toBe(0)
    expect(result.avgNewPatientsPerDay).toBe(0.1)
  })

  it('does not publish forecasts with fewer than three months', () => {
    const insights = generateBusinessInsights([treatment()], [patient('p-1')], {
      workingDaysInPeriod: 20,
      availableMinutesPerDay: 360,
    })
    expect(insights.revenue_predictions.next_month.available).toBe(false)
    expect(insights.revenue_predictions.next_month.confidence).toBe(0)
  })

  it('forecasts from complete months, not from the month in progress', () => {
    const history = [
      treatment({ id: 's', treatment_date: '2026-09-10', price_cents: 100000 }),
      treatment({ id: 'o', treatment_date: '2026-10-10', price_cents: 120000 }),
      treatment({ id: 'n', treatment_date: '2026-11-10', price_cents: 110000 }),
      treatment({ id: 'd', treatment_date: '2026-12-02', price_cents: 5000 }),
    ]
    const { revenue_predictions: forecast } = generateBusinessInsights([history[3]], [], { history, today: '2026-12-03' })

    expect(forecast.next_month).toMatchObject({ available: true, monthsOfData: 3, predictedValue: 110000, trend: 'stable' })
    expect(forecast.next_quarter.predictedValue).toBe(330000)
    // 335,000 already earned plus 29 of the 31 days of an average December. Nobody has come today
    expect(forecast.year_end.predictedValue).toBe(335000 + Math.round(110000 * 29 / 31))
  })

  it('forecasts with what was paid, not with the price of what was done', () => {
    const history = [
      treatment({ id: 's', treatment_date: '2026-09-10', price_cents: 100000, amount_paid_cents: 40000 }),
      treatment({ id: 'o', treatment_date: '2026-10-10', price_cents: 60000 }),
      treatment({ id: 'n', treatment_date: '2026-11-10', price_cents: 80000 }),
      treatment({ id: 'unpaid', treatment_date: '2026-11-12', price_cents: 500000, is_paid: false }),
      treatment({ id: 'd', treatment_date: '2026-12-31', price_cents: 90000, amount_paid_cents: 10000 }),
    ]
    const { revenue_predictions: forecast } = generateBusinessInsights([], [], { history, today: '2026-12-31' })

    // 400, 600 and 800 pesos: what is still owed is not in the average
    expect(forecast.next_month.predictedValue).toBe(60000)
    // The year ends today with the 1,800 of before and the 100 of December
    expect(forecast.year_end.predictedValue).toBe(190000)
  })

  it('does not count a month in which nobody paid', () => {
    const history = ['2026-09-10', '2026-10-10', '2026-11-10'].map((treatment_date, index) =>
      treatment({ id: treatment_date, treatment_date, is_paid: index > 0 }))
    const { next_month: forecast } = generateBusinessInsights([], [], { history, today: '2026-12-03' }).revenue_predictions

    expect(forecast).toMatchObject({ available: false, monthsOfData: 2 })
  })

  it('widens the range and lowers the confidence when the months are very different', () => {
    const monthly = (prices: number[]) => prices.map((price_cents, index) =>
      treatment({ id: `${index}`, treatment_date: `2026-${String(index + 1).padStart(2, '0')}-10`, price_cents }))
    const steady = generateBusinessInsights([], [], { history: monthly([100000, 102000, 98000, 101000, 99000, 100000]), today: '2026-07-15' })
    const uneven = generateBusinessInsights([], [], { history: monthly([10000, 250000, 20000, 240000, 30000, 50000]), today: '2026-07-15' })

    expect(steady.revenue_predictions.next_month).toMatchObject({ predictedValue: 100000, confidence: 0.9, confidence_interval: [85000, 115000] })
    expect(uneven.revenue_predictions.next_month).toMatchObject({ predictedValue: 100000, confidence: 0.4 })
    const [low, high] = uneven.revenue_predictions.next_month.confidence_interval
    expect(low).toBe(0)
    expect(high).toBeGreaterThan(200000)
  })

  it('does not forecast a year below what it already earned', () => {
    const history = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'].map(month =>
      treatment({ id: month, treatment_date: `2026-${month}-10`, price_cents: 400000 }))
    history.push(treatment({ id: 'd', treatment_date: '2026-12-02', price_cents: 280000 }))
    const { year_end: forecast } = generateBusinessInsights([], [], { history, today: '2026-12-23' }).revenue_predictions

    // 46,800 are already in the till, and 9 days of an average December are left, today included
    expect(forecast.predictedValue).toBe(4680000 + Math.round(400000 * 9 / 31))
    expect(forecast.confidence_interval).toEqual([4772903, 4819355])
  })

  it('closes the year with what was earned when no days are left', () => {
    const history = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'].map(month =>
      treatment({ id: month, treatment_date: `2026-${month}-10`, price_cents: 400000 }))
    history.push(treatment({ id: 'last', treatment_date: '2026-12-31', price_cents: 50000 }))
    const { year_end: forecast } = generateBusinessInsights([], [], { history, today: '2026-12-31' }).revenue_predictions

    // A quiet December: the last night of the year does not bring another average month
    expect(forecast).toMatchObject({ predictedValue: 4450000, confidence_interval: [4450000, 4450000] })
  })

  it('does not see a trend in a month with fewer working days', () => {
    // 2,000 every day from Monday to Saturday: 27 days in October and 25 in November
    const months = [['2026-08', 5200000], ['2026-09', 5200000], ['2026-10', 5400000], ['2026-11', 5000000]] as const
    const history = months.map(([month, price_cents]) => treatment({ id: month, treatment_date: `${month}-10`, price_cents }))
    const trendOf = (last: number) => generateBusinessInsights([], [], {
      history: [...history.slice(0, 3), { ...history[3], price_cents: last }],
      today: '2026-12-10',
    }).revenue_predictions.next_month.trend

    expect(trendOf(5000000)).toBe('stable')
    // 12% less for each working day is a fall
    expect(trendOf(4400000)).toBe('decreasing')
    expect(trendOf(6000000)).toBe('increasing')
  })

  it('never forecasts a quarter below one of its months', () => {
    const history = [
      treatment({ id: 'a', treatment_date: '2026-09-10', price_cents: 20000 }),
      treatment({ id: 'b', treatment_date: '2026-10-10', price_cents: 10000 }),
      treatment({ id: 'c', treatment_date: '2026-11-10', price_cents: 1230000 }),
    ]
    const { revenue_predictions: forecast } = generateBusinessInsights([], [], { history, today: '2026-12-03' })

    expect(forecast.next_month.predictedValue).toBe(420000)
    expect(forecast.next_quarter.predictedValue).toBe(1260000)
  })

  it('does not add the income of last year to the end of this one', () => {
    const history = [
      treatment({ id: '1', treatment_date: '2025-11-10', price_cents: 500000 }),
      treatment({ id: '2', treatment_date: '2025-12-10', price_cents: 500000 }),
      treatment({ id: '3', treatment_date: '2026-01-10', price_cents: 100000 }),
      treatment({ id: '4', treatment_date: '2026-02-10', price_cents: 100000 }),
      treatment({ id: '5', treatment_date: '2026-03-10', price_cents: 100000 }),
    ]
    const { year_end: yearEnd } = generateBusinessInsights(history, [], { history, today: '2026-04-10' }).revenue_predictions

    // January to March (300,000), 21 days of April and eight months at the average of 260,000
    expect(yearEnd.predictedValue).toBe(300000 + Math.round(260000 * (21 / 30 + 8)))
  })

  it('keeps cancelled, pending and refunded treatments out of the forecast', () => {
    const month = (id: string, date: string) => treatment({ id, treatment_date: date, price_cents: 100000 })
    const history = [
      month('1', '2026-09-10'), month('2', '2026-10-10'), month('3', '2026-11-10'),
      { ...month('4', '2026-11-11'), status: 'cancelled' },
      { ...month('5', '2026-11-12'), status: 'scheduled' },
      { ...month('6', '2026-11-13'), is_refunded: true },
    ]
    const { next_month: nextMonth } = generateBusinessInsights(history, [], { history, today: '2026-12-03' }).revenue_predictions
    expect(nextMonth.predictedValue).toBe(100000)
  })

  it('treats a refund as lost cost, never as income', () => {
    const treatments = [
      treatment({ id: 't-1', patient_id: 'p-1', is_paid: true }),
      treatment({ id: 't-2', patient_id: 'p-2', is_paid: true, is_refunded: true }),
    ]
    const kpis = calculateKPIs(treatments, [], { workingDaysInPeriod: 2 })
    const insights = generateBusinessInsights(treatments, [], { today: '2026-07-15' })

    // One sale of 10,000 against the cost of both treatments (2 x 5,000)
    expect(kpis.avgTreatmentValue).toBe(10000)
    expect(kpis.avgMargin).toBe(0)
    expect(kpis.avgPatientsPerDay).toBe(1)
    // The refund ate the profit of the service: it is not among the profitable ones
    expect(insights.service_analysis.most_profitable).toEqual([])
    expect(insights.patient_insights.lifetime_value).toBe(5000)
  })

  it('spreads the profit of a service over its sales, like the profitability tab', () => {
    const treatments = [
      treatment({ id: 't-1', price_cents: 30000 }),
      treatment({ id: 't-2', price_cents: 30000, is_refunded: true }),
    ]
    const { service_analysis: services } = generateBusinessInsights(treatments, [], { today: '2026-07-15' })

    // 30,000 - 2 x 5,000 of cost, over one sale
    expect(services.most_profitable[0]).toMatchObject({ frequency: 2, roi: 200, average_margin: 20000 })
    expect(services.growth_opportunities[0]).toMatchObject({ average_margin: 20000 })
  })

  it('measures returning patients in a period without new ones', () => {
    const treatments = [
      treatment({ id: 't-1', patient_id: 'p-1', price_cents: 30000, is_paid: true }),
      treatment({ id: 't-2', patient_id: 'p-1', price_cents: 10000, is_paid: true }),
      treatment({ id: 't-3', patient_id: 'p-2', price_cents: 20000, is_paid: true }),
    ]
    const { patient_insights: insights } = generateBusinessInsights(treatments, [], { today: '2026-07-15' })

    expect(insights).toEqual({ lifetime_value: 30000, retention_rate: 0.5, acquisition_rate: 0 })
  })

  it('splits what was collected among who came, so it matches the income of the period', () => {
    const treatments = [
      treatment({ id: 't-1', patient_id: 'p-1', price_cents: 30000, amount_paid_cents: 30000 }),
      // Still owes 25,000
      treatment({ id: 't-2', patient_id: 'p-2', price_cents: 65000, amount_paid_cents: 40000 }),
      treatment({ id: 't-3', patient_id: 'p-3', price_cents: 20000, amount_paid_cents: 20000, status: 'scheduled' }),
    ]
    const { patient_insights: insights } = generateBusinessInsights(treatments, [], { today: '2026-07-15' })

    expect(insights.lifetime_value).toBe(35000)
  })

  it('survives treatments without a service and periods with only appointments', () => {
    const orphan = treatment({ id: 't-1', service_id: null as unknown as string })
    const { service_analysis: services } = generateBusinessInsights([orphan, treatment({ id: 't-2' })], [], { today: '2026-07-15' })
    expect(services.most_profitable.map(service => service.service_id)).toEqual(['s-1'])

    const scheduled = generateBusinessInsights([treatment({ status: 'scheduled' })], [], { today: '2026-07-15' })
    expect(scheduled.service_analysis).toEqual({ most_profitable: [], growth_opportunities: [], declining_services: [] })
  })

  it('does not say that a service is falling when few were done before', () => {
    const daily = (service: string, from: number, times: number) => Array.from({ length: times }, (_, index) => treatment({
      id: `${service}-${from}-${index}`, service_id: service, treatment_date: `2026-05-${String(from + index).padStart(2, '0')}`,
    }))
    const falling = (before: number) => generateBusinessInsights(
      // Every day of May somebody came for a cleaning, and the crowns stopped in the second half
      [...daily('cleaning', 1, 31), ...daily('crown', 1, before)],
      [],
      { today: '2026-07-15', period: { from: '2026-05-01', to: '2026-05-31' } }
    ).service_analysis.declining_services

    expect(falling(4)).toEqual([])
    expect(falling(9)).toEqual([])
    expect(falling(10)).toEqual([{ service_id: 'crown', frequency: 0, decline_rate: -1 }])
  })

  it('uses configured capacity and period patient definitions', () => {
    const treatments = [
      treatment({ id: 't-1', patient_id: 'p-1', minutes: 60 }),
      treatment({ id: 't-2', patient_id: 'p-1', treatment_date: '2026-07-02', minutes: 60 }),
    ]
    const insights = generateBusinessInsights(treatments, [patient('p-1')], {
      workingDaysInPeriod: 2,
      availableMinutesPerDay: 240,
    })
    expect(insights.operational_metrics.available_minutes_per_day).toBe(240)
    expect(insights.operational_metrics.average_treatment_minutes).toBe(60)
    expect(insights.operational_metrics.capacity_utilization).toBe(0.25)
    expect(insights.patient_insights.retention_rate).toBe(1)
    expect(insights.patient_insights.acquisition_rate).toBe(1)
  })
})
