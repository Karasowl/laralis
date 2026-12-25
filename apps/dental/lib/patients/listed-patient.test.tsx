import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PatientDetails } from '@/app/patients/components/PatientDetails'
import { usePatientColumns } from '@/app/patients/components/patient-columns'
import { filterPatients, readListState } from '@/app/patients/list-query'
import { patientToFormValues } from '@/app/patients/patient-form-values'
import type { ListedPatient } from '@/hooks/use-patients'
import { toListedPatient } from './listed-patient'

vi.mock('@/lib/patients/use-patient-credit', () => ({ usePatientCredit: () => ({ movements: [], balanceCents: 0 }) }))
vi.mock('@/lib/patients/use-allowed', () => ({ useAllowed: () => () => true }))

/** As the server puts it together, with everything that a patient can have */
const patient = {
  id: 'p1', clinic_id: 'a', first_name: 'María', last_name: 'Núñez', email: 'maria@demo.test', phone: '7225550101',
  birth_date: '1990-05-04', first_visit_date: '2026-06-01', acquisition_date: '2026-06-01', gender: 'female',
  address: 'Calle 5', city: 'Toluca', postal_code: '50000', notes: 'Alergia a la penicilina', active: true,
  acquisition_type: null, campaign_id: null, platform_id: null, referred_by_patient_id: null, source_id: 's1',
  source: { id: 's1', clinic_id: 'a', name: 'facebook', color: '#1877f2', is_system: true },
  campaign: null, platform: null, referred_by: null,
  created_at: '2026-06-01T18:00:00Z', updated_at: '2026-06-02T18:00:00Z',
}
const campaign = { id: 'c1', clinic_id: 'a', name: 'Primavera', platform_id: 'f1', budget_cents: 500000, notes: 'Folletos' }
const platform = { id: 'f1', name: 'facebook', display_name: 'Facebook', entity_type: 'marketing_platform', is_system: true }
const activity = { treatments: 3, visits: 2, spent_cents: 90000, paid_cents: 60000, balance_cents: 30000, booked_cents: 200000 }

const patients = {
  'from a campaign': { ...patient, acquisition_type: 'campaign', campaign_id: 'c1', campaign },
  'from a platform': { ...patient, acquisition_type: 'organic', platform_id: 'f1', platform },
  'sent by another one': {
    ...patient, acquisition_type: 'referral', referred_by_patient_id: 'p2',
    referred_by: { id: 'p2', first_name: 'Ana', last_name: 'Luz' },
  },
  'with only a name': { id: 'p1', clinic_id: 'a', first_name: 'Eva', source: null, campaign: null, platform: null, referred_by: null },
}

const withActivity = (row: object) => ({ ...row, activity }) as unknown as ListedPatient

/** Everything that the screen says of a patient: the table, the cards of the phone and the details */
function Screen({ patient: shown }: { patient: ListedPatient }) {
  const { columns, mobileColumns } = usePatientColumns({ onView: vi.fn() })
  return (
    <>
      {[...columns, ...mobileColumns].map(({ render: draw }, index) => <div key={index}>{draw?.(undefined, shown, 0)}</div>)}
      <PatientDetails patient={shown} />
    </>
  )
}

describe.each(Object.entries(patients))('a patient of the list, %s', (_name, whole) => {
  const listed = toListedPatient(whole)

  it('looks the same as with the whole record', () => {
    const { container, rerender } = render(<Screen patient={withActivity(whole)} />)
    const before = container.innerHTML
    rerender(<Screen patient={withActivity(listed)} />)
    expect(container.innerHTML).toBe(before)
  })

  it('opens in the form with everything that can be edited', () => {
    expect(patientToFormValues(withActivity(listed))).toEqual(patientToFormValues(withActivity(whole)))
  })

  it.each(['search=nunez+maria', 'search=722+555', 'origin=campaign', 'origin=organic', 'origin=not_recorded', 'sex=female', 'age=31-45', 'from=2026-06-01', 'debt=1'])(
    'is found or not by %s as before', (query) => {
      const find = (row: object) => filterPatients([withActivity(row)], readListState(query), '2026-12-24').length
      expect(find(listed)).toBe(find(whole))
    })
})

it('does not bring the record of the source and of the campaign in every row', () => {
  const listed = toListedPatient(patients['from a campaign'])
  expect(listed.campaign).toEqual({ id: 'c1', name: 'Primavera' })
  for (const field of ['source', 'source_id', 'clinic_id', 'created_at', 'updated_at']) expect(listed).not.toHaveProperty(field)
})
