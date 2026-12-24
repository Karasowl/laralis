import { createElement, type ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('sonner', () => ({ toast }))
vi.mock('next-intl', () => {
  const t = (key: string) => key
  return { useTranslations: () => t }
})

const workspace = vi.hoisted(() => ({ currentClinic: null as { id: string } | null }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => workspace }))

import { useCategories } from './use-categories'

const refused = { error: 'Ya existe la categoría Otros' }
const lost = () => Promise.reject(new TypeError('Failed to fetch'))
let answer: () => Promise<Response>
let readList: () => Promise<Response>
const requests: string[] = []

beforeEach(() => {
  workspace.currentClinic = { id: 'norte' }
  document.cookie = 'clinicId=norte; path=/'
  requests.length = 0
  toast.success.mockClear()
  toast.error.mockClear()
  answer = async () => Response.json({ data: {} })
  readList = async () => Response.json({ data: [{ id: 'c1', name: 'otros' }] })
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    requests.push(`${method} ${url}`)
    return method === 'GET' ? readList() : answer()
  }))
})

// Each test starts with nothing remembered
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(SWRConfig, { value: { provider: () => new Map() } }, children)
const open = () => renderHook(() => useCategories('supplies'), { wrapper })

async function load() {
  const { result } = open()
  await waitFor(() => expect(result.current.categories).toHaveLength(1))
  requests.length = 0
  return {
    names: () => result.current.categories.map((row) => row.name),
    create: () => act(() => result.current.createCategory('Resinas')),
    rename: () => act(() => result.current.updateCategory('c1', 'Resinas')),
    remove: () => act(() => result.current.deleteCategory('c1')),
  }
}

describe('useCategories', () => {
  it('reads the list again after every change', async () => {
    const { create, rename, remove } = await load()
    expect([await create(), await rename(), await remove()]).toEqual([true, true, true])
    const list = 'GET /api/categories?type=supplies&clinicId=norte&active=true'
    expect(requests).toEqual([
      'POST /api/categories?type=supplies&clinicId=norte', list,
      'PUT /api/categories/c1?type=supplies&clinicId=norte', list,
      'DELETE /api/categories/c1?type=supplies&clinicId=norte', list,
    ])
    // The dialog itself tells about the other two
    expect(toast.success.mock.calls).toEqual([['services.categoryCreated']])
  })

  it('stays in the clinic of the screen when another tab moves the cookie to another one', async () => {
    const { create } = await load()
    document.cookie = 'clinicId=sur; path=/'
    await create()
    expect(requests.every((request) => request.includes('clinicId=norte'))).toBe(true)
  })

  it('asks once for the list while the screen still finds out its clinic', async () => {
    workspace.currentClinic = null
    const { result, rerender } = open()
    workspace.currentClinic = { id: 'norte' }
    rerender()
    await waitFor(() => expect(result.current.categories).toHaveLength(1))
    expect(requests).toEqual(['GET /api/categories?type=supplies&clinicId=norte&active=true'])
  })

  it.each(['create', 'rename', 'remove'] as const)('says why the server refused to %s a category', async (change) => {
    answer = async () => Response.json(refused, { status: 409 })
    const actions = await load()
    expect(await actions[change]()).toBe(false)
    expect(toast.error.mock.calls).toEqual([[refused.error]])
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('answers in the language of the person when there is no connection, and keeps the list', async () => {
    answer = lost
    const { create, names } = await load()
    readList = lost
    expect(await create()).toBe(false)
    expect(toast.error.mock.calls).toEqual([['services.categoryError']])
    await waitFor(() => expect(requests).toHaveLength(2))
    expect(names()).toEqual(['otros'])
  })

  it('shows a category that was stored although its answer got lost', async () => {
    answer = lost
    const { create, names } = await load()
    readList = async () => Response.json({ data: [{ id: 'c1', name: 'otros' }, { id: 'c2', name: 'resinas' }] })
    await create()
    await waitFor(() => expect(names()).toEqual(['otros', 'resinas']))
  })

  it('reads the list by itself when the signal comes back', async () => {
    readList = lost
    const { result } = open()
    await waitFor(() => expect(result.current.error).toBeTruthy())
    expect(result.current.categories).toEqual([])
    readList = async () => Response.json({ data: [{ id: 'c1', name: 'otros' }] })
    await waitFor(() => {
      window.dispatchEvent(new Event('online'))
      expect(result.current.categories).toHaveLength(1)
    }, { timeout: 5000 })
  })
})
