import { beforeEach, describe, expect, it } from 'vitest'
import { ANA, CENTRO, app, call } from '@/tests/helpers/in-memory-app'
import { GET } from './route'

const paid = (patient_id: string, treatment_date: string, price_cents: number) => ({
  id: `${patient_id}-${treatment_date}`,
  clinic_id: CENTRO,
  patient_id,
  treatment_date,
  price_cents,
  amount_paid_cents: price_cents,
  is_paid: true,
  status: 'completed',
})

const metricsOf = async (startDate: string, endDate: string) =>
  (await call(GET, `/api/analytics/marketing-metrics?startDate=${startDate}&endDate=${endDate}`)).body.metrics

describe('GET /api/analytics/marketing-metrics', () => {
  beforeEach(async () => {
    app.reset({
      patients: [{ id: 'rita', clinic_id: CENTRO }],
      treatments: [paid('rita', '2026-01-15', 80000), paid('rita', '2026-05-10', 600000)],
      expenses: [{ id: 'ads', clinic_id: CENTRO, category: 'marketing', expense_date: '2026-01-02', amount_cents: 170000 }],
    })
    await app.signIn(ANA, CENTRO)
  })

  it('values a patient with their whole history, whatever dates are chosen', async () => {
    expect((await metricsOf('2026-01-01', '2026-01-31')).ltv.cents).toBe(680000)
    expect((await metricsOf('2026-05-01', '2026-05-31')).ltv.cents).toBe(680000)
    expect((await metricsOf('2000-01-01', '2026-12-31')).ltv.cents).toBe(680000)
  })

  it('compares that value with what the advertising of the period cost for each new patient', async () => {
    const january = await metricsOf('2026-01-01', '2026-01-31')
    expect(january).toMatchObject({ cac: { cents: 170000 }, ltvCacRatio: { value: 4 } })
  })
})
