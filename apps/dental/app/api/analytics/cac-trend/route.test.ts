import { beforeEach, describe, expect, it } from 'vitest'
import { ANA, CENTRO, app, call } from '@/tests/helpers/in-memory-app'
import { GET } from './route'

const visit = (treatment_date: string) => ({
  id: `visit-${treatment_date}`,
  clinic_id: CENTRO,
  patient_id: `patient-${treatment_date}`,
  treatment_date,
  price_cents: 50000,
  status: 'completed',
})
const ad = (expense_date: string, amount_cents: number, category = 'marketing') =>
  ({ id: `${category}-${expense_date}`, clinic_id: CENTRO, category, expense_date, amount_cents })

const april = ['2026-04-02', '2026-04-08', '2026-04-15', '2026-04-20', '2026-04-29'].map(visit)
const may = ['2026-05-04', '2026-05-12'].map(visit)

const summaryOf = async (startDate: string, endDate: string) =>
  (await call(GET, `/api/analytics/cac-trend?startDate=${startDate}&endDate=${endDate}`)).body.summary

describe('GET /api/analytics/cac-trend', () => {
  beforeEach(async () => {
    app.reset({
      treatments: [...april, ...may],
      expenses: [ad('2026-04-01', 100000), ad('2026-05-01', 60000), ad('2026-03-01', 900000, 'insumos')],
    })
    await app.signIn(ANA, CENTRO)
  })

  it('gives what a patient has cost since the clinic began, to compare the period with it', async () => {
    expect(await summaryOf('2026-05-01', '2026-05-31')).toMatchObject({
      currentCACCents: 30000,
      // $1,600 between the seven who came
      averageCACCents: 22857,
      hasHistory: true,
    })
  })

  it('says when there is nothing before the period to compare with', async () => {
    expect((await summaryOf('2026-04-01', '2026-04-30')).hasHistory).toBe(false)
    // All time has the whole history inside
    expect((await summaryOf('2000-01-01', '2026-12-31')).hasHistory).toBe(false)
  })
})
