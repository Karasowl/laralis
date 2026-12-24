import { describe, expect, it } from 'vitest'
import { compareForSort, matchesSearch } from './utils'

describe('matchesSearch', () => {
  it('finds names with accents when they are typed without them', () => {
    expect(matchesSearch('José Muñoz', 'jose')).toBe(true)
    expect(matchesSearch('José Muñoz', 'munoz')).toBe(true)
    expect(matchesSearch('Jose Munoz', 'MUÑOZ')).toBe(true)
  })

  it('ignores spaces around the search and rejects other names', () => {
    expect(matchesSearch('Resina compuesta', '  resina ')).toBe(true)
    expect(matchesSearch('Resina compuesta', 'corona')).toBe(false)
    expect(matchesSearch(null, 'a')).toBe(false)
    expect(matchesSearch(null, '')).toBe(true)
  })
})

describe('matchesSearch with several words', () => {
  it('finds the name in any order', () => {
    expect(matchesSearch('José Hernández Muñoz', 'hernandez jose')).toBe(true)
    expect(matchesSearch('José Hernández Muñoz', 'jose  munoz')).toBe(true)
    expect(matchesSearch('José Hernández Muñoz', 'jose lopez')).toBe(false)
  })
})

describe('compareForSort', () => {
  const sort = (values: unknown[], direction: 'asc' | 'desc' = 'asc') =>
    [...values].sort((a, b) => compareForSort(a, b, direction))

  it('puts accents and capitals where a person expects them', () => {
    expect(sort(['Zoe', 'ángel', 'Beatriz', 'Ángela', 'ñandú', 'Nora', 'Oscar'])).toEqual([
      'ángel', 'Ángela', 'Beatriz', 'Nora', 'ñandú', 'Oscar', 'Zoe',
    ])
  })

  it('sorts numbers by value and numbers inside texts too', () => {
    expect(sort([100, 20, 3])).toEqual([3, 20, 100])
    expect(sort(['Consulta 10', 'Consulta 9'])).toEqual(['Consulta 9', 'Consulta 10'])
  })

  it('leaves empty values at the end in both directions', () => {
    expect(sort(['b', null, 'a', ''])).toEqual(['a', 'b', null, ''])
    expect(sort(['b', null, 'a', ''], 'desc')).toEqual(['b', 'a', null, ''])
  })
})
