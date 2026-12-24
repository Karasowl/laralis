import { describe, expect, it } from 'vitest'
import { buildServiceSlices } from './service-slices'

describe('buildServiceSlices', () => {
  it('has nothing to draw without income', () => {
    expect(buildServiceSlices([])).toEqual([])
    expect(buildServiceSlices([{ name: 'Limpieza', value: 0 }])).toEqual([])
  })

  it('gives the whole circle to a single service', () => {
    expect(buildServiceSlices([{ name: 'Limpieza', value: 80_000 }])).toEqual([
      { name: 'Limpieza', value: 80_000, percent: 100, services: 1, isOthers: false },
    ])
  })

  it('sorts by amount and leaves out what brought no income', () => {
    const slices = buildServiceSlices([
      { name: 'Resina', value: 30_000 },
      { name: 'Consulta', value: 0 },
      { name: 'Endodoncia', value: 90_000 },
    ])
    expect(slices.map((slice) => slice.name)).toEqual(['Endodoncia', 'Resina'])
    expect(slices[0].percent).toBe(75)
  })

  it('groups the small services when there are more than colors', () => {
    const data = Array.from({ length: 12 }, (_, index) => ({ name: `S${index}`, value: (12 - index) * 100 }))
    const slices = buildServiceSlices(data)
    expect(slices).toHaveLength(8)
    expect(slices[7]).toMatchObject({ isOthers: true, services: 5, value: 1_500 })
    expect(slices.reduce((sum, slice) => sum + slice.percent, 0)).toBeCloseTo(100)
  })
})
