import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useCategories } from '@/hooks/use-categories'
import { useSupplyCategories } from './use-supply-categories'

vi.mock('@/hooks/use-categories')
vi.mock('next-intl', () => {
  const t = Object.assign((key: string) => key, { has: () => true })
  return { useTranslations: () => t }
})

const row = { id: 'supply', name: 'insumo', is_system: true }

it.each([
  ['they could not be read', { error: 'Service Unavailable' }, true],
  ['they are being read again after that', { error: 'Service Unavailable', loading: true }, false],
  ['the clinic has none', {}, false],
  ['only the last reading failed and the ones from before are still here', { error: 'Service Unavailable', categories: [row] }, false],
])('tells a failed reading from an empty list: %s', (_case, answer, failed) => {
  const refresh = vi.fn()
  vi.mocked(useCategories).mockReturnValue({ categories: [], loading: false, error: null, refresh, ...answer } as never)
  const { result } = renderHook(() => useSupplyCategories())
  expect(result.current.failed).toBe(failed)
  expect(result.current.retry).toBe(refresh)
})
