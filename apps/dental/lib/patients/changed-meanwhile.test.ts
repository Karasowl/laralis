import { describe, expect, it } from 'vitest'
import { findChanged, withSeen } from './changed-meanwhile'

describe('a long text that two people have open at once', () => {
  it('is found when it is neither what this one saw nor what they save', () => {
    const now = { notes: 'Alergia a la penicilina', phone: '7225550000' }

    expect(findChanged(now, { notes: '' }, { notes: 'Llega tarde' })).toEqual({ notes: 'Alergia a la penicilina' })
    expect(findChanged({ notes: null }, { notes: 'Alergia' }, { notes: 'Alergia al látex' })).toEqual({ notes: '' })
  })

  it.each([
    ['nobody touched it', 'Alergia', 'Alergia'],
    ['it was empty, however it is saved', null, ''],
    ['it only has other spaces at the ends', 'Alergia\n', 'Alergia'],
    ['it is already what they save, because the answer got lost', 'Llega tarde', 'Alergia'],
  ])('is not when %s', (_name, now, seen) => {
    expect(findChanged({ notes: now }, { notes: seen }, { notes: 'Llega tarde' })).toBeNull()
  })

  it('is not when they do not change it, or do not say what they saw', () => {
    expect(findChanged({ notes: 'Otra' }, { notes: 'Alergia' }, { phone: '7225550000' })).toBeNull()
    expect(findChanged({ notes: 'Otra' }, undefined, { notes: 'Llega tarde' })).toBeNull()
  })
})

describe('what is sent', () => {
  it('says what the texts that change had when the form was opened, and nothing of the rest', () => {
    const opened = { phone: '1', notes: 'Alergia', diagnosis: 'Pulpitis' }

    expect(withSeen({ notes: 'Otra' }, opened, ['notes', 'diagnosis'])).toEqual({ notes: 'Otra', seen: { notes: 'Alergia' } })
    expect(withSeen({ phone: '2' }, opened, ['notes', 'diagnosis'])).toEqual({ phone: '2' })
  })
})
