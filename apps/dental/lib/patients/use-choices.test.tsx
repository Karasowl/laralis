import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useChoices } from './use-choices'

let clinicId = 'centro'
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: clinicId } }) }))

let answer: (clinic: string | null) => Promise<Response>
const fetchMock = vi.fn((address: string) => answer(new URL(address, 'http://localhost').searchParams.get('clinicId')))

beforeEach(() => {
  clinicId = 'centro'
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})

// The app keeps the answer before on screen while another one arrives
const wrapper = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, keepPreviousData: true }}>{children}</SWRConfig>
)

describe('what a form offers to choose from', () => {
  it('never is of the clinic that was open before', async () => {
    answer = async (clinic) => new Response(JSON.stringify({ data: [{ id: `paciente-de-${clinic}` }] }))
    const { result, rerender } = renderHook(() => useChoices<{ id: string }>('/api/patients'), { wrapper })
    await waitFor(() => expect(result.current.rows).toEqual([{ id: 'paciente-de-centro' }]))

    let arrive = (_response: Response) => {}
    answer = () => new Promise((resolve) => { arrive = resolve })
    clinicId = 'norte'
    rerender()
    expect(result.current.rows).toEqual([])
    expect(result.current.loading).toBe(true)

    arrive(new Response(JSON.stringify({ data: [{ id: 'paciente-de-norte' }] })))
    await waitFor(() => expect(result.current.rows).toEqual([{ id: 'paciente-de-norte' }]))
  })

  it('is not asked for when nobody needs it', () => {
    renderHook(() => useChoices('/api/patients', false), { wrapper })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
