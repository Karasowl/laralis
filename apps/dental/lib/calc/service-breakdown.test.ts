import { describe, expect, it } from 'vitest'
import { buildServiceBreakdown } from './service-breakdown'

const services = [
  { id: 's-1', name: 'Limpieza', category: 'preventive' },
  { id: 's-2', name: 'Resina', category: 'restorative' },
]
const row = (service_id: string | null, extra = {}) => ({
  service_id,
  status: 'completed',
  price_cents: 100000,
  amount_paid_cents: 100000,
  variable_cost_cents: 10000,
  minutes: 30,
  fixed_cost_per_minute_cents: 200,
  ...extra,
})
const breakdown = (rows: ReturnType<typeof row>[]) => buildServiceBreakdown(rows, services, 'Sin servicio')

describe('income by service', () => {
  it('adds what was collected, the largest slice first', () => {
    expect(breakdown([row('s-2', { amount_paid_cents: 40000 }), row('s-1'), row('s-1')])).toEqual([
      { name: 'Limpieza', value: 200000, profit: 168000, count: 2, category: 'preventive' },
      { name: 'Resina', value: 40000, profit: 84000, count: 1, category: 'restorative' },
    ])
  })

  it('adds up to the income of the period even without a service', () => {
    const slices = breakdown([row('s-1'), row(null), row('deleted')])
    expect(slices.find(slice => slice.name === 'Sin servicio')).toMatchObject({ value: 200000, count: 2 })
    expect(slices.reduce((sum, slice) => sum + slice.value, 0)).toBe(300000)
  })

  it('leaves out cancelled, pending and refunded money, and empty slices', () => {
    expect(breakdown([
      row('s-1', { status: 'cancelled' }),
      row('s-1', { status: 'scheduled' }),
      row('s-2', { is_refunded: true }),
    ])).toEqual([])
  })

  it('retains the family of an archived service and the actual price paid for its treatment', () => {
    const catalog = [{ id: 'old', legacyId: 'legacy', name: 'Resina original', family_name: 'Resina', is_active: false, price_cents: 400_000 }]
    expect(buildServiceBreakdown([row('legacy'), row('old')], catalog, '-')).toEqual([
      { name: 'Resina original', family_name: 'Resina', value: 200_000, count: 2, profit: 168_000, category: null },
    ])
  })

  it('keeps apart two services with the same name', () => {
    const twins = [{ id: 'a', name: 'Resina' }, { id: 'b', name: 'Resina' }]
    expect(buildServiceBreakdown([row('a'), row('b')], twins, '-')).toHaveLength(2)
  })
})
