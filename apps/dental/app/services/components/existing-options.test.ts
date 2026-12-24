import { describe, expect, it } from 'vitest'
import type { FilterConfig } from '@/components/ui/smart-filters'
import { withExistingOptions } from './existing-options'

const config = (names: string[]): FilterConfig[] => [
  { key: 'category', label: 'Categoría', type: 'multi-select', options: names.map((name) => ({ value: name, label: name })) },
  { key: 'price', label: 'Precio', type: 'number-range' },
]

describe('withExistingOptions', () => {
  it('forgets a category that was renamed or deleted, and keeps the rest of the filters', () => {
    const values = { category: ['Estética', 'Cirugía'], price: { from: '100', to: '' } }
    expect(withExistingOptions(values, config(['Estetica dental', 'Cirugía']))).toEqual({ ...values, category: ['Cirugía'] })
    expect(withExistingOptions(values, config(['Otros']))).toEqual({ ...values, category: [] })
  })

  it('changes nothing while the choices exist, or before any was made', () => {
    const values = { category: ['Cirugía'], price: { from: '100', to: '' } }
    expect(withExistingOptions(values, config(['Cirugía']))).toEqual(values)
    expect(withExistingOptions({}, config(['Cirugía']))).toEqual({})
  })
})
