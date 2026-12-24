import { describe, expect, it } from 'vitest'
import { basicsSchema, foldText, isQuantity, serviceFigures, servicePayload, type CatalogSupply, type QuickService } from './quick-service'

const SUPPLIES: CatalogSupply[] = [
  { id: 'anesthesia', name: 'Anestesia local', price_cents: 115000, portions: 50 }, // 23.00 a portion
  { id: 'gloves', name: 'Guantes', price_cents: 18990, portions: 100 }, // 1.899 a portion
  { id: 'mask', name: 'Cubrebocas', price_cents: 9500, portions: 50 }, // 1.90 a portion
  { id: 'old', name: 'Sin porciones', price_cents: 5000, portions: 0 },
]
const PER_MINUTE = 424

const service = (changes: Partial<QuickService> = {}): QuickService => ({
  basics: { name: 'Pulpotomía', minutes: '30', markup: '60' },
  quantities: {},
  roundTo: 50,
  price: null,
  ...changes,
})

describe('serviceFigures', () => {
  it('adds the time and the supplies, then the markup, and rounds only the price', () => {
    // 30 x 4.24 = 127.20, 2 x 23.00 + 1.90 = 47.90, 175.10 x 1.6 = 280.16
    const recipe = service({ quantities: { anesthesia: '2', mask: '1' } })
    expect(serviceFigures(recipe, SUPPLIES, PER_MINUTE)).toEqual({
      fixedCostCents: 12720,
      variableCostCents: 4790,
      costCents: 17510,
      priceCents: 30000,
      markup: 60,
    })
    expect(serviceFigures({ ...recipe, roundTo: 1 }, SUPPLIES, PER_MINUTE).priceCents).toBe(28000)
    expect(serviceFigures({ ...recipe, roundTo: 10 }, SUPPLIES, PER_MINUTE).priceCents).toBe(28000)
    expect(serviceFigures({ ...recipe, roundTo: 100 }, SUPPLIES, PER_MINUTE).priceCents).toBe(30000)
  })

  it('takes decimal quantities and markups', () => {
    // 45 x 4.24 = 190.80, 0.25 x 23.00 = 5.75, 196.55 x 1.335 = 262.39
    const recipe = service({ basics: { name: 'x', minutes: '45', markup: '33.5' }, quantities: { anesthesia: '0.25' }, roundTo: 1 })
    expect(serviceFigures(recipe, SUPPLIES, PER_MINUTE)).toEqual({
      fixedCostCents: 19080,
      variableCostCents: 575,
      costCents: 19655,
      priceCents: 26200,
      markup: 33.5,
    })
  })

  it('takes the price that the person typed as it is, with the markup that it leaves', () => {
    // 127.20 of cost, 199.99 is 57.2% more
    const typed = serviceFigures(service({ price: '199.99' }), SUPPLIES, PER_MINUTE)
    expect(typed).toMatchObject({ costCents: 12720, priceCents: 19999 })
    expect(typed.markup).toBeCloseTo(57.2, 1)
    expect(serviceFigures(service({ price: '100' }), SUPPLIES, PER_MINUTE).markup).toBeLessThan(0)
    expect(serviceFigures(service({ price: '' }), SUPPLIES, PER_MINUTE).priceCents).toBe(0)
  })

  it('does not round the cost of one portion before multiplying it', () => {
    expect(serviceFigures(service({ quantities: { gloves: '100' } }), SUPPLIES, 0).variableCostCents).toBe(18990)
  })

  it('counts nothing for what is half written, for a supply that is gone or for one without portions', () => {
    const recipe = service({ basics: { name: '', minutes: '', markup: '-' }, quantities: { anesthesia: '', gloves: '-3', gone: '4', old: '2' } })
    expect(serviceFigures(recipe, SUPPLIES, PER_MINUTE)).toEqual({ fixedCostCents: 0, variableCostCents: 0, costCents: 0, priceCents: 0, markup: 0 })
  })
})

describe('basicsSchema', () => {
  const problems = (changes: object) => {
    const result = basicsSchema.safeParse({ name: 'Pulpotomía', minutes: '45', markup: '33.5', ...changes })
    return result.success ? [] : result.error.issues.map(({ message }) => message)
  }

  it('accepts what a dentist types', () => {
    expect(problems({})).toEqual([])
    expect(problems({ minutes: '1', markup: '0' })).toEqual([])
    expect(problems({ minutes: '1440', markup: '999.99' })).toEqual([])
  })

  it('explains each field that is empty or makes no sense', () => {
    expect(problems({ name: '   ' })).toEqual(['services.errors.name'])
    expect(problems({ name: 'a'.repeat(201) })).toEqual(['services.errors.name_long'])
    for (const minutes of ['', '0', '-5', '45.5', '1441']) expect(problems({ minutes })).toEqual(['services.errors.minutes'])
    for (const markup of ['', '-1', '1000']) expect(problems({ markup })).toEqual(['services.errors.margin'])
  })
})

describe('isQuantity', () => {
  it('takes fractions and refuses what is empty, zero, negative or huge', () => {
    for (const typed of ['0.25', '1', '12.5', '99999999.99']) expect(isQuantity(typed)).toBe(true)
    for (const typed of ['', ' ', '0', '-3', '100000000', 'abc']) expect(isQuantity(typed)).toBe(false)
  })
})

describe('foldText', () => {
  it('forgets accents, capital letters and extra spaces', () => {
    expect(foldText('  Algodón   en RAMA ')).toBe('algodon en rama')
  })
})

describe('servicePayload', () => {
  const payload = (quick: QuickService) => servicePayload(quick, serviceFigures(quick, SUPPLIES, PER_MINUTE), true)

  it('sends the price and the markup that the person saw', () => {
    // 190.80 + 5.75 + 1.90 = 198.45, x 1.335 = 264.93
    const recipe = service({ basics: { name: '  Pulpotomía ', minutes: '45', markup: '33.5' }, quantities: { anesthesia: '0.25', mask: '1' } })
    expect(payload(recipe)).toEqual({
      name: 'Pulpotomía',
      est_minutes: 45,
      margin_pct: 33.5,
      original_price_cents: 25000,
      supplies: [
        { supply_id: 'anesthesia', qty: 0.25 },
        { supply_id: 'mask', qty: 1 },
      ],
    })
  })

  it('sends the markup that a typed price leaves, never a negative one', () => {
    expect(payload(service({ price: '199.99' }))).toMatchObject({ original_price_cents: 19999, margin_pct: 57.22 })
    expect(payload(service({ price: '100' }))).toMatchObject({ original_price_cents: 10000, margin_pct: 0 })
  })
})
