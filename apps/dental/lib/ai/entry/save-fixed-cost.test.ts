// @vitest-environment node
import { beforeEach, expect, it } from 'vitest'
import { ANA, CENTRO, NORTE, app, call } from '@/tests/helpers/in-memory-app'
import { POST } from '@/app/api/fixed-costs/route'
import { entryRequest, monthlyCents, type EntryData } from './save'

const TRY = 'f0000000-0000-4000-8000-000000000001'
const said = (frequency: string, pesos: number): EntryData => ({
  category: { value: 'insurance' }, concept: { value: 'Seguro' }, frequency: { value: frequency }, amount_pesos: { value: pesos },
})
const save = (frequency: string, pesos: number, requestId = TRY) => {
  const { url, body } = entryRequest('fixedCost', said(frequency, pesos), { clinicId: CENTRO, requestId })
  return call(POST, url, { method: 'POST', body })
}

beforeEach(async () => {
  app.reset()
  // The cookie is the one of another tab
  await app.signIn(ANA, NORTE)
})

it.each([
  ['monthly', 20_000],
  ['weekly', 1_250.5],
  ['quarterly', 300.1],
  ['yearly', 10_000],
])('stores by the month what the person confirmed, paid %s', async (frequency, pesos) => {
  expect((await save(frequency, pesos)).status).toBe(201)
  expect(app.rows('fixed_costs')).toMatchObject([
    { id: TRY, clinic_id: CENTRO, category: 'insurance', concept: 'Seguro', amount_cents: monthlyCents(pesos, frequency), is_active: true },
  ])
})

it('does not repeat a cost when it is saved again after losing the answer', async () => {
  await save('yearly', 10_000)
  await save('yearly', 10_000)
  expect(app.rows('fixed_costs')).toHaveLength(1)
})
