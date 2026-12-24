import { describe, expect, it } from 'vitest'
import { draftFromService, newServiceDraft, serviceDraftSchema, serviceFigures, servicePayload, type ServiceDraft } from './service-draft'

const supplies = new Map([
  ['guantes', { price_cents: 19000, portions: 100 }],
  ['alcohol', { price_cents: 1625, portions: 1 }],
])
const COST_PER_MINUTE = 424
const resina = {
  id: 's1',
  name: 'Resina simple',
  category: 'Restaurativa',
  est_minutes: 60,
  description: null,
  margin_pct: 80,
  original_price_cents: 89950,
  price_cents: 80955,
  discount_type: 'percentage',
  discount_value: 10,
  service_supplies: [{ supply_id: 'guantes', qty: 2 }, { supply_id: 'alcohol', qty: 0.04 }],
}
const figures = (draft: ServiceDraft) => serviceFigures(draft, COST_PER_MINUTE, supplies)
const payload = (draft: ServiceDraft, service?: typeof resina) => servicePayload(draft, figures(draft), true, service)

describe('a service that already existed', () => {
  const draft = draftFromService(resina)

  it('opens with the price before the discount, to the cent, and the markup it really leaves', () => {
    expect(draft.price).toBe('899.50')
    // 60 x 4.24 + 2 x 1.90 + 0.04 x 16.25 = 258.85
    expect(figures(draft)).toMatchObject({ baseCostCents: 25885, priceCents: 89950 })
    expect(figures(draft).markup).toBeCloseTo(247.5, 1)
  })

  it('sends nothing when nothing changed', () => {
    expect(payload(draft, resina)).toEqual({})
    expect(payload({ ...draft, price: '899.5' }, resina)).toEqual({})
  })

  it('sends only what changed', () => {
    expect(payload({ ...draft, est_minutes: '45', description: 'Una cara' }, resina)).toEqual({
      est_minutes: 45, description: 'Una cara',
    })
  })

  it('keeps the price when the recipe or the minutes change its cost', () => {
    const dearer = { ...draft, est_minutes: '120' }
    expect(figures(dearer).priceCents).toBe(89950)
    expect(figures(dearer).markup).toBeLessThan(figures(draft).markup as number)
    expect(payload(dearer, resina)).not.toHaveProperty('original_price_cents')
  })

  it('stores the markup that a typed price leaves', () => {
    expect(payload({ ...draft, price: '300' }, resina)).toEqual({
      original_price_cents: 30000, margin_pct: 15.9,
    })
  })

  it('never stores a negative markup, but shows it', () => {
    const loss = { ...draft, price: '100' }
    expect(figures(loss).markup).toBeLessThan(0)
    expect(payload(loss, resina)).toMatchObject({ original_price_cents: 10000, margin_pct: 0 })
  })

  it('works the price out from a typed markup, to the nearest 50 pesos', () => {
    // 258.85 x 1.8 = 465.93
    const typed = { ...draft, margin_pct: '80', priceRules: false }
    expect(figures(typed).priceCents).toBe(45000)
    expect(payload(typed, resina)).toEqual({ original_price_cents: 45000, margin_pct: 80 })
  })

  it('sends the whole recipe when one quantity changes, with decimals', () => {
    const changed = { ...draft, supplies: [draft.supplies[0], { supply_id: 'alcohol', quantity: '0.05' }, { supply_id: '', quantity: '1' }] }
    expect(payload(changed, resina)).toEqual({
      supplies: [{ supply_id: 'guantes', qty: 2 }, { supply_id: 'alcohol', qty: 0.05 }],
    })
  })
})

describe('a new service', () => {
  const draft = { ...newServiceDraft('Otros'), name: ' Corona ', est_minutes: '50' }

  it('follows its cost with 40% on top, to the nearest 50 pesos, until a price is typed', () => {
    // 50 x 4.24 = 212.00, x 1.4 = 296.80
    expect(figures(draft)).toMatchObject({ baseCostCents: 21200, priceCents: 30000, markup: 40 })
    expect(payload(draft)).toEqual({
      name: 'Corona', category: 'Otros', est_minutes: 50, description: null, margin_pct: 40, original_price_cents: 30000, supplies: [],
    })
    expect(figures({ ...draft, price: '296.80', priceRules: true }).priceCents).toBe(29680)
  })

  it('does not break while a figure is half written', () => {
    // The nearest multiple is 200.00, below the cost of 212.00
    for (const margin_pct of ['', '-', '-5']) expect(figures({ ...draft, margin_pct }).priceCents).toBe(25000)
    expect(figures({ ...draft, est_minutes: '' }).baseCostCents).toBe(0)
    expect(figures({ ...draft, price: '', priceRules: true }).priceCents).toBe(0)
  })
})

describe('serviceDraftSchema', () => {
  const draft = draftFromService(resina)
  const problems = (changes: Partial<ServiceDraft>) => {
    const result = serviceDraftSchema.safeParse({ ...draft, ...changes })
    return result.success ? [] : result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`)
  }

  it('accepts a service as it was stored, even one that sells below its cost', () => {
    expect(problems({})).toEqual([])
    expect(problems({ price: '0' })).toEqual([])
  })

  it('explains each problem next to its field', () => {
    expect(problems({ name: '  ' })).toEqual(['name services.errors.name'])
    expect(problems({ name: 'a'.repeat(201) })).toEqual(['name services.errors.name_long'])
    expect(problems({ description: 'a'.repeat(5001) })).toEqual(['description services.errors.description_long'])
    expect(problems({ est_minutes: '' })).toEqual(['est_minutes services.errors.minutes'])
    expect(problems({ est_minutes: '1.5' })).toEqual(['est_minutes services.errors.minutes'])
    expect(problems({ price: '' })).toEqual(['price services.errors.price'])
    expect(problems({ price: '-1' })).toEqual(['price services.errors.price'])
    expect(problems({ margin_pct: '-1', priceRules: false })).toEqual(['margin_pct services.errors.margin'])
    expect(problems({ margin_pct: '-1' })).toEqual([])
    expect(problems({ supplies: [{ supply_id: 'guantes', quantity: '' }] })).toEqual(['supplies.0.quantity services.errors.quantity'])
    expect(problems({ supplies: [{ supply_id: '', quantity: '' }] })).toEqual([])
  })
})
