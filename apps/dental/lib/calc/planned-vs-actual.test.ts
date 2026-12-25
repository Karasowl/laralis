import { describe, expect, it } from 'vitest'
import { comparePlannedVsActual, monthsOf, plannedCostCategory, plannedCostsOf } from './planned-vs-actual'

describe('plannedCostsOf', () => {
  const rent = { id: 'rent', concept: 'Local', amount_cents: 1850000 }
  const planOf = (from: string, to: string) => plannedCostsOf([rent], { from, to })[0].amount_cents

  it('takes every month whole, also when the dates only have a part of it', () => {
    expect(planOf('2026-12-01', '2026-12-31')).toBe(1850000)
    expect(planOf('2026-12-01', '2026-12-23')).toBe(1850000)
    expect(planOf('2026-12-15', '2026-12-15')).toBe(1850000)
    expect(planOf('2026-11-30', '2026-12-06')).toBe(3700000)
    expect(planOf('2026-01-01', '2026-12-31')).toBe(22200000)
  })

  it('takes each month with what the cost was then', () => {
    const raised = { ...rent, amount_cents: 1200000, effective_from: '2026-12', previous_amounts: [{ from: null, amount_cents: 1000000 }] }
    const software = { concept: 'Software', amount_cents: 50000, effective_from: '2026-12' }
    const planned = (from: string, to: string) => plannedCostsOf([raised, software], { from, to }).map((cost) => cost.amount_cents)
    expect(planned('2026-11-01', '2026-11-30')).toEqual([1000000, 0])
    expect(planned('2026-12-01', '2026-12-31')).toEqual([1200000, 50000])
    expect(planned('2026-10-01', '2027-01-31')).toEqual([4400000, 100000])
  })

  it('plans nothing when none of the months counts', () => {
    expect(planOf('2026-12-01', '2026-05-31')).toBe(0)
    expect(planOf('2026-12-20', '2026-12-10')).toBe(0)
    expect(monthsOf({ from: 'ayer', to: '2026-12-10' })).toEqual([])
  })

  it('says the months by their name, also from one year to the next', () => {
    expect(monthsOf({ from: '2026-11-30', to: '2027-02-01' })).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
  })

  it('keeps the rest of the fixed cost, because the comparison goes by category', () => {
    expect(plannedCostsOf([rent, { concept: 'Sin monto' }], { from: '2026-12-01', to: '2026-12-31' }))
      .toEqual([rent, { concept: 'Sin monto', amount_cents: 0 }])
  })
})

describe('comparePlannedVsActual', () => {
  it('meets a fixed cost with the expenses of the same kind, whatever its name', () => {
    const result = comparePlannedVsActual(
      [
        { concept: 'Asistente', category: 'salaries', amount_cents: 900000 },
        { concept: 'Local del centro', category: 'rent', amount_cents: 1200000 },
      ],
      [
        { category: 'Personal', subcategory: 'Nómina', amount_cents: 850000 },
        { category: 'Servicios', subcategory: 'Renta', amount_cents: 1200000 },
      ]
    )

    expect(result).toMatchObject({ total_planned_cents: 2100000, total_actual_cents: 2050000, total_variance_cents: -50000 })
    expect(result.category_breakdown).toMatchObject([
      { category: 'Nómina', planned_cents: 900000, actual_cents: 850000, variance_cents: -50000 },
      { category: 'Renta', planned_cents: 1200000, actual_cents: 1200000, variance_cents: 0, variance_pct: 0 },
    ])
    expect(result.category_breakdown[0].variance_pct).toBeCloseTo(-5.6, 1)
  })

  it('puts the same cost with the same name in one row', () => {
    const { category_breakdown: rows } = comparePlannedVsActual(
      [{ concept: 'Gas', category: 'utilities', amount_cents: 80000 }, { concept: 'Contador', category: 'other', amount_cents: 50000 }],
      [{ category: 'Servicios', subcategory: 'Gas', amount_cents: 80000 }, { category: 'Otros', subcategory: 'Contador', amount_cents: 50000 }]
    )
    expect(rows).toHaveLength(2)
    expect(rows.every(row => row.variance_cents === 0)).toBe(true)
  })

  it('does not split a cost because of capital letters or accents', () => {
    const { category_breakdown: rows } = comparePlannedVsActual(
      [{ concept: 'papeleria', category: 'other', amount_cents: 30000 }, { concept: 'Luz', category: 'utilities', amount_cents: 80000 }],
      [{ category: 'Administrativos', subcategory: 'Papelería', amount_cents: 30000 }, { category: 'servicios', amount_cents: 80000 }]
    )
    expect(rows).toEqual([
      expect.objectContaining({ category: 'papeleria', variance_cents: 0 }),
      expect.objectContaining({ category: 'Servicios', variance_cents: 0 }),
    ])
  })

  it('follows the link that the person made between an expense and its fixed cost', () => {
    const { category_breakdown: rows } = comparePlannedVsActual(
      [
        { id: 'fc-1', concept: 'Renta del local', category: 'rent', amount_cents: 1200000 },
        { id: 'fc-2', concept: 'Contador', category: 'other', amount_cents: 150000 },
      ],
      [
        { category: 'Administrativos', related_fixed_cost_id: 'fc-1', amount_cents: 1200000 },
        { category: 'Administrativos', subcategory: 'Contabilidad', related_fixed_cost_id: 'fc-2', amount_cents: 150000 },
        // The fixed cost was deleted
        { category: 'Marketing', subcategory: 'Publicidad', related_fixed_cost_id: 'gone', amount_cents: 90000 },
      ]
    )
    expect(rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ category: 'Renta', variance_cents: 0 }),
      expect.objectContaining({ category: 'Contador', variance_cents: 0 }),
      expect.objectContaining({ category: 'Marketing', planned_cents: 0, actual_cents: 90000 }),
    ]))
    expect(rows).toHaveLength(3)
  })

  it('believes the type of expense that the person chose before the names', () => {
    const { category_breakdown: rows } = comparePlannedVsActual(
      [{ concept: 'Local', category: 'rent', amount_cents: 1200000 }],
      [
        { category: 'Administrativos', expense_category: 'rent', amount_cents: 1200000 },
        { category: 'Servicios', subcategory: 'Local', expense_category: 'insurance', amount_cents: 30000 },
        // "Otro" is what the form has before anyone chooses
        { category: 'Servicios', subcategory: 'Luz', expense_category: 'other', amount_cents: 70000 },
      ]
    )
    expect(rows).toEqual([
      expect.objectContaining({ category: 'Servicios', actual_cents: 70000 }),
      expect.objectContaining({ category: 'Seguros', actual_cents: 30000 }),
      expect.objectContaining({ category: 'Renta', variance_cents: 0 }),
    ])
  })

  it('leaves out the equipment that was bought and what depends on the treatments', () => {
    const plan = [{ concept: 'Local', category: 'rent', amount_cents: 3375050 }]
    const rent = { category: 'Servicios', subcategory: 'Renta', amount_cents: 1850000 }
    const autoclave = { category: 'Equipos', subcategory: 'Dental', related_asset_id: 'autoclave', amount_cents: 4500000 }
    // Its chair was sold and deleted from the assets, and the money is still equipment that was bought
    const soldChair = { category: 'Equipos', subcategory: 'Dental', related_asset_id: null, bought_asset: true, amount_cents: 1200000 }
    const gloves = { category: 'Insumos', is_variable: true, amount_cents: 80000 }
    const imported = { category: 'Servicios', subcategory: 'Luz', is_variable: 'false', amount_cents: 70000 }

    const result = comparePlannedVsActual(plan, [rent, autoclave, soldChair, gloves, imported])
    expect(result.total_actual_cents).toBe(1920000)
    expect(result.category_breakdown.map(row => row.category).sort()).toEqual(['Renta', 'Servicios'])
  })

  it('leaves out the supplies that nobody marked, unless the plan has some or they are linked to a fixed cost', () => {
    const rent = { concept: 'Local', category: 'rent', amount_cents: 1850000 }
    const resin = { description: 'Resina', category: 'Insumos', amount_cents: 80000 }
    const linked = { ...resin, related_fixed_cost_id: 'box', amount_cents: 20000 }

    // Left in "Others", where only the concept says what it was
    const inOthers = { description: 'Insumos ', category: 'Otros', expense_category: 'other', amount_cents: 44000 }

    expect(comparePlannedVsActual([rent], [resin, linked, inOthers]).total_actual_cents).toBe(20000)
    expect(comparePlannedVsActual([rent, { concept: 'Insumos', amount_cents: 100000 }], [resin]).total_actual_cents).toBe(80000)
  })

  it('leaves out a lab or a specialist that nobody marked, but not a repair or what is linked to a fixed cost', () => {
    const counted = [
      { description: 'Laboratorio: dos coronas', category: 'Otros', amount_cents: 240000 },
      { description: 'Pago al especialista', category: 'Otros', amount_cents: 150000 },
      { description: 'Trabajos del mes', expense_category: 'lab_fees', amount_cents: 90000 },
      { description: 'Reparación del aire acondicionado', category: 'Otros', amount_cents: 80000 },
      { description: 'Laboratorio, cuota fija', category: 'Otros', related_fixed_cost_id: 'lab', amount_cents: 50000 },
      { description: 'Material de laboratorio', category: 'Otros', amount_cents: 30000 },
    ]
    expect(comparePlannedVsActual([], counted).total_actual_cents).toBe(160000)
  })

  it('believes the concept before the category, and keeps the words of the person', () => {
    expect(plannedCostCategory({ concept: 'Luz', category: 'other' })).toBe('Servicios')
    expect(plannedCostCategory({ concept: 'Renta QA', category: 'other' })).toBe('Renta')
    expect(plannedCostCategory({ concept: 'Cuota del colegio', category: 'education' })).toBe('Cuota del colegio')
    expect(plannedCostCategory({ concept: 'Contador', category: null })).toBe('Contador')
    // The social security of the staff is not an insurance policy
    expect(plannedCostCategory({ concept: 'Seguro Social', category: 'salaries' })).toBe('Nómina')
    expect(plannedCostCategory({ concept: 'IMSS', category: 'other' })).toBe('Nómina')
    expect(plannedCostCategory({ concept: 'Seguro del local', category: 'insurance' })).toBe('Seguros')
  })
})
