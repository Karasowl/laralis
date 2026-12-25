import { describe, expect, it } from 'vitest'
import type { Prescription } from '@/lib/types'
import {
  emptyMedication,
  emptyPrescriptionForm,
  prescriptionFormSchema,
  prescriptionToFormValues,
  toUpdatePayload,
  type PrescriptionFormData,
} from './prescription-form-values'

const medication = (changes: object = {}) => ({
  ...emptyMedication(),
  medication_name: 'Amoxicilina',
  dosage: '1 cápsula',
  frequency: 'Cada 8 horas',
  ...changes,
})

const filled = (changes: Partial<PrescriptionFormData> = {}): PrescriptionFormData => ({
  ...emptyPrescriptionForm('2026-12-23'),
  patient_id: 'patient-1',
  prescriber_name: 'Dra. Inventada',
  items: [medication()],
  ...changes,
})

const errorsOf = (values: PrescriptionFormData, day?: string) => {
  const result = prescriptionFormSchema(day).safeParse(values)
  return result.success ? {} : Object.fromEntries(result.error.issues.map((issue) => [issue.path.join('.'), issue.message]))
}

const saved = {
  id: 'rx-1',
  clinic_id: 'clinic-1',
  patient_id: 'patient-1',
  prescription_number: '2026-00012',
  prescription_date: '2026-12-01',
  prescriber_name: 'Dra. Inventada',
  prescriber_license: null,
  prescriber_specialty: 'Odontología',
  diagnosis: 'Pulpitis',
  status: 'active',
  valid_until: null,
  notes: 'Avisar si hay fiebre',
  pharmacy_notes: null,
  items: [
    { id: 'i2', prescription_id: 'rx-1', medication_id: null, medication_name: 'Ibuprofeno', dosage: '1', frequency: 'Cada 6 horas', sort_order: 1 },
    { id: 'i1', prescription_id: 'rx-1', medication_id: 'med-1', medication_name: 'Amoxicilina', medication_strength: '500 mg', dosage: '1 cápsula', frequency: 'Cada 8 horas', sort_order: 0 },
  ],
} as unknown as Prescription

describe('prescriptionFormSchema', () => {
  it('accepts a prescription with only what is needed', () => {
    expect(errorsOf(filled())).toEqual({})
  })

  it('says what is missing with texts of the app, also when only spaces were written', () => {
    expect(errorsOf({ ...emptyPrescriptionForm(''), prescriber_name: '   ' })).toEqual({
      patient_id: 'prescriptions.errors.patient_required',
      prescription_date: 'prescriptions.errors.date_invalid',
      prescriber_name: 'prescriptions.errors.prescriber_required',
      'items.0.medication_name': 'prescriptions.errors.medication_name_required',
      'items.0.dosage': 'prescriptions.errors.dosage_required',
      'items.0.frequency': 'prescriptions.errors.frequency_required',
    })
  })

  it('does not let a prescription end before it starts', () => {
    expect(errorsOf(filled({ valid_until: '2026-12-22' }))).toEqual({
      valid_until: 'prescriptions.errors.valid_until_before_date',
    })
    expect(errorsOf(filled({ valid_until: '2026-12-23' }))).toEqual({})
    expect(errorsOf(filled({ valid_until: '2027-01-02' }))).toEqual({})
  })

  it('is of today or before, unless it was already saved ahead', () => {
    const ahead = filled({ prescription_date: '2085-03-10' })
    const isAhead = { prescription_date: 'prescriptions.errors.date_in_future' }
    expect(errorsOf(ahead)).toEqual(isAhead)
    expect(errorsOf(ahead, '2085-03-11')).toEqual(isAhead)
    expect(errorsOf(ahead, '2085-03-10')).toEqual({})
    expect(errorsOf(filled({ prescription_date: '2020-01-31' }))).toEqual({})
  })

  it('says it before the server does when a text does not fit', () => {
    expect(errorsOf(filled({ items: [medication({ dosage: 'x'.repeat(101) })] }))).toEqual({
      'items.0.dosage': 'prescriptions.errors.too_long',
    })
    expect(errorsOf(filled({ items: [medication({ dosage: 'x'.repeat(100), quantity: 'x'.repeat(101) })] }))).toEqual({})
  })
})

describe('prescriptionToFormValues', () => {
  it('opens with what is saved, the medications in their order and nothing as "null"', () => {
    const values = prescriptionToFormValues(saved)

    expect(values.items.map((item) => item.medication_name)).toEqual(['Amoxicilina', 'Ibuprofeno'])
    expect(values.prescriber_license).toBe('')
    expect(values.valid_until).toBe('')
    expect(values.items[1].medication_strength).toBe('')
    expect(errorsOf(values)).toEqual({})
  })

  it('leaves one medication to write when none is saved', () => {
    expect(prescriptionToFormValues({ ...saved, items: [] }).items).toEqual([emptyMedication()])
    expect(prescriptionToFormValues({ ...saved, items: undefined }).items).toHaveLength(1)
  })
})

describe('toUpdatePayload', () => {
  const opened = prescriptionToFormValues(saved)

  it('sends nothing when nothing changed', () => {
    expect(toUpdatePayload(prescriptionFormSchema().parse(opened), [opened])).toEqual({})
  })

  it('sends only what changed, and a blank for what was emptied', () => {
    expect(toUpdatePayload({ ...opened, diagnosis: 'Gingivitis', notes: '' }, [opened])).toEqual({
      diagnosis: 'Gingivitis',
      notes: '',
      seen: [{ patient_id: opened.patient_id, diagnosis: opened.diagnosis, notes: opened.notes }],
    })
  })

  it('puts back the dose that was there when the answer to the wrong one got lost', () => {
    const wrong = { ...opened, items: [{ ...opened.items[0], dosage: '8 mg' }, opened.items[1]] }

    expect(toUpdatePayload(opened, [opened, wrong])).toEqual({
      items: opened.items,
      seen: [opened, wrong].map(({ patient_id, items }) => ({ patient_id, items })),
    })
    expect(toUpdatePayload(wrong, [opened, wrong]).items).toEqual(wrong.items)
  })

  it('sends the whole list when one medication is removed', () => {
    const [amoxicillin, ibuprofen] = opened.items
    const added = medication({ medication_name: 'Paracetamol' })

    expect(toUpdatePayload({ ...opened, items: [amoxicillin, added, ibuprofen] }, [opened]).items).toHaveLength(3)
    expect(toUpdatePayload({ ...opened, items: [ibuprofen] }, [opened])).toEqual({
      items: [ibuprofen], seen: [{ patient_id: opened.patient_id, items: opened.items }],
    })
  })

  it('keeps the link to the catalog until the medication is another one', () => {
    const changed = (changes: object) =>
      toUpdatePayload({ ...opened, items: [{ ...opened.items[0], ...changes }, opened.items[1]] }, [opened]).items?.[0]

    expect(changed({ dosage: '2 cápsulas' })?.medication_id).toBe('med-1')
    expect(changed({ medication_name: 'Clindamicina' })?.medication_id).toBeNull()
  })

  it('sends the right patient when another one was chosen by mistake', () => {
    expect(toUpdatePayload({ ...opened, patient_id: 'patient-2' }, [opened])).toEqual({
      patient_id: 'patient-2', seen: [{ patient_id: opened.patient_id }],
    })
  })
})
