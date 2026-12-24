import { act, renderHook, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TreatmentDialogTarget } from './TreatmentDialog'
import { useDialogFromAddress } from './use-dialog-from-address'

const treatment = { id: 't1', notes: 'Alérgica al látex' }
let answer = (_response: Response) => {}

function openAddress(query: string) {
  window.history.replaceState(null, '', `/treatments?${query}`)
  return renderHook(() => {
    const [target, setTarget] = useState<TreatmentDialogTarget | null>(null)
    useDialogFromAddress('c1', setTarget)
    return { target, setTarget }
  })
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { answer = resolve })))
})
afterEach(() => vi.unstubAllGlobals())

describe('the window that the calendar opens through the address', () => {
  it('shows the appointment that was touched, and leaves the rest of the address', async () => {
    const { result } = openAddress('edit=t1&status=pending')
    expect(fetch).toHaveBeenCalledWith('/api/treatments/t1?clinicId=c1')
    expect(window.location.search).toBe('?status=pending')

    answer(new Response(JSON.stringify({ data: treatment })))
    await waitFor(() => expect(result.current.target).toEqual({ kind: 'edit', treatment }))
  })

  it('leaves alone the window that was opened while the appointment was on its way', async () => {
    const { result } = openAddress('edit=t1')
    const writing: TreatmentDialogTarget = { kind: 'create', values: { patient_id: 'p2' } }
    act(() => result.current.setTarget(writing))

    await act(async () => answer(new Response(JSON.stringify({ data: treatment }))))
    await act(async () => {})
    expect(result.current.target).toBe(writing)
  })

  it('starts a new appointment at the hour that was touched', () => {
    const { result } = openAddress('create=true&date=2027-01-15&time=10:30')

    expect(result.current.target).toEqual({
      kind: 'create',
      values: { patient_id: '', treatment_date: '2027-01-15', treatment_time: '10:30' },
    })
    expect(fetch).not.toHaveBeenCalled()
  })
})
