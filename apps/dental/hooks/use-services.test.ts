import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const crud = vi.hoisted(() => ({
  items: [],
  response: {},
  loading: false,
  refresh: vi.fn(async () => {}),
  handleCreate: vi.fn(),
  handleUpdate: vi.fn(),
  handleDelete: vi.fn(),
}))
const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('./use-swr-crud', () => ({ useSwrCrud: () => crud }))
vi.mock('sonner', () => ({ toast }))
vi.mock('next-intl', () => {
  const t = (key: string, values?: Record<string, unknown>) => [key, ...Object.values(values ?? {})].join(' ')
  return { useTranslations: () => t }
})

import { useServices, type Service, type ServiceDiscount } from './use-services'

const service = { id: 'crown', clinic_id: 'A', name: 'Corona' } as Service

describe('useServices', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads the list again after a failure, because the change may have arrived without its answer', async () => {
    const { result } = renderHook(() => useServices())
    const { createService, updateService, deleteService } = result.current
    const changes: Array<[typeof crud.handleCreate, () => Promise<boolean>]> = [
      [crud.handleCreate, () => createService({ name: 'Corona' })],
      [crud.handleUpdate, () => updateService(service, { name: 'Corona' })],
      [crud.handleDelete, () => deleteService(service)],
    ]
    for (const [handler, change] of changes) {
      crud.refresh.mockClear()
      handler.mockResolvedValueOnce(true)
      await act(async () => expect(await change()).toBe(true))
      expect(crud.refresh).not.toHaveBeenCalled()

      handler.mockResolvedValueOnce(false)
      await act(async () => expect(await change()).toBe(false))
      expect(crud.refresh).toHaveBeenCalledOnce()
    }
  })

  describe('discount of all the services', () => {
    const named = (id: string, discount_type: Service['discount_type'], discount_value: Service['discount_value']) =>
      ({ ...service, id, name: id, discount_type, discount_value }) as Service
    const all = [
      named('cleaning', 'none', 0),
      named('filling', 'percentage', 10),
      named('old', null, null),
      named('extraction', 'fixed', '150'),
      named('nothing-off', 'percentage', 0),
      { ...named('archived', 'none', 0), is_active: false },
      { ...named('archived-discount', 'percentage', 10), is_active: false },
    ]
    const apply = async (discount: ServiceDiscount, answer = { ok: true }) => {
      const send = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => answer as Response)
      vi.stubGlobal('fetch', send)
      const { result } = renderHook(() => useServices())
      const done = await act(async () => result.current.applyDiscountToAll(all, discount))
      vi.unstubAllGlobals()
      const saved = send.mock.calls.map(([url]) => url.replace('/api/services/', ''))
      return { done, saved, bodies: send.mock.calls.map(([, init]) => JSON.parse(String(init.body))) }
    }

    it('is taken off only the ones that have it, which are the ones that the window announces', async () => {
      const { done, saved, bodies } = await apply({ type: 'none', value: 0 })
      expect(done).toBe(true)
      expect(saved).toEqual(['filling', 'extraction'])
      expect(bodies[0]).toEqual({ discount_type: 'none', discount_value: 0, discount_reason: null, clinic_id: 'A' })
      expect(toast.success).toHaveBeenCalledWith('discount_applied 2')
    })

    it('names only the ones that kept it when it could not be taken off', async () => {
      const { done } = await apply({ type: 'none', value: 0 }, { ok: false })
      expect(done).toBe(false)
      expect(toast.error).toHaveBeenCalledWith('errors.discount_some 2 filling, extraction')
      expect(toast.success).not.toHaveBeenCalled()
    })

    it('is applied to the ones without a discount, and respects the ones that somebody put by hand', async () => {
      const { saved, bodies } = await apply({ type: 'percentage', value: 15 })
      expect(saved).toEqual(['cleaning', 'old', 'nothing-off'])
      expect(bodies[0]).toEqual({
        discount_type: 'percentage', discount_value: 15, discount_reason: null, discount_is_general: true, clinic_id: 'A',
      })
      expect(toast.success).toHaveBeenCalledWith('discount_applied 3')
    })

    it('changes the one that it had put in all of them before', async () => {
      all[1].discount_is_general = true
      const { saved } = await apply({ type: 'percentage', value: 15 })
      expect(saved).toEqual(['cleaning', 'filling', 'old', 'nothing-off'])
      expect((await apply({ type: 'none', value: 0 })).saved).toEqual(['filling', 'extraction'])
    })
  })
})
