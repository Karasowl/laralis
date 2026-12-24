import { describe, expect, it } from 'vitest'
import type { CategoryRow } from '@/hooks/use-categories'
import { categoryNamer, groupByCategory } from './category-breakdown'

const shared = (name: string, display_name: string): CategoryRow => ({ id: name, name, display_name, is_system: true, clinic_id: null })
const rows = [
  shared('rent', 'Alquiler'),
  shared('salaries', 'Salarios'),
  shared('taxes', 'Impuestos'),
  { id: 'own', name: 'cafeteria', display_name: 'Cafetería', is_system: false, clinic_id: 'a' },
]
const texts: Record<string, Record<string, string>> = {
  es: { rent: 'Renta', salaries: 'Salarios' },
  en: { rent: 'Rent', salaries: 'Salaries' },
}
const namesIn = (locale: string) => categoryNamer(rows, locale, (code) => texts[locale][code] ?? code)

describe('categoryNamer', () => {
  it('reads the code and the name of a shared category as the same one, with the word that the selector offers', () => {
    const nameOf = namesIn('es')
    expect(['rent', 'Alquiler', 'salaries', 'Salarios', 'taxes'].map(nameOf)).toEqual(['Alquiler', 'Alquiler', 'Salarios', 'Salarios', 'Impuestos'])
  })

  it('translates the shared ones and leaves the ones of the clinic as they were written', () => {
    const nameOf = namesIn('en')
    expect(['rent', 'Alquiler', 'Salarios', 'Impuestos', 'Cafetería', 'Ortodoncia'].map(nameOf))
      .toEqual(['Rent', 'Rent', 'Salaries', 'Impuestos', 'Cafetería', 'Ortodoncia'])
  })

  it('still has a name for the old codes while the categories do not arrive', () => {
    const nameOf = categoryNamer([], 'es', (code) => texts.es[code] ?? code)
    expect(['rent', 'Alquiler'].map(nameOf)).toEqual(['Renta', 'Alquiler'])
  })
})

describe('groupByCategory', () => {
  it('joins the costs that show the same name, stored as a code or as a text', () => {
    const lines = groupByCategory([
      { category: 'salaries', amount_cents: 1200000 },
      { category: 'rent', amount_cents: 1850000 },
      { category: 'Alquiler', amount_cents: 100000 },
      { category: 'Salarios', amount_cents: 300000 },
      { category: 'salarios ', amount_cents: 50000 },
    ], namesIn('es'))
    expect(lines.map((line) => [line.label, line.totalCents])).toEqual([
      ['Alquiler', 1950000],
      ['Salarios', 1550000],
    ])
  })

  it('leaves out the categories without amount', () => {
    expect(groupByCategory([{ category: 'rent', amount_cents: 0 }], namesIn('es'))).toEqual([])
    expect(groupByCategory([], namesIn('es'))).toEqual([])
  })
})
