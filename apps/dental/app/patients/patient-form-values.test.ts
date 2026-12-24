import { describe, expect, it } from 'vitest'
import { buildAcquisitionUpdate } from '@/lib/patients/acquisition'
import type { Patient } from '@/lib/types'
import { zPatientForm } from '@/lib/zod'
import {
  emptyPatientForm,
  errorsOfChanges,
  isMissingCampaign,
  needsLastName,
  patientFormSchema,
  patientToFormValues,
  toPatientChanges,
} from './patient-form-values'

const patient = (extra: Partial<Patient> = {}) =>
  ({ id: 'p1', first_name: 'Ana', last_name: 'Luz', phone: '7225550101', notes: 'Prefiere la tarde', ...extra }) as Patient

const opened = patientToFormValues(patient({ acquisition_type: 'campaign', campaign_id: 'c1' }))

describe('emptyPatientForm', () => {
  it('starts today, without inventing a birth date', () => {
    expect(emptyPatientForm('2026-12-23')).toMatchObject({ first_visit_date: '2026-12-23', birth_date: '' })
  })
})

describe('patientToFormValues', () => {
  it('leaves a date that cannot be read empty, so it does not stop the person from saving', () => {
    expect(patientToFormValues(patient({ birth_date: 'hola' })).birth_date).toBe('')
    expect(patientToFormValues(patient({ first_visit_date: '2026-03-04T00:00:00Z' })).first_visit_date).toBe('2026-03-04')
  })
})

describe('toPatientChanges', () => {
  it('sends an emptied field, which is how it is deleted', () => {
    expect(toPatientChanges({ ...opened, phone: '' }, [opened])).toEqual({ phone: '' })
  })

  it('sends nothing when nothing was touched', () => {
    expect(toPatientChanges({ ...opened, first_name: 'Ana ' }, [opened])).toEqual({})
  })

  it('sends the origin whole, because its parts depend on each other', () => {
    expect(toPatientChanges({ ...opened, acquisition_type: 'organic', campaign_id: '', platform_id: 'fb' }, [opened])).toEqual({
      acquisition_type: 'organic',
      campaign_id: '',
      referred_by_patient_id: '',
      platform_id: 'fb',
    })
  })
})

describe('taking away an origin that was recorded by mistake', () => {
  const withoutOrigin = { ...opened, acquisition_type: '' as const, campaign_id: '' }

  it('says it, because an empty text is what a field that nobody touched brings', () => {
    expect(buildAcquisitionUpdate(toPatientChanges(withoutOrigin, [opened]))).toEqual({
      acquisition_type: null,
      campaign_id: null,
      referred_by_patient_id: null,
      platform_id: null,
    })
  })

  it('does not mention the origin of a patient that never had one', () => {
    expect(toPatientChanges({ ...withoutOrigin, phone: '' }, [withoutOrigin])).toEqual({ phone: '' })
  })
})

describe('after a change whose answer got lost', () => {
  const sent = { ...opened, phone: '7220000000', notes: 'Llega tarde', acquisition_type: 'organic' as const, campaign_id: '' }

  it('puts back what was there, because the wrong one may be saved', () => {
    expect(toPatientChanges(opened, [opened, sent])).toEqual({
      phone: opened.phone,
      notes: opened.notes,
      acquisition_type: 'campaign', campaign_id: 'c1', platform_id: '', referred_by_patient_id: '',
      seen: [{ notes: opened.notes }, { notes: 'Llega tarde' }],
    })
  })

  it('sends it again just as it was, because it may not be saved', () => {
    expect(toPatientChanges(sent, [opened, sent])).toMatchObject({ phone: '7220000000', notes: 'Llega tarde', acquisition_type: 'organic' })
  })
})

describe('isMissingCampaign', () => {
  const withoutCampaign = { ...opened, campaign_id: '' }

  it('asks for the campaign of a patient who came from one', () => {
    expect(isMissingCampaign(withoutCampaign, [emptyPatientForm('2026-12-23')])).toBe(true)
    expect(isMissingCampaign(opened, [emptyPatientForm('2026-12-23')])).toBe(false)
  })

  it('does not stop the edition of a patient that was already saved without it', () => {
    expect(isMissingCampaign({ ...withoutCampaign, phone: '' }, [withoutCampaign])).toBe(false)
  })
})

describe('needsLastName', () => {
  it('does not ask for the one that a saved patient never had', () => {
    for (const last_name of [' ', '', null]) expect(needsLastName({ ...patient(), last_name } as Patient)).toBe(false)
    expect(needsLastName(patient())).toBe(true)
    expect(needsLastName()).toBe(true)
  })
})

describe('errorsOfChanges', () => {
  // Saved before these rules: born in the future, and with an email that is not one
  const old = patientToFormValues(patient({ birth_date: '2085-03-10', email: 'ana@' }))
  const errorsAfter = (changes: Partial<typeof old>, maybeSaved = [old]) => {
    const values = { ...old, ...changes }
    const errors = patientFormSchema(patient()).safeParse(values).error?.flatten().fieldErrors ?? {}
    return Object.keys(errorsOfChanges(errors, values, maybeSaved))
  }

  it('does not refuse another phone for what was already wrong', () => {
    expect(errorsAfter({ phone: '7225550102' })).toEqual([])
    // Like the rest of the form, a space more is not a change
    expect(errorsAfter({ email: 'ana@ ' })).toEqual([])
  })

  it('refuses what the person writes wrong, and only that', () => {
    expect(errorsAfter({ birth_date: '2086-03-10' })).toEqual(['birth_date'])
    expect(errorsAfter({ last_name: ' ' })).toEqual(['last_name'])
  })

  it('refuses what was wrong when it has to be sent again, because an answer got lost', () => {
    expect(errorsAfter({}, [old, { ...old, birth_date: '1985-03-10' }])).toEqual(['birth_date'])
  })
})

describe('zPatientForm', () => {
  const problems = (changes: object) => {
    const result = zPatientForm.safeParse({ ...opened, ...changes })
    return result.success ? [] : result.error.issues.map((issue) => issue.message)
  }

  it('accepts a patient with only a name', () => {
    expect(problems({ ...emptyPatientForm('2026-12-23'), first_name: 'Ana', last_name: 'Luz' })).toEqual([])
  })

  it('explains what is wrong with words the screen can translate', () => {
    expect(problems({ first_name: '  ' })).toEqual(['patients.errors.first_name_required'])
    expect(problems({ last_name: '' })).toEqual(['patients.errors.last_name_required'])
    expect(problems({ email: 'ana@' })).toEqual(['patients.errors.email_invalid'])
    expect(problems({ birth_date: '0202-05-01' })).toEqual(['patients.errors.birth_date_invalid'])
    expect(problems({ birth_date: '2999-01-01' })).toEqual(['patients.errors.birth_date_invalid'])
    expect(problems({ first_visit_date: '20266-01-01' })).toEqual(['patients.errors.first_visit_date_invalid'])
  })
})
