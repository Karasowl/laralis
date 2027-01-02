import { describe, expect, it } from 'vitest'
import { buildLosses, buildServiceSlices, familyAmounts } from './service-slices'

describe('buildServiceSlices', () => {
  it('has nothing to draw without income', () => {
    expect(buildServiceSlices([])).toEqual([])
    expect(buildServiceSlices([{ name: 'Limpieza', value: 0 }])).toEqual([])
  })

  it('gives the whole circle to a single service', () => {
    expect(buildServiceSlices([{ name: 'Limpieza', value: 80_000 }])).toEqual([
      { id: 'Limpieza|0', name: 'Limpieza', value: 80_000, share: 100, services: 1, isOthers: false, color: 0 },
    ])
  })

  it('sorts by amount and leaves out what brought no income', () => {
    const slices = buildServiceSlices([
      { name: 'Resina', value: 30_000 },
      { name: 'Consulta', value: 0 },
      { name: 'Endodoncia', value: 90_000 },
    ])
    expect(slices.map((slice) => slice.name)).toEqual(['Endodoncia', 'Resina'])
    expect(slices[0].share).toBe(75)
  })

  it('groups the small services when there are more than colors', () => {
    const data = Array.from({ length: 12 }, (_, index) => ({ name: `S${index}`, value: (12 - index) * 100 }))
    const slices = buildServiceSlices(data)
    expect(slices).toHaveLength(8)
    expect(slices[7]).toMatchObject({ isOthers: true, services: 5, value: 1_500 })
    expect(slices.reduce((sum, slice) => sum + slice.share, 0)).toBeCloseTo(100)
  })
})

describe('colors of the slices', () => {
  const collected = [
    { name: 'Endodoncia', value: 90_000 },
    { name: 'Resina', value: 30_000 },
    { name: 'Limpieza', value: 20_000 },
  ]
  const colors = (slices: { name: string; color: number }[]) => Object.fromEntries(slices.map(({ name, color }) => [name, color]))

  it('stay with each service when the card compares something else', () => {
    const count = [{ name: 'Limpieza', value: 14 }, { name: 'Resina', value: 12 }, { name: 'Endodoncia', value: 5 }]

    expect(colors(buildServiceSlices(collected))).toEqual({ Endodoncia: 0, Resina: 1, Limpieza: 2 })
    expect(colors(buildServiceSlices(count, collected))).toEqual({ Limpieza: 2, Resina: 1, Endodoncia: 0 })
  })

  it('are never repeated, not even for a service that collected nothing or for a repeated name', () => {
    const count = [{ name: 'Consulta', value: 20 }, { name: 'Resina', value: 12 }, { name: 'Resina', value: 3 }]

    expect(buildServiceSlices(count, collected).map((slice) => slice.color)).toEqual([0, 1, 2])
  })

  it('leave the last one for the group of small services', () => {
    const many = Array.from({ length: 12 }, (_, index) => ({ name: `S${index}`, value: (12 - index) * 100 }))
    const reversed = many.map((item, index) => ({ ...item, value: index + 1 }))
    const slices = buildServiceSlices(reversed, many)

    expect(slices[7]).toMatchObject({ isOthers: true, color: 7 })
    expect(new Set(slices.map((slice) => slice.color)).size).toBe(8)
  })
})

describe('buildLosses', () => {
  it('lists what left nothing, the biggest loss first', () => {
    const losses = buildLosses([
      { name: 'Resina', value: 30_000 },
      { name: 'Consulta', value: 0 },
      { name: 'Limpieza', value: -12_500 },
    ])
    expect(losses.map((item) => item.name)).toEqual(['Limpieza', 'Consulta'])
  })

  it('adds up the small ones when there are many', () => {
    const losses = buildLosses(Array.from({ length: 8 }, (_, index) => ({ name: `S${index}`, value: -100 * (8 - index) })))
    expect(losses).toHaveLength(5)
    expect(losses[4]).toEqual({ name: '', value: -1_000, services: 4 })
  })
})


it('combines signed results before clipping the chart and keeps unrelated services apart', () => {
  const data = [
    { name: 'Original', family_name: 'Resina', value: -20_000 },
    { name: 'Resina 1', family_name: ' RESINA ', value: 30_000 },
    { name: 'Resina 2', family_name: 'Resina', value: 25_000 },
    { name: 'Resina 3', family_name: 'Resina', value: 15_000 },
    { name: 'Consulta', value: 5_000 },
    { name: 'Consulta', value: 7_000 },
  ]
  expect(familyAmounts(data)).toEqual([
    { name: 'Resina', value: 50_000 }, { name: 'Consulta', value: 5_000 }, { name: 'Consulta', value: 7_000 },
  ])
  expect(data[0].value).toBe(-20_000)
})
