import { describe, expect, it } from 'vitest'
import { buildRoiAnalysis, groupRoiByFamily, UNKNOWN_SERVICE_ID, type RoiTreatmentRow } from './service-roi'

const row = (overrides: Partial<RoiTreatmentRow> = {}): RoiTreatmentRow => ({
  id: 't-1',
  service_id: 's-limpieza',
  price_cents: 80000,
  fixed_cost_per_minute_cents: 200,
  variable_cost_cents: 4000,
  minutes: 30,
  treatment_date: '2026-11-10',
  status: 'completed',
  services: { id: 's-limpieza', name: 'Limpieza' },
  ...overrides,
})

const times = (count: number, overrides: Partial<RoiTreatmentRow> = {}) =>
  Array.from({ length: count }, (_, index) => row({ id: `${overrides.service_id ?? 't'}-${index}`, ...overrides }))

const analyze = (rows: RoiTreatmentRow[]) =>
  buildRoiAnalysis(rows, '2026-11-01', '2026-11-30', { unknownService: 'Servicio eliminado' })

describe('service profitability', () => {
  it('adds income, materials and time of each service', () => {
    const { services, totals } = analyze([row(), row({ id: 't-2' })])

    // Cost per treatment: 4,000 + 30 min x 200 = 10,000
    expect(services[0]).toMatchObject({
      total_sales: 2,
      total_revenue_cents: 160000,
      total_cost_cents: 20000,
      total_profit_cents: 140000,
      avg_profit_per_sale_cents: 70000,
      total_minutes: 60,
      profit_per_hour_cents: 140000,
      roi_percentage: 700,
    })
    expect(totals).toMatchObject({ total_sales: 2, total_profit_cents: 140000, avg_roi_percentage: 700 })
  })

  it('leaves out of the average the services that have no cost', () => {
    const { services, totals } = analyze([
      row({ price_cents: 50000 }),
      row({ id: 't-2', service_id: 's-consulta', services: { id: 's-consulta', name: 'Consulta' }, price_cents: 90000, fixed_cost_per_minute_cents: 0, variable_cost_cents: 0 }),
    ])

    expect(services.map(service => service.roi_percentage)).toEqual([null, 400])
    expect(totals).toMatchObject({ total_profit_cents: 130000, avg_roi_percentage: 400 })
  })

  it('counts a refund as cost without a sale', () => {
    const { services } = analyze([row(), row({ id: 't-2', is_refunded: true })])

    expect(services[0]).toMatchObject({
      total_sales: 1,
      total_revenue_cents: 80000,
      total_cost_cents: 20000,
      total_profit_cents: 60000,
      avg_revenue_per_sale_cents: 80000,
    })
  })

  it('gives no amount per sale to a service that only has refunds', () => {
    const { services, insights } = analyze([row({ is_refunded: true })])
    expect(services[0]).toMatchObject({
      total_sales: 0,
      total_profit_cents: -10000,
      avg_profit_per_sale_cents: 0,
      avg_revenue_per_sale_cents: 0,
      category: 'few_sales',
    })
    expect(insights.top_frequency_service).toBeNull()
  })

  it('keeps the treatments of deleted services in the totals, in one row', () => {
    const { services, totals } = analyze([
      row(),
      row({ id: 't-2', service_id: 'deleted-1', services: null }),
      row({ id: 't-3', service_id: 'deleted-2', services: null }),
    ])

    expect(services).toHaveLength(2)
    expect(services.find(item => item.service_id === UNKNOWN_SERVICE_ID)).toMatchObject({
      service_name: 'Servicio eliminado',
      total_sales: 2,
    })
    expect(totals.total_revenue_cents).toBe(240000)
  })

  it('does not rank or recommend the services that no longer exist', () => {
    const { services, insights } = analyze([
      row(), row({ id: 't-2' }), row({ id: 't-3' }),
      row({ id: 't-4', service_id: 'deleted', services: null, price_cents: 900000 }),
    ])

    expect(services[0].service_id).toBe(UNKNOWN_SERVICE_ID)
    expect(services[0].category_label).toBe('Servicio eliminado')
    expect(insights.hidden_gems).toEqual([])
    expect(insights.needs_review).toEqual([])
    expect(insights.top_profit_service?.service_id).not.toBe(UNKNOWN_SERVICE_ID)
  })

  it('reads the minutes of treatments that only have duration_minutes', () => {
    const { services } = analyze([row({ minutes: null, duration_minutes: 30 })])
    expect(services[0].total_cost_cents).toBe(10000)
  })

  describe('groups', () => {
    const resina = { service_id: 's-resina', services: { id: 's-resina', name: 'Resina' }, price_cents: 200000 }
    const endodoncia = { service_id: 's-endodoncia', services: { id: 's-endodoncia', name: 'Endodoncia' }, price_cents: 600000 }
    const groupsOf = (rows: RoiTreatmentRow[]) =>
      Object.fromEntries(analyze(rows).services.map((service) => [service.service_name, service.category]))

    it('gives no group to a service with fewer than five sales', () => {
      const rows = [...times(13), ...times(5, resina), ...times(1, endodoncia)]
      const { services, insights } = analyze(rows)

      expect(groupsOf(rows)).toEqual({ Limpieza: 'volume', Resina: 'star', Endodoncia: 'few_sales' })
      expect(services.find((service) => service.service_name === 'Endodoncia')?.category_label).toBe('Pocos datos')
      expect(insights.hidden_gems).toEqual([])
      expect(insights.needs_review).toEqual([])
    })

    it('starts to group at the fifth sale, and a refund is not one', () => {
      expect(groupsOf(times(4))).toEqual({ Limpieza: 'few_sales' })
      expect(groupsOf([...times(4), row({ id: 'refund', is_refunded: true })])).toEqual({ Limpieza: 'few_sales' })
      expect(groupsOf(times(5))).toEqual({ Limpieza: 'star' })
    })
  })

  it('never calls star or hidden gem a service that loses money', () => {
    const { services, insights } = analyze(times(5, { price_cents: 5000 }))
    expect(services[0].total_profit_cents).toBe(-25000)
    expect(services[0].category).toBe('volume')
    expect(insights.hidden_gems).toEqual([])
  })
})

describe('family profitability', () => {
  const resin = (id: string, family_name: string, is_active = true) => ({
    service_id: id,
    services: { id, name: id, family_name, is_active },
  })

  it('counts old and new services together without averaging averages or changing their history', () => {
    const data = analyze([
      ...times(2, resin('Original', '  Resina   simple ', false)),
      ...times(3, { ...resin('Nivel 1', 'resina simple'), minutes: 60, price_cents: 40000 }),
      row({ ...resin('Nivel 2', 'RESINA SIMPLE'), is_refunded: true }),
      row({ ...resin('Nivel 3', 'resina simple'), price_cents: 90000 }),
    ])
    const before = JSON.stringify(data)
    const result = groupRoiByFamily(data)
    expect(result.totals).toEqual(data.totals)
    expect(result.services).toHaveLength(1)
    expect(result.services[0]).toMatchObject({
      service_id: 'family:resina simple', service_name: 'Resina simple',
      total_sales: 6, total_revenue_cents: 370000, total_cost_cents: 88000,
      total_profit_cents: 282000, avg_profit_per_sale_cents: 47000,
      total_minutes: 300, profit_per_hour_cents: 56400, roi_percentage: 320, category: 'star',
    })
    expect(result.services[0].members).toEqual(data.services)
    expect(result.services[0].members?.[0].is_active).toBe(false)
    expect(result.insights.top_frequency_service?.service_id).toBe('family:resina simple')
    expect(JSON.stringify(data)).toBe(before)
  })

  it('keeps blank, missing and deleted services separate even when service and family names coincide', () => {
    const data = analyze([
      row(resin('Primera', 'Resto\u0301n')),
      row(resin('Segunda', 'Restón')),
      row(resin('Restón', '  ')),
      row({ services: null }),
      row(),
    ])
    const result = groupRoiByFamily(data)
    expect(result.services.map(service => service.service_id)).toEqual([
      'family:restón', 'Restón', UNKNOWN_SERVICE_ID, 's-limpieza',
    ])
    expect(result.services[0].members).toHaveLength(2)
    expect(result.services[1].members).toBeUndefined()
    expect(result.totals.total_sales).toBe(5)
    expect(groupRoiByFamily(analyze([])).services).toEqual([])
  })

  it('keeps the clinic return unchanged if a family includes a service with no cost basis', () => {
    const data = analyze([
      row(resin('Primera', 'Resina')),
      row({ ...resin('Segunda', 'Resina'), variable_cost_cents: 0, minutes: 0 }),
    ])
    expect(groupRoiByFamily(data).totals.avg_roi_percentage).toBe(700)
  })
})
