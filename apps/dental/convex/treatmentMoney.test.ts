// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { createFakeCtx, runHandler } from './lib/fakeDb.test-helper'
import { apply } from './treatmentMoney'

type Row = Record<string, any>
let ctx: ReturnType<typeof createFakeCtx>

const movement = (id: string, amount_cents: number, extra: Row = {}): Row =>
  ({ id, legacyId: id, clinic_id: 'c1', patient_id: 'ana', amount_cents, ...extra })
const owed = { price_cents: 90000, pending_balance_cents: 90000 }
const paid = { pending_balance_cents: 30000, amount_paid_cents: 60000 }
const run = (args: Row) => runHandler(apply, ctx, { secret: 'secret', clinicId: 'c1', movements: [], ...args })
const pay = (id: string, cents = 60000) =>
  run({ treatment: { id: 't1', expected: owed, changes: paid }, movements: [movement(id, -cents)] })

const treatment = () => ctx.stored.treatments[0]
const credit = (patient = 'ana') => (ctx.stored.patient_credits ?? [])
  .filter((row) => row.patient_id === patient && row.clinic_id === 'c1')
  .reduce((total, row) => total + row.amount_cents, 0)

beforeEach(() => {
  process.env.CONVEX_AUTH_BRIDGE_SECRET = 'secret'
  ctx = createFakeCtx({
    treatments: [{ id: 't1', legacyId: 't1', clinic_id: 'c1', patient_id: 'ana', notes: 'Alergia', ...owed }],
    patient_credits: [
      movement('left', 100000),
      movement('of-luis', 5000, { patient_id: 'luis' }),
      movement('of-another-clinic', 900000, { clinic_id: 'c2' }),
    ],
  })
})

it('only listens to the server', async () => {
  await expect(run({ secret: 'guess' })).rejects.toThrow('Unauthorized')
})

describe('using the credit in a treatment', () => {
  it('stores both together', async () => {
    expect(await pay('use')).toEqual({ result: 'saved', creditCents: 40000 })
    expect(treatment()).toMatchObject({ ...paid, notes: 'Alergia' })
    expect(credit()).toBe(40000)
  })

  it('does it once, also when it is sent again because its answer got lost', async () => {
    await pay('use')
    expect(await pay('use')).toEqual({ result: 'repeated' })
    expect(credit()).toBe(40000)
  })

  it('stores nothing when somebody changed the treatment meanwhile', async () => {
    Object.assign(treatment(), { pending_balance_cents: 80000 })
    expect(await pay('use')).toEqual({ result: 'changed' })
    expect(credit()).toBe(100000)
    expect(treatment()).toMatchObject({ pending_balance_cents: 80000 })
  })

  it('stores nothing when there is not enough, and does not count what is of others', async () => {
    expect(await pay('use', 100001)).toEqual({ result: 'not_enough', creditCents: 100000 })
    expect(treatment()).toMatchObject(owed)
    expect(credit()).toBe(100000)
    expect(await pay('use', 100000)).toEqual({ result: 'saved', creditCents: 0 })
  })
})

it('does not touch a treatment of another clinic, nor one that is gone', async () => {
  Object.assign(treatment(), { clinic_id: 'c2' })
  expect(await pay('use')).toEqual({ result: 'changed' })
  expect(await run({ treatment: { id: 'gone', expected: {}, changes: paid } })).toEqual({ result: 'changed' })
  expect(credit()).toBe(100000)
})

it('finds an old treatment that only has its id', async () => {
  delete treatment().legacyId
  expect(await pay('use')).toEqual({ result: 'saved', creditCents: 40000 })
  expect(treatment()).toMatchObject(paid)
})

it('takes a field that is not there as empty', async () => {
  const change = { id: 't1', expected: { ...owed, credit_left_cents: null, is_refunded: undefined }, changes: paid }
  expect(await run({ treatment: change })).toEqual({ result: 'saved', creditCents: 0 })
})

it('gives back a part to the patient, and stores what comes in and out at once', async () => {
  expect(await run({ movements: [movement('back', -30000)] })).toEqual({ result: 'saved', creditCents: 70000 })
  // A deposit that is given back never stays as credit
  expect(await run({ movements: [movement('in', 50000, { patient_id: 'eva' }), movement('out', -50000, { patient_id: 'eva' })] }))
    .toEqual({ result: 'saved', creditCents: 0 })
  expect(credit('eva')).toBe(0)
})
