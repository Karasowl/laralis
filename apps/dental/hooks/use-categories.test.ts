import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('sonner', () => ({ toast }))
vi.mock('next-intl', () => {
  const t = (key: string) => key
  return { useTranslations: () => t }
})

import { useCategories } from './use-categories'

const refused = { error: 'Ya existe la categoría Otros' }
let answer: () => Promise<Response>
const requests: string[] = []

beforeEach(() => {
  requests.length = 0
  toast.success.mockClear()
  toast.error.mockClear()
  answer = async () => Response.json({ data: {} })
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    requests.push(`${method} ${url}`)
    return method === 'GET' ? Promise.resolve(Response.json({ data: [{ id: 'c1', name: 'otros' }] })) : answer()
  }))
})

async function load() {
  const { result } = renderHook(() => useCategories('supplies'))
  await waitFor(() => expect(result.current.categories).toHaveLength(1))
  requests.length = 0
  return {
    create: () => act(() => result.current.createCategory('Resinas')),
    rename: () => act(() => result.current.updateCategory('c1', 'Resinas')),
    remove: () => act(() => result.current.deleteCategory('c1')),
  }
}

describe('useCategories', () => {
  it('reads the list again after every change', async () => {
    const { create, rename, remove } = await load()
    expect([await create(), await rename(), await remove()]).toEqual([true, true, true])
    const list = 'GET /api/categories?type=supplies&active=true'
    expect(requests).toEqual([
      'POST /api/categories?type=supplies', list,
      'PUT /api/categories/c1?type=supplies', list,
      'DELETE /api/categories/c1?type=supplies', list,
    ])
    // The dialog itself tells about the other two
    expect(toast.success.mock.calls).toEqual([['services.categoryCreated']])
  })

  it.each(['create', 'rename', 'remove'] as const)('says why the server refused to %s a category', async (change) => {
    answer = async () => Response.json(refused, { status: 409 })
    const actions = await load()
    expect(await actions[change]()).toBe(false)
    expect(toast.error.mock.calls).toEqual([[refused.error]])
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('answers in the language of the person when there is no connection', async () => {
    answer = () => Promise.reject(new TypeError('Failed to fetch'))
    const { create } = await load()
    expect(await create()).toBe(false)
    expect(toast.error.mock.calls).toEqual([['services.categoryError']])
  })
})
