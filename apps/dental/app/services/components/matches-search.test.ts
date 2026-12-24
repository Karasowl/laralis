import { describe, expect, it } from 'vitest'
import { matchesSearch } from './matches-search'

describe('matchesSearch', () => {
  it('finds a word with or without its accents and capital letters', () => {
    expect(matchesSearch('lidocaina', 'Anestesia lidocaína')).toBe(true)
    expect(matchesSearch('LIDOCAÍNA', 'anestesia lidocaina')).toBe(true)
    expect(matchesSearch('ninos', 'Limpieza para niños')).toBe(true)
  })

  it('finds words that are not together', () => {
    expect(matchesSearch('resina  simple ', 'Resina compuesta simple')).toBe(true)
    expect(matchesSearch('resina doble', 'Resina simple')).toBe(false)
  })

  it('looks in every text it receives', () => {
    expect(matchesSearch('preventiva', 'Limpieza', 'Preventiva')).toBe(true)
    expect(matchesSearch('limpieza preventiva', 'Limpieza', 'Preventiva')).toBe(true)
    expect(matchesSearch('algo', null, undefined)).toBe(false)
  })

  it('finds everything while nothing is typed', () => {
    expect(matchesSearch('', 'Resina')).toBe(true)
    expect(matchesSearch('   ', null)).toBe(true)
  })
})
