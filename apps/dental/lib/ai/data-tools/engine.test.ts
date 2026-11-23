import { describe, expect, it } from 'vitest'
import { describeRows, EMPTY_GROUP_LABEL, querySchema, runDataQuery, type DataQuery } from './engine'
import { bucketDate, toDay } from './values'

const rows = [
  { id: '1', name: 'Ána', campaign_name: 'Meta', created_at: '2026-10-01T15:00:00Z', price_cents: 1000, is_refunded: false },
  { id: '2', name: 'Beto', campaign_name: 'Meta', created_at: '2026-10-31T23:30:00Z', price_cents: '2000' },
  { id: '3', name: 'Caro', campaign_name: null, created_at: '2026-11-05T15:00:00Z', price_cents: 3000, is_refunded: true },
  { id: '4', name: 'Dani', created_at: '2026-09-30T15:00:00Z', price_cents: null },
]
const available = new Set(['id', 'name', 'campaign_name', 'created_at', 'price_cents', 'is_refunded'])
const run = (query: Omit<DataQuery, 'table'>) => runDataQuery(rows, { table: 'patients', ...query }, available)
const ids = (query: Omit<DataQuery, 'table'>) => run(query).results.map((row) => row.id)

describe('data engine', () => {
  it('filters date ranges by whole calendar days', () => {
    expect(
      ids({
        filters: [
          { field: 'created_at', op: 'gte', value: '2026-10-01' },
          { field: 'created_at', op: 'lte', value: '2026-10-31' },
        ],
      })
    ).toEqual(['1', '2'])
  })

  it('groups by campaign and keeps records without one visible', () => {
    const { results } = run({
      filters: [{ field: 'created_at', op: 'gte', value: '2026-10-01' }],
      group_by: ['campaign_name'],
      metrics: [{ op: 'count' }, { op: 'sum', field: 'price_cents' }],
      order_by: { field: 'count', direction: 'desc' },
    })
    expect(results).toEqual([
      { campaign_name: 'Meta', count: 2, sum_price_cents: 3000 },
      { campaign_name: EMPTY_GROUP_LABEL, count: 1, sum_price_cents: 3000 },
    ])
  })

  it('treats missing values as different, never as equal or smaller', () => {
    expect(ids({ filters: [{ field: 'is_refunded', op: 'neq', value: true }] })).toEqual(['1', '2', '4'])
    expect(ids({ filters: [{ field: 'price_cents', op: 'lt', value: 1500 }] })).toEqual(['1'])
    expect(ids({ filters: [{ field: 'campaign_name', op: 'is_null' }] })).toEqual(['3', '4'])
  })

  it('matches text ignoring case and accents', () => {
    expect(ids({ filters: [{ field: 'name', op: 'contains', value: 'ana' }] })).toEqual(['1'])
    expect(ids({ filters: [{ field: 'name', op: 'in', value: ['BETO', 'caro'] }] })).toEqual(['2', '3'])
  })

  it('pages results and reports the real total', () => {
    const page = run({ limit: 2, offset: 1, fields: ['id'], order_by: { field: 'id' } })
    expect(page).toMatchObject({ total_matched: 4, returned: 2, has_more: true })
    expect(page.results).toEqual([{ id: '2' }, { id: '3' }])
  })

  it('answers 0 for a total without matches', () => {
    expect(run({ filters: [{ field: 'name', op: 'eq', value: 'x' }], metrics: [{ op: 'count' }] }).results).toEqual([
      { count: 0 },
    ])
  })

  it('cuts oversized results and flags it', () => {
    const big = Array.from({ length: 200 }, (_, i) => ({ id: String(i), name: 'x'.repeat(1000) }))
    const result = runDataQuery(big, { table: 'patients', limit: 200 }, new Set(['id', 'name']))
    expect(result.returned).toBeLessThan(200)
    expect(result.has_more).toBe(true)
  })

  it('rejects unknown fields and unknown tables', () => {
    expect(() => run({ filters: [{ field: 'nope', op: 'eq', value: 1 }] })).toThrow(/Unknown field/)
    expect(querySchema.safeParse({ table: 'workspaces' }).success).toBe(false)
    expect(querySchema.safeParse({ table: 'patients', clinic_id: 'other' }).success).toBe(false)
  })

  it('keeps midnight UTC dates on their day and converts real timestamps', () => {
    expect(toDay('2026-10-01T00:00:00Z')).toBe('2026-10-01')
    expect(toDay('2026-10-01T03:00:00Z')).toBe('2026-09-30')
    expect(toDay('2026-10-01 03:00:00+00')).toBe('2026-09-30')
    expect(toDay('hola')).toBeNull()
    expect(bucketDate('2026-11-22', 'week')).toBe('2026-11-16')
  })

  it('describes columns', () => {
    const columns = describeRows(rows, available)
    expect(columns.find((c) => c.field === 'created_at')).toMatchObject({ filled: 4, from: '2026-09-30', to: '2026-11-05' })
    expect(columns.find((c) => c.field === 'campaign_name')).toMatchObject({ filled: 2, values: ['Meta'] })
  })
})
