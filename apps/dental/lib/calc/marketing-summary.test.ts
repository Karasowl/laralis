import { describe, expect, it } from 'vitest'
import { summarizeMarketing } from './marketing-summary'

const categories = [
  { id: 'cat-mkt', name: 'marketing', parent_id: null },
  { id: 'cat-pub', name: 'publicidad', parent_id: 'cat-mkt' },
  { id: 'cat-ins', name: 'insumos', parent_id: null },
]
const treatment = (patient_id: string, treatment_date: string, price_cents: number, extra = {}) => ({
  patient_id,
  treatment_date,
  price_cents,
  amount_paid_cents: price_cents,
  status: 'completed',
  ...extra,
})
const base = {
  from: '2026-11-01',
  to: '2026-11-30',
  categories,
  expenses: [],
  treatments: [],
  leads: [],
  patients: [],
}

describe('marketing summary of a period', () => {
  it('adds every marketing expense of the period, subcategories included', () => {
    const summary = summarizeMarketing({
      ...base,
      expenses: [
        { expense_date: '2026-11-01', amount_cents: 300000, category_id: 'cat-mkt' },
        { expense_date: '2026-11-30', amount_cents: 150000, category_id: 'cat-pub' },
        { expense_date: '2026-11-15', amount_cents: 999999, category_id: 'cat-ins' },
        { expense_date: '2026-12-01', amount_cents: 999999, category_id: 'cat-mkt' },
      ],
    })
    expect(summary.marketingExpensesCents).toBe(450000)
  })

  it('measures the lifetime value with the whole history, not with the period', () => {
    const summary = summarizeMarketing({
      ...base,
      treatments: [
        treatment('p-1', '2025-03-10', 500000),
        treatment('p-1', '2026-11-10', 100000),
        treatment('p-2', '2026-01-10', 200000),
        treatment('p-3', '2026-11-12', 50000, { is_refunded: true }),
        treatment('p-4', '2026-11-13', 900000, { status: 'cancelled' }),
      ],
    })
    // 800,000 from three patients who were treated
    expect(summary.lifetimeRevenueCents).toBe(800000)
    expect(summary.lifetimePatients).toBe(3)
    expect(summary.newPatientsCount).toBe(1)
    expect(summary.totalRevenueCents).toBe(100000)
  })

  it('adds what each patient paid, without what they still owe', () => {
    const summary = summarizeMarketing({
      ...base,
      treatments: [
        treatment('p-1', '2025-03-10', 500000, { amount_paid_cents: 200000 }),
        treatment('p-2', '2026-11-10', 100000),
        treatment('p-3', '2026-11-11', 300000, { amount_paid_cents: 0, is_paid: false }),
      ],
    })
    expect(summary).toMatchObject({ lifetimeRevenueCents: 300000, lifetimePatients: 3 })
    // The price of November stays as it was
    expect(summary.totalRevenueCents).toBe(400000)
  })

  it('counts someone who wrote and came as a converted lead, with or without country code', () => {
    const summary = summarizeMarketing({
      ...base,
      patients: [{ id: 'p-1', phone: '55 1234 5678' }, { id: 'p-2', phone: '5599998888' }],
      treatments: [treatment('p-1', '2026-11-10', 100000)],
      leads: [
        { created_at: '2026-11-05T12:00:00.000Z', status: 'new', phone: '+525512345678' },
        // Registered, but has not come
        { created_at: '2026-11-05T12:00:00.000Z', status: 'new', phone: '+525599998888' },
        { created_at: '2026-11-05T12:00:00.000Z', status: 'new', phone: null },
      ],
    })
    expect(summary).toMatchObject({ totalLeads: 3, convertedLeads: 1 })
  })

  it('counts neither as new nor as converted who booked and never came', () => {
    const contact = { created_at: '2026-11-05T12:00:00.000Z', status: 'converted' }
    const summary = summarizeMarketing({
      ...base,
      expenses: [{ expense_date: '2026-11-01', amount_cents: 300000, category_id: 'cat-mkt' }],
      patients: [{ id: 'came' }, { id: 'missed-1' }, { id: 'missed-2' }],
      treatments: [
        treatment('came', '2026-11-10', 100000),
        treatment('missed-1', '2026-11-11', 100000, { status: 'scheduled', amount_paid_cents: 0 }),
        treatment('missed-2', '2026-11-12', 100000, { status: 'cancelled', amount_paid_cents: 0 }),
      ],
      leads: ['came', 'missed-1', 'missed-2'].map(converted_patient_id => ({ ...contact, converted_patient_id })),
    })
    // $3,000 of advertising brought one patient, not three
    expect(summary).toMatchObject({ newPatientsCount: 1, totalLeads: 3, convertedLeads: 1 })
  })

  it('keeps an old contact as it was marked when nobody wrote which patient it is', () => {
    const summary = summarizeMarketing({
      ...base,
      leads: [
        { created_at: '2026-11-05T12:00:00.000Z', status: 'converted' },
        { created_at: '2026-11-05T12:00:00.000Z', status: 'new' },
      ],
    })
    expect(summary).toMatchObject({ totalLeads: 2, convertedLeads: 1 })
  })

  it('does not count as a contact the patient who writes to confirm', () => {
    const summary = summarizeMarketing({
      ...base,
      patients: [{ id: 'p-1', phone: '5512345678' }, { id: 'p-2', phone: '5522223333' }],
      treatments: [treatment('p-1', '2026-10-10', 100000), treatment('p-2', '2026-11-05', 100000)],
      leads: [
        // Patient since October
        { created_at: '2026-11-05T12:00:00.000Z', status: 'new', phone: '+525512345678' },
        // Wrote and came the same day
        { created_at: '2026-11-05T14:00:00.000Z', status: 'new', phone: '+525522223333' },
        { created_at: '2026-11-06T12:00:00.000Z', status: 'new', phone: '+525599998888' },
      ],
    })
    expect(summary).toMatchObject({ totalLeads: 2, convertedLeads: 1, conversionRate: 50 })
  })

  it('keeps the leads of the last evening of the period', () => {
    const summary = summarizeMarketing({
      ...base,
      leads: [
        // 30 November, 20:00 in Mexico City
        { created_at: '2026-12-01T02:00:00.000Z', status: 'converted' },
        // 31 October, 20:00 in Mexico City
        { created_at: '2026-11-01T02:00:00.000Z', status: 'new' },
        { created_at: '2026-11-15T12:00:00.000Z', status: 'new', converted_patient_id: null },
      ],
    })
    expect(summary).toMatchObject({ totalLeads: 2, convertedLeads: 1, conversionSource: 'leads', conversionRate: 50 })
  })

  it('without leads compares the patients registered in the period with themselves', () => {
    const summary = summarizeMarketing({
      ...base,
      patients: [
        { id: 'p-1', created_at: '2026-11-05T12:00:00.000Z' },
        { id: 'p-2', created_at: '2026-11-06T12:00:00.000Z' },
        { id: 'old', created_at: '2024-01-05T12:00:00.000Z' },
      ],
      treatments: [treatment('p-1', '2026-11-20', 100000), treatment('old', '2026-11-21', 100000)],
    })
    // Two registered, one of them came. The old patient is not a conversion of this month.
    expect(summary).toMatchObject({ conversionSource: 'patients', conversionRate: 50 })
  })

  it('separates the income of campaign patients from the income of the clinic', () => {
    const summary = summarizeMarketing({
      ...base,
      patients: [
        { id: 'p-1', campaign_id: 'c-1', created_at: '2026-11-05T12:00:00.000Z' },
        { id: 'p-2', campaign_id: null, created_at: '2026-11-05T12:00:00.000Z' },
      ],
      treatments: [
        treatment('p-1', '2026-11-10', 100000, { amount_paid_cents: 40000 }),
        treatment('p-2', '2026-11-10', 700000),
      ],
    })
    expect(summary.campaignRevenueCents).toBe(40000)
  })
})
