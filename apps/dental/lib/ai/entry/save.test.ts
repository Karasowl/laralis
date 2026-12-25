import { afterEach, describe, expect, it, vi } from 'vitest'
import { entryRequest, monthlyCents, type EntryData } from './save'

const clinic = { clinicId: 'c1', workspaceId: 'w1' }
const data = (values: Record<string, string | number>): EntryData =>
  Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value }]))

afterEach(() => { vi.useRealTimers() })

describe('entryRequest', () => {
  it('saves a patient with today as the first visit, like the form of the screen', () => {
    // Already the 24th in UTC, still the 23rd in the clinic
    vi.useFakeTimers({ now: new Date('2026-12-24T03:00:00Z') })
    expect(entryRequest('patient', data({ first_name: 'Ana', last_name: 'Ruiz' }), clinic).body)
      .toEqual({ first_name: 'Ana', last_name: 'Ruiz', first_visit_date: '2026-12-23', clinic_id: 'c1' })
  })

  it('saves a service with the price the person said, without a margin on top', () => {
    const { url, body } = entryRequest('service', data({ name: 'Limpieza', est_minutes: 40, base_price_cents: 90_000 }), clinic)
    expect(url).toBe('/api/services?clinicId=c1')
    expect(body).toEqual({ name: 'Limpieza', est_minutes: 40, original_price_cents: 90_000, clinic_id: 'c1' })
  })

  it('saves a treatment with the price and the cost of its service, and leaves to the server what is owed', () => {
    const detail = { price_cents: 150_000, variable_cost_cents: 2_500, total_cost_cents: 100_000, est_minutes: 45 }
    const treatment = { patient_id: { value: 'p1', label: 'Ana' }, service_id: { value: 's1', detail }, treatment_date: { value: '2026-12-23' } }
    expect(entryRequest('treatment', treatment, clinic).body).toEqual({
      patient_id: 'p1', service_id: 's1', treatment_date: '2026-12-23', clinic_id: 'c1',
      minutes: 45, price_cents: 150_000, variable_cost_cents: 2_500, margin_pct: 50,
    })
    expect(entryRequest('treatment', { ...treatment, minutes: { value: 60 } }, clinic).body.minutes).toBe(60)
  })

  it('sends a fixed cost with what is paid each time and how often, so it opens again as the person said it', () => {
    const insurance = data({ category: 'Seguros', concept: 'Seguro', frequency: 'yearly', amount_pesos: 12_000 })
    expect(entryRequest('fixedCost', insurance, clinic).body)
      .toEqual({ category: 'Seguros', concept: 'Seguro', frequency: 'yearly', amount_pesos: 12_000, clinic_id: 'c1' })
  })

  it('shows what a payment takes in a month, with 24 fortnights in a year', () => {
    expect(monthlyCents(20_000, 'monthly')).toBe(2_000_000)
    expect(monthlyCents(100, 'weekly')).toBe(43_333)
    expect(monthlyCents(5_000, 'biweekly')).toBe(1_000_000)
    expect(monthlyCents(300, 'quarterly')).toBe(10_000)
    expect(monthlyCents(12_000, 'yearly')).toBe(100_000)
  })

  it('saves an expense with its category and subcategory apart', () => {
    const expense = {
      ...data({ expense_date: '2026-12-22', amount_cents: 50_000 }),
      category: { value: 'Servicios', label: 'Servicios / Electricidad', detail: { category_id: 'k1', subcategory: 'Electricidad' } },
    }
    expect(entryRequest('expense', expense, clinic).body).toMatchObject({
      category: 'Servicios', subcategory: 'Electricidad', category_id: 'k1', amount_cents: 50_000,
    })
  })

  it('tells the endpoint which try it is, so saving again after losing the answer does not repeat the record', () => {
    const again = { ...clinic, requestId: 'r1' }
    expect(entryRequest('patient', data({ first_name: 'Ana' }), again).body).toMatchObject({ request_id: 'r1' })
    expect(entryRequest('treatment', data({}), again).body).toMatchObject({ request_id: 'r1' })
    for (const entity of ['supply', 'asset', 'fixedCost', 'expense'] as const) {
      expect(entryRequest(entity, data({}), again).body).toMatchObject({ id: 'r1' })
    }
  })

  it('names the clinic in the address, because some endpoints only look there or in the cookie of the last tab', () => {
    const entities = ['patient', 'treatment', 'service', 'supply', 'asset', 'fixedCost', 'expense', 'campaign', 'platform', 'category', 'timeSetting', 'patientSource'] as const
    for (const entity of entities) expect(entryRequest(entity, data({ type: 'expense' }), clinic).url).toContain('clinicId=c1')
  })

  it('uses the names each endpoint expects', () => {
    expect(entryRequest('platform', data({ name: 'Volantes' }), clinic)).toEqual({
      url: '/api/marketing/platforms?clinicId=c1', body: { display_name: 'Volantes', clinic_id: 'c1' },
    })
    expect(entryRequest('category', data({ name: 'Papelería', type: 'expense' }), clinic)).toEqual({
      url: '/api/categories?type=expenses&clinicId=c1', body: { name: 'Papelería' },
    })
    expect(entryRequest('clinic', data({ name: 'Centro', address: 'Calle 5' }), clinic)).toEqual({
      url: '/api/workspaces/w1/clinics', body: { name: 'Centro', address: 'Calle 5' },
    })
  })
})
