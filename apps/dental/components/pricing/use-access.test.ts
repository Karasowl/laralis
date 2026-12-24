import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useAccess } from './use-access'

const readAs = async (answer: () => Promise<Response>) => {
  vi.stubGlobal('fetch', vi.fn(answer))
  const { result } = renderHook(() => useAccess())
  expect(result.current.loading).toBe(true)
  expect(result.current.allowed('services.view')).toBe(false)
  await waitFor(() => expect(result.current.loading).toBe(false))
  return result.current.allowed
}
const role = (clinicRole: string, permissions: object) => async () =>
  new Response(JSON.stringify({ workspaceRole: null, clinicRole, permissions }))

describe('useAccess', () => {
  it('follows the role of the person', async () => {
    const allowed = await readAs(role('viewer', { 'services.view': true, 'services.edit': false }))
    expect(['services.view', 'services.edit', 'services.delete'].map((permission) => allowed(permission as never))).toEqual([true, false, false])
  })

  it('does not deny the screen to its owner when the signal drops or the server fails', async () => {
    expect((await readAs(async () => { throw new TypeError('Failed to fetch') }))('services.view')).toBe(true)
    expect((await readAs(async () => new Response('{"error":"x"}', { status: 500 })))('services.edit')).toBe(true)
  })
})
