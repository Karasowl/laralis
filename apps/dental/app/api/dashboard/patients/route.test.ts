import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANA, CENTRO, app, call } from '@/tests/helpers/in-memory-app'
import { GET } from './route'

const treatment = (patient_id: string, treatment_date: string, status = 'completed', number = 1) => ({
  id: `${patient_id}-${treatment_date}-${number}`,
  clinic_id: CENTRO,
  patient_id,
  treatment_date,
  price_cents: 100000,
  status,
})

describe('GET /api/dashboard/patients', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T18:00:00Z') })
    app.reset({
      treatments: [
        // Came in May and returned on three days of December, one of them for two treatments
        treatment('returned', '2026-05-01'),
        treatment('returned', '2026-12-02'),
        treatment('returned', '2026-12-11'),
        treatment('returned', '2026-12-18'),
        treatment('returned', '2026-12-18', 'completed', 2),
        // Their first treatment was in December
        treatment('new', '2026-12-08'),
        // Booked and never came, and cancelled
        treatment('absent', '2026-12-09', 'scheduled'),
        treatment('cancelled', '2026-12-10', 'cancelled'),
      ],
    })
    await app.signIn(ANA, CENTRO)
  })
  afterEach(() => { vi.useRealTimers() })

  it('counts people once, their visits by day, and as new only who came for the first time', async () => {
    const { status, body } = await call(GET, '/api/dashboard/patients?period=custom&date_from=2026-12-01&date_to=2026-12-31')

    expect(status).toBe(200)
    expect(body.patients).toMatchObject({ attended: 2, visits: 4, new: 1 })
  })

  it('counts in May the person who came then', async () => {
    const { body } = await call(GET, '/api/dashboard/patients?period=custom&date_from=2026-05-01&date_to=2026-05-31')

    expect(body.patients).toMatchObject({ attended: 1, visits: 1, new: 1 })
  })
})
