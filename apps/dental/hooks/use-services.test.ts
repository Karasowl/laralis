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
vi.mock('./use-swr-crud', () => ({ useSwrCrud: () => crud }))

import { useServices, type Service } from './use-services'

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
})
