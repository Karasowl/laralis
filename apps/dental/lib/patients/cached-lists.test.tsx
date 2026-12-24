import { act, renderHook, waitFor } from '@testing-library/react'
import useSWR from 'swr'
import { describe, expect, it } from 'vitest'
import { changeCachedLists, withoutRow, withSavedRow } from './cached-lists'

interface Row {
  id: string
  phone?: string
  activity?: number
}

const rows: Row[] = [{ id: 'p1', phone: '7225550001', activity: 3 }, { id: 'p2' }]
const list = (address: string) =>
  renderHook(() => useSWR(address, async () => ({ data: rows, total: 2 })).data).result

describe('changeCachedLists', () => {
  it('shows a saved change in every open list, and keeps what the answer does not bring', async () => {
    const full = list('/api/patients?clinicId=a')
    const searched = list('/api/patients?clinicId=a&search=x')
    const others = list('/api/patients-archive?clinicId=a')
    await waitFor(() => expect([full, searched, others].every(({ current }) => current)).toBe(true))

    await act(() => changeCachedLists<Row>('/api/patients', (all) => withSavedRow(all, 'p1', { id: 'p1', phone: '' })))

    expect(full.current).toEqual({ data: [{ id: 'p1', phone: '', activity: 3 }, { id: 'p2' }], total: 2 })
    expect(searched.current?.data[0].phone).toBe('')
    expect(others.current?.data[0].phone).toBe('7225550001')
  })

  it('takes out what was deleted', async () => {
    const deleted = list('/api/treatments?clinicId=a')
    await waitFor(() => expect(deleted.current).toBeDefined())

    await act(() => changeCachedLists<Row>('/api/treatments', (all) => withoutRow(all, 'p1')))

    expect(deleted.current?.data).toEqual([{ id: 'p2' }])
  })
})
