import { describe, expect, it } from 'vitest'
import type { CategoryRow } from '@/hooks/use-categories'
import { categoryLabel, categoryOptions, defaultCategory } from './supply-categories'

const shared = (name: string, display_name: string): CategoryRow =>
  ({ id: name, clinic_id: null, is_system: true, name, display_name })
const own = (name: string, display_name: string): CategoryRow =>
  ({ id: name, clinic_id: 'c1', is_system: false, name, display_name })

const rows = [shared('insumo', 'Insumo Médico'), shared('otros', 'Otros'), own('resinas_finas', 'Resinas finas')]
const spanish = (key: string) => ({ insumo: 'Insumo Médico', otros: 'Otros' })[key]
const english = (key: string) => ({ insumo: 'Supply', otros: 'Other' })[key]

describe('categoryLabel', () => {
  it('reads the same for the key and for the name of a category', () => {
    expect(categoryLabel('insumo', rows, spanish)).toBe('Insumo Médico')
    expect(categoryLabel('Insumo Médico', rows, spanish)).toBe('Insumo Médico')
    expect(categoryLabel('resinas_finas', rows, spanish)).toBe('Resinas finas')
  })

  it('translates the ones that come with Laralis and leaves the ones of the clinic as they were written', () => {
    expect(categoryLabel('Insumo Médico', rows, english)).toBe('Supply')
    expect(categoryLabel('Resinas finas', rows, english)).toBe('Resinas finas')
  })

  it('shows what is stored when the category is gone or not loaded yet', () => {
    expect(categoryLabel('qa', rows, spanish)).toBe('qa')
    expect(categoryLabel('insumo', [], spanish)).toBe('Insumo Médico')
  })
})

describe('categoryOptions', () => {
  it('keeps the stored value as the option of its category, so saving something else does not change it', () => {
    expect(categoryOptions('insumo', rows, spanish)).toEqual([
      { value: 'insumo', label: 'Insumo Médico' },
      { value: 'Otros', label: 'Otros' },
      { value: 'Resinas finas', label: 'Resinas finas' },
    ])
    expect(categoryOptions('Insumo Médico', rows, spanish)[0]).toEqual({ value: 'Insumo Médico', label: 'Insumo Médico' })
  })

  it('offers the stored category even when it no longer exists', () => {
    expect(categoryOptions('qa', rows, spanish)).toContainEqual({ value: 'qa', label: 'qa' })
    expect(categoryOptions('insumo', [], spanish)).toEqual([{ value: 'insumo', label: 'Insumo Médico' }])
  })

  it('never repeats a value nor offers an empty one', () => {
    const repeated = [...rows, own('otros', 'Otros'), own('', '')]
    expect(categoryOptions('', repeated, spanish).map(({ value }) => value)).toEqual(['Insumo Médico', 'Otros', 'Resinas finas'])
  })
})

describe('defaultCategory', () => {
  it('is the usual one, unless the clinic changed it for its own', () => {
    expect(defaultCategory(rows)).toBe('insumo')
    expect(defaultCategory([])).toBe('insumo')
    expect(defaultCategory([shared('bioseguridad', 'Bioseguridad'), own('material', 'Material')])).toBe('Bioseguridad')
  })
})
