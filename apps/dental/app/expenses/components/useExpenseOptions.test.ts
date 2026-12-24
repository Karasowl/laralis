import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useApi } from '@/hooks/use-api'
import { useCategories } from '@/hooks/use-categories'
import { useExpenseOptions } from './useExpenseOptions'

const language = vi.hoisted(() => ({ current: 'es' }))
const access = vi.hoisted(() => ({ allowed: true }))
vi.mock('next-intl', () => {
  const t = (key: string) => key
  return { useTranslations: () => t, useLocale: () => language.current }
})
vi.mock('@/components/pricing/use-access', () => ({ useAccess: () => ({ loading: false, allowed: () => access.allowed }) }))
vi.mock('@/hooks/use-api')
vi.mock('@/hooks/use-categories')

const rent = { id: 'rent', clinic_id: null, name: 'rent', display_name: 'Alquiler', is_system: true }
const others = { id: 'others', clinic_id: null, name: 'otros', display_name: 'Otros', is_system: true }

/** Every list of the form arrives, and each test says how the one it looks at does */
const answers = {
  categories: {} as Record<string, object>,
  lists: {} as Record<string, object>,
}

beforeEach(() => {
  language.current = 'es'
  access.allowed = true
  answers.categories = { expenses: { categories: [others] }, fixed_costs: { categories: [rent] } }
  answers.lists = {
    supplies: { data: { data: [{ id: 'gloves', name: 'Guantes' }] } },
    marketing: { data: { data: [{ id: 'spring', name: 'Primavera', platform: { display_name: 'Facebook' } }] } },
    'fixed-costs': {
      data: { data: [{ id: 'a', concept: 'Renta del consultorio', category: 'rent' }, { id: 'b', concept: 'Bodega', category: 'Alquiler' }] },
    },
  }
  vi.mocked(useCategories).mockImplementation((type) =>
    ({ categories: [], loading: false, error: null, refresh: vi.fn(), ...answers.categories[type] }) as never)
  vi.mocked(useApi).mockImplementation((endpoint) =>
    ({ data: null, loading: false, error: null, get: vi.fn(), ...answers.lists[endpoint?.match(/api\/([\w-]+)/)?.[1] ?? ''] }) as never)
})

const options = () => renderHook(() => useExpenseOptions({ clinicId: 'norte' })).result.current
const fixedCosts = () => options().fixedCostOptions.slice(1).map(({ label }) => label)

describe('the fixed costs that an expense can be linked to', () => {
  it('have the category that the screen of Fixed costs shows, stored as its code or as its name', () => {
    expect(fixedCosts()).toEqual(['Renta del consultorio (Alquiler)', 'Bodega (Alquiler)'])
  })

  it('have it in the language of the person', () => {
    language.current = 'en'
    const translated = 'fixedCosts.categories.rent'
    expect(fixedCosts()).toEqual([`Renta del consultorio (${translated})`, `Bodega (${translated})`])
  })

  it('keep a name for the old codes while the categories do not arrive', () => {
    answers.categories.fixed_costs = {}
    expect(fixedCosts()).toEqual(['Renta del consultorio (fixedCosts.categories.rent)', 'Bodega (Alquiler)'])
  })
})

describe('the lists that could not be read', () => {
  it.each([
    ['categories', () => answers.categories, 'expenses', 'refresh'],
    ['supplies', () => answers.lists, 'supplies', 'get'],
    ['fixedCosts', () => answers.lists, 'fixed-costs', 'get'],
    ['campaigns', () => answers.lists, 'marketing', 'get'],
  ] as const)('are told from the empty ones, with the way to ask for them again: %s', (list, from, source, ask) => {
    expect(options().failedLists).toEqual({})

    const again = vi.fn()
    from()[source] = { error: 'Service Unavailable', [ask]: again }
    expect(options().failedLists).toEqual({ [list]: again })

    // While it is read again there is nothing to say
    from()[source] = { error: 'Service Unavailable', loading: true, [ask]: again }
    expect(options().failedLists).toEqual({})
    // The clinic has none
    from()[source] = { data: { data: [] } }
    expect(options().failedLists).toEqual({})
  })

  it('do not count when only the last reading failed and the rows from before are still here', () => {
    answers.categories.expenses = { categories: [others], error: 'Service Unavailable' }
    expect(options().failedLists).toEqual({})
  })
})

describe('the lists of the form', () => {
  const asked = () => vi.mocked(useApi).mock.calls.map(([endpoint]) => endpoint)

  it('are the ones of the clinic that is open', () => {
    expect(options().campaignOptions.map(({ label }) => label)).toEqual(['form.fields.noCampaign', 'Primavera (Facebook)'])
    expect(options().supplyOptions.map(({ label }) => label)).toEqual(['form.fields.relatedSupplyNone', 'Guantes'])
    expect(asked().filter((endpoint) => !endpoint?.includes('clinicId=norte'))).toEqual([])
  })

  it('are not asked for when the person has no access to them', () => {
    vi.mocked(useApi).mockClear()
    access.allowed = false
    options()
    expect(asked()).toEqual([null, null, null])
  })
})
