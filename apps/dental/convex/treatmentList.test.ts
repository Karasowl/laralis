import { describe, expect, it } from 'vitest'
import { createTreatmentListPage, summarizeTreatments } from './treatmentList'

function treatment(index: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `treatment-${index}`,
    patient_id: `patient-${index % 3}`,
    service_id: `service-${index % 2}`,
    treatment_date: `2026-08-${String((index % 28) + 1).padStart(2, '0')}`,
    treatment_time: '10:00',
    status: 'completed',
    price_cents: 10000,
    amount_paid_cents: 10000,
    pending_balance_cents: 0,
    variable_cost_cents: 1000,
    fixed_cost_per_minute_cents: 100,
    duration_minutes: 30,
    ...overrides,
  }
}

describe('createTreatmentListPage', () => {
  it('returns one bounded page while keeping summaries over the full result', () => {
    const rows = Array.from({ length: 120 }, (_, index) => treatment(index + 1))
    const result = createTreatmentListPage({
      rows,
      filters: { today: '2026-08-12' },
      page: 1,
      pageSize: 50,
    })

    expect(result.data).toHaveLength(50)
    expect(result.pagination).toMatchObject({ page: 1, pageSize: 50, total: 120, pageCount: 3 })
    expect(result.filteredSummary.totalTreatments).toBe(120)
    expect(result.filteredSummary.totalRevenue).toBe(1_200_000)
    expect(result.overallSummary.totalTreatments).toBe(120)
  })

  it('applies combined filters before pagination and summary calculation', () => {
    const rows = [
      treatment(1, {
        patient_id: 'patient-match',
        service_id: 'service-match',
        treatment_date: '2026-08-20',
        status: 'scheduled',
        price_cents: 25000,
        amount_paid_cents: 5000,
        pending_balance_cents: 20000,
        notes: 'orthodontic follow-up',
      }),
      treatment(2, { treatment_date: '2026-07-10', status: 'completed' }),
      treatment(3, { treatment_date: '2026-08-21', status: 'cancelled' }),
    ]
    const result = createTreatmentListPage({
      rows,
      filters: {
        today: '2026-08-12',
        dateFrom: '2026-08-01',
        statuses: ['pending'],
        serviceIds: ['service-match'],
        priceFrom: 20000,
        hasBalance: true,
        typeFilter: 'appointments',
        search: 'orthodontic',
      },
      page: 0,
      pageSize: 50,
    })

    expect(result.data.map((row) => row.id)).toEqual(['treatment-1'])
    expect(result.data[0].status).toBe('pending')
    expect(result.filteredSummary.totalTreatments).toBe(1)
    expect(result.filteredSummary).toMatchObject({ treatmentsWithBalance: 0, pendingBalanceCents: 0, bookedBalanceCents: 20000 })
    expect(result.overallSummary.totalTreatments).toBe(2)
  })

  // Luis owes 300.00 of a cleaning that was done, and has an appointment of 2,000.00
  const cleaning = treatment(1, { treatment_date: '2026-08-01', pending_balance_cents: 30000 })
  const appointment = treatment(2, { treatment_date: '2026-08-20', status: 'scheduled', pending_balance_cents: 200000 })
  const notOwed = [
    treatment(3, { status: 'cancelled', pending_balance_cents: 50000 }),
    treatment(4, { status: 'no_show', pending_balance_cents: 50000 }),
    treatment(5, { is_refunded: true, pending_balance_cents: 50000 }),
  ]

  it('counts as owed only what is already done, and the appointments apart', () => {
    const { overallSummary } = createTreatmentListPage({
      rows: [cleaning, appointment, ...notOwed], filters: { today: '2026-08-12' }, page: 0, pageSize: 50,
    })

    expect(overallSummary).toMatchObject({ treatmentsWithBalance: 1, pendingBalanceCents: 30000, bookedBalanceCents: 200000 })
  })

  it.each([
    ['all', ['treatment-1']],
    ['treatments', ['treatment-1']],
    ['appointments', ['treatment-2']],
  ] as const)('filters by what has something to charge in the tab "%s"', (typeFilter, found) => {
    const { data } = createTreatmentListPage({
      rows: [cleaning, appointment, ...notOwed], filters: { today: '2026-08-12', hasBalance: true, typeFilter }, page: 0, pageSize: 50,
    })

    expect(data.map(({ id }) => id)).toEqual(found)
  })

  it('counts the appointments whose day passed and that are still open, whatever the filters are', () => {
    const rows = [
      treatment(1, { status: 'pending', treatment_date: '2026-08-11' }),
      treatment(2, { status: 'scheduled', treatment_date: '2025-01-05' }),
      treatment(3, { status: 'pending', treatment_date: '2026-08-12' }),
      treatment(4, { status: 'pending', treatment_date: '2026-08-13' }),
      treatment(5, { status: 'cancelled', treatment_date: '2026-08-01' }),
      treatment(6, { status: 'completed', treatment_date: '2026-08-01' }),
      treatment(7, { status: 'pending', is_refunded: true, treatment_date: '2026-08-01' }),
    ]
    const { overallSummary } = createTreatmentListPage({
      rows, filters: { today: '2026-08-12', statuses: ['completed'] }, page: 0, pageSize: 50,
    })

    expect(overallSummary.openPastAppointments).toBe(2)
    // Without the day of the clinic there is nothing to compare with, and a zero would say that all is closed
    expect(summarizeTreatments(rows).openPastAppointments).toBeUndefined()
  })

  describe('the order', () => {
    const booked = (id: string, treatment_date: string, treatment_time: string | null) =>
      treatment(1, { id, status: 'scheduled', treatment_date, treatment_time })
    const agenda = [
      booked('in three months', '2026-11-12', '09:00'),
      booked('tomorrow late', '2026-08-13', '17:30'),
      booked('today', '2026-08-12', '09:00'),
      booked('tomorrow early', '2026-08-13', '09:00'),
      treatment(1, { id: 'yesterday', treatment_date: '2026-08-11' }),
    ]
    const listed = (typeFilter: 'all' | 'appointments', page = 0) => createTreatmentListPage({
      rows: agenda, filters: { today: '2026-08-12', typeFilter }, page, pageSize: 2,
    }).data.map(({ id }) => id)

    it('starts the appointments with the next one, page after page', () => {
      expect([listed('appointments'), listed('appointments', 1)]).toEqual([
        ['today', 'tomorrow early'], ['tomorrow late', 'in three months'],
      ])
    })

    it('starts the others with the newest', () => {
      expect([listed('all'), listed('all', 1), listed('all', 2)]).toEqual([
        ['in three months', 'tomorrow late'], ['tomorrow early', 'today'], ['yesterday'],
      ])
    })
  })

  it('matches patient and service names supplied by the indexed relation lookup', () => {
    const rows = [
      treatment(1, { patient_id: 'patient-match' }),
      treatment(2, { service_id: 'service-match' }),
      treatment(3),
    ]
    const result = createTreatmentListPage({
      rows,
      filters: {
        today: '2026-08-12',
        search: 'lara',
        matchingPatientIds: ['patient-match'],
        matchingServiceIds: ['service-match'],
      },
      page: 0,
      pageSize: 50,
    })

    expect(result.data.map((row) => row.id).sort()).toEqual(['treatment-1', 'treatment-2'])
  })

  it('finds names and notes typed without accents or capital letters', () => {
    const rows = [
      treatment(1, { patient: { first_name: 'María José', last_name: 'Núñez' } }),
      treatment(2, { service: { name: 'Extracción de tercer molar' } }),
      treatment(3, { notes: 'Pidió ANESTÉSICO sin adrenalina' }),
      treatment(4),
    ]
    const find = (search: string) =>
      createTreatmentListPage({ rows, filters: { today: '2026-08-12', search }, page: 0, pageSize: 50 })
        .data.map((row) => row.id)

    expect(find('maria jose nunez')).toEqual(['treatment-1'])
    expect(find('MARÍA')).toEqual(['treatment-1'])
    expect(find('extraccion')).toEqual(['treatment-2'])
    expect(find('anestesico')).toEqual(['treatment-3'])
  })

  it('finds a patient by the last name first, or whose name was pasted with spaces to spare', () => {
    const rows = [
      treatment(1, { patient: { first_name: 'María  José', last_name: "Núñez\tO'Connor" } }),
      treatment(2, { patient: { first_name: 'María', last_name: 'Muñoz' } }),
    ]
    const find = (search: string) =>
      createTreatmentListPage({ rows, filters: { today: '2026-08-12', search }, page: 0, pageSize: 50 })
        .data.map((row) => row.id)

    expect(find("nunez o'connor")).toEqual(['treatment-1'])
    expect(find('núñez maría josé')).toEqual(['treatment-1'])
    expect(find('muñoz  maria')).toEqual(['treatment-2'])
    expect(find('maria perez')).toEqual([])
  })
})
