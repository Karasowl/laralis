import { describe, expect, it } from 'vitest'
import { getAge, readPatientFields } from './patient-fields'

const TODAY = '2026-12-23'
const update = (body: Record<string, unknown>) => readPatientFields(body, { today: TODAY, partial: true })
const create = (body: Record<string, unknown>) => readPatientFields(body, { today: TODAY })

describe('what a request writes on a patient', () => {
  it('saves an emptied field as empty and leaves alone what did not come', () => {
    expect(update({ phone: '', notes: '   ', birth_date: '' })).toEqual({
      fields: { phone: null, notes: null, birth_date: null },
    })
  })

  it('trims what it saves', () => {
    expect(update({ first_name: '  Ana ', email: ' ana@demo.test ' })).toEqual({
      fields: { first_name: 'Ana', email: 'ana@demo.test' },
    })
  })

  it('leaves one space between the words of a name pasted from a spreadsheet', () => {
    expect(update({ first_name: ' María  José\n', last_name: "Núñez\tO'Connor" })).toEqual({
      fields: { first_name: 'María José', last_name: "Núñez O'Connor" },
    })
  })

  it('never leaves a patient without a name', () => {
    expect(create({ first_name: 'Ana', last_name: '  ' })).toEqual({ problem: 'last_name' })
    expect(create({ last_name: 'Luz' })).toEqual({ problem: 'first_name' })
    expect(update({ first_name: '' })).toEqual({ problem: 'first_name' })
  })

  it('only takes real dates', () => {
    expect(update({ birth_date: 'hola' })).toEqual({ problem: 'birth_date' })
    expect(update({ birth_date: '1990-02-30' })).toEqual({ problem: 'birth_date' })
    expect(update({ birth_date: '0202-03-04' })).toEqual({ problem: 'birth_date' })
    expect(update({ first_visit_date: '2026-13-01' })).toEqual({ problem: 'first_visit_date' })
    expect(update({ birth_date: '1990-02-28T00:00:00.000Z' })).toEqual({ fields: { birth_date: '1990-02-28' } })
  })

  it('refuses a birth or a first visit that is still to come', () => {
    expect(update({ birth_date: '2026-12-24' })).toEqual({ problem: 'birth_date' })
    expect(update({ birth_date: TODAY })).toEqual({ fields: { birth_date: TODAY } })
    expect(update({ first_visit_date: '2027-01-15' })).toEqual({ problem: 'first_visit_date' })
    expect(update({ first_visit_date: TODAY })).toEqual({ fields: { first_visit_date: TODAY } })
    expect(update({ first_visit_date: '' })).toEqual({ fields: { first_visit_date: null } })
  })

  it('refuses an email or a gender that make no sense', () => {
    expect(update({ email: 'ana arroba demo' })).toEqual({ problem: 'email' })
    expect(update({ gender: 'x' })).toEqual({ problem: 'gender' })
    expect(update({ gender: '' })).toEqual({ fields: { gender: null } })
  })

  it('ignores fields that are not of the patient', () => {
    expect(update({ clinic_id: 'other', id: 'x', phone: '722' })).toEqual({ fields: { phone: '722' } })
  })
})

describe('age', () => {
  it('counts the birthday itself', () => {
    expect(getAge('1990-12-23', TODAY)).toBe(36)
    expect(getAge('1990-12-24', TODAY)).toBe(35)
    expect(getAge('2026-12-23', TODAY)).toBe(0)
  })

  it('is unknown without a real birth date', () => {
    for (const value of [null, undefined, '', 'hola', '2027-01-01']) expect(getAge(value, TODAY)).toBeNull()
  })
})
