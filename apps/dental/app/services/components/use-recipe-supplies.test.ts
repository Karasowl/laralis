import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useClinicSupplies } from './use-recipe-supplies'

const supplies = [{ id: 's1', name: 'Resina' }]
const request = vi.fn(async (_address: string) => new Response(JSON.stringify({ data: supplies })))

beforeEach(() => {
  request.mockClear()
  vi.stubGlobal('fetch', request)
})

describe('useClinicSupplies', () => {
  it('does not ask for the supplies when the person can only look at the services', async () => {
    const { result } = renderHook(() => useClinicSupplies('clinic-1', false))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(result.current).toEqual([])
    expect(request).not.toHaveBeenCalled()
  })

  it('brings the supplies of the clinic to whoever can put them in a service', async () => {
    const { result } = renderHook(() => useClinicSupplies('clinic-2', true))
    await waitFor(() => expect(result.current).toEqual(supplies))
    expect(request.mock.calls.map(([address]) => address)).toEqual(['/api/supplies?clinicId=clinic-2'])
  })
})
