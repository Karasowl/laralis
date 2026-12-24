import { describe, expect, it } from 'vitest'
import { findChanged, withSeen } from './changed-meanwhile'

describe('a long text that two people have open at once', () => {
  it('is found when it is neither what this one saw nor what they save', () => {
    const now = { notes: 'Alergia a la penicilina', phone: '7225550000' }

    expect(findChanged(now, [{ notes: '' }], { notes: 'Llega tarde' })).toEqual({ notes: 'Alergia a la penicilina' })
    expect(findChanged({ notes: null }, [{ notes: 'Alergia' }], { notes: 'Alergia al látex' })).toEqual({ notes: '' })
  })

  it.each([
    ['nobody touched it', 'Alergia', 'Alergia'],
    ['it was empty, however it is saved', null, ''],
    ['it only has other spaces at the ends', 'Alergia\n', 'Alergia'],
    ['it is already what they save, because the answer got lost', 'Llega tarde', 'Alergia'],
  ])('is not when %s', (_name, now, seen) => {
    expect(findChanged({ notes: now }, [{ notes: seen }], { notes: 'Llega tarde' })).toBeNull()
  })

  it('is found too when what they change was for another person', () => {
    const seen = [{ patient_id: 'ana', notes: '' }]

    expect(findChanged({ patient_id: 'luis', notes: '' }, seen, { notes: 'Llega tarde' })).toEqual({ patient_id: 'luis' })
    expect(findChanged({ patient_id: 'luis', notes: '' }, seen, { notes: 'Llega tarde', patient_id: 'luis' })).toBeNull()
  })

  it('is not when they do not say what they saw', () => {
    for (const seen of [undefined, null, 'Alergia', [], [null], [{}]]) {
      expect(findChanged({ notes: 'Otra' }, seen, { notes: 'Llega tarde' })).toBeNull()
    }
  })

  it('is not when it is one of the two that this same form may have saved', () => {
    const seen = [{ notes: 'Alergia' }, { notes: 'Alergia al yodo' }]

    expect(findChanged({ notes: 'Alergia al yodo' }, seen, { notes: 'Llega tarde' })).toBeNull()
    expect(findChanged({ notes: 'Alergia al látex' }, seen, { notes: 'Llega tarde' })).toEqual({ notes: 'Alergia al látex' })
  })
})

describe('what is sent', () => {
  it('says what the texts that change may have now, and nothing of the rest', () => {
    const opened = { phone: '1', notes: 'Alergia', diagnosis: 'Pulpitis' }
    const texts: (keyof typeof opened)[] = ['notes', 'diagnosis']

    expect(withSeen({ notes: 'Otra' }, [opened], texts)).toEqual({ notes: 'Otra', seen: [{ notes: 'Alergia' }] })
    expect(withSeen({ notes: 'Otra' }, [opened, { ...opened, notes: 'Mal' }], texts).seen).toEqual([{ notes: 'Alergia' }, { notes: 'Mal' }])
    expect(withSeen({ phone: '2' }, [opened], texts)).toEqual({ phone: '2' })
  })

  it('says whose it was with any change, and nothing when there is none', () => {
    const opened = { patient_id: 'ana', phone: '1', notes: 'Alergia' }

    expect(withSeen({ phone: '2' }, [opened], ['notes'], ['patient_id'])).toEqual({ phone: '2', seen: [{ patient_id: 'ana' }] })
    expect(withSeen({}, [opened], ['notes'], ['patient_id'])).toEqual({})
  })
})
