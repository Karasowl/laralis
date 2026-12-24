import { beforeEach, describe, expect, it } from 'vitest'
import { treatmentsPageByClinic } from '../migration'
import { page } from './reads'
import { createFakeCtx, runHandler } from './fakeDb.test-helper'

const secret = 'test-secret'

beforeEach(() => {
  process.env.CONVEX_AUTH_BRIDGE_SECRET = secret
})

const rows = (count: number, clinicId: string) =>
  Array.from({ length: count }, (_, index) => ({ id: `${clinicId}-${index}`, clinic_id: clinicId, workspace_id: 'w1' }))

describe('page', () => {
  it('walks every row of one clinic, oldest first, and none of the others', async () => {
    const ctx = createFakeCtx({ treatments: [...rows(9001, 'a'), ...rows(5, 'b')] })
    const ids: string[] = []
    const sizes: number[] = []
    let cursor: string | null = null
    do {
      const result: any = await runHandler(page, ctx, { secret, table: 'treatments', clinicId: 'a', cursor })
      ids.push(...result.rows.map((row: any) => row.id))
      sizes.push(result.rows.length)
      cursor = result.cursor
    } while (cursor)
    expect(sizes).toEqual([4000, 4000, 1001])
    expect(new Set(ids).size).toBe(9001)
    expect([ids[0], ids.at(-1)]).toEqual(['a-0', 'a-9000'])
  })

  it('reads a workspace, a whole table or just the first rows', async () => {
    const ctx = createFakeCtx({ clinics: [...rows(3, 'a'), { id: 'x', workspace_id: 'w2' }] })
    const read = (args: object) => runHandler(page, ctx, { secret, table: 'clinics', cursor: null, ...args })
    expect((await read({ workspaceId: 'w2' })).rows.map((row: any) => row.id)).toEqual(['x'])
    expect((await read({})).rows).toHaveLength(4)
    expect((await read({ numItems: 1 })).rows).toHaveLength(1)
    expect(await read({ clinicId: 'nobody' })).toEqual({ rows: [], cursor: null })
  })

  it('refuses unknown tables and callers without the secret', async () => {
    const ctx = createFakeCtx({ users: [{ email: 'private' }] })
    await expect(runHandler(page, ctx, { secret, table: 'users', cursor: null })).rejects.toThrow('Unsupported table')
    await expect(runHandler(page, ctx, { secret: 'x', table: 'clinics', cursor: null })).rejects.toThrow('Unauthorized')
  })
})

describe('treatmentsPageByClinic', () => {
  const treatment = (index: number) => ({
    id: `t${index}`,
    clinic_id: 'a',
    patient_id: `p${index % 1500}`,
    service_id: 's1',
    treatment_date: new Date(Date.UTC(2020, 0, 1) + index * 864e5 / 4).toISOString().slice(0, 10),
    status: 'completed',
    price_cents: 10000,
    pending_balance_cents: 0,
  })
  const request = { secret, clinicId: 'a', page: 0, pageSize: 50, today: '2026-12-23' }

  it('shows the newest treatments of a clinic with thousands of them, and totals over all', async () => {
    const ctx = createFakeCtx({ treatments: Array.from({ length: 5000 }, (_, index) => treatment(index)) })
    const result = await runHandler(treatmentsPageByClinic, ctx, request)
    expect(result.data[0].treatment_date).toBe(treatment(4999).treatment_date)
    expect(result.pagination).toMatchObject({ total: 5000, truncated: false })
    expect(result.overallSummary.totalRevenue).toBe(5000 * 10000)
  })

  it('says it is incomplete when the clinic does not fit, and what is missing is the oldest', async () => {
    const ctx = createFakeCtx({ treatments: Array.from({ length: 7100 }, (_, index) => treatment(index)) })
    const result = await runHandler(treatmentsPageByClinic, ctx, request)
    expect(result.pagination.truncated).toBe(true)
    expect(result.data[0].id).toBe('t7099')
  })

  it('finds a patient typed without accents or capitals, as on a phone', async () => {
    const patients = [{ id: 'p0', clinic_id: 'a', first_name: 'José Ángel', last_name: 'Núñez García' }]
    const ctx = createFakeCtx({ patients, treatments: [treatment(0), treatment(1)] })
    for (const search of ['nunez', 'JOSE ANGEL', 'García', 'angel núñez']) {
      const result = await runHandler(treatmentsPageByClinic, ctx, { ...request, search })
      expect(result.data.map((row: any) => row.id), search).toEqual(['t0'])
    }
  })

  it('finds a treatment by a patient registered after the first thousand', async () => {
    const patients = Array.from({ length: 1500 }, (_, index) => ({
      id: `p${index}`, clinic_id: 'a', first_name: index === 1400 ? 'Zenaida' : 'Ana', last_name: `Pérez ${index}`,
    }))
    const ctx = createFakeCtx({ patients, treatments: Array.from({ length: 1500 }, (_, index) => treatment(index)) })
    const result = await runHandler(treatmentsPageByClinic, ctx, { ...request, search: 'zenaida' })
    expect(result.data.map((row: any) => row.id)).toEqual(['t1400'])
  })
})
