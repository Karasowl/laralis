import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useItemDialog } from './use-item-dialog'

const CHAIR = { id: 'chair' }

describe('useItemDialog', () => {
  it('keeps the item while it closes, so its texts do not change on the way out', () => {
    const { result } = renderHook(() => useItemDialog<typeof CHAIR>())
    act(() => result.current.show(CHAIR))
    expect(result.current).toMatchObject({ open: true, item: CHAIR })
    act(() => result.current.hide())
    expect(result.current).toMatchObject({ open: false, item: CHAIR })
  })

  it('confirms once with a double click, whose second click arrives while it closes', async () => {
    const remove = vi.fn(async () => true)
    const { result } = renderHook(() => useItemDialog<typeof CHAIR>())
    act(() => result.current.show(CHAIR))
    await act(async () => {
      void result.current.confirm(remove)()
      result.current.hide()
    })
    await act(() => result.current.confirm(remove)())
    expect(remove).toHaveBeenCalledTimes(1)
    expect(remove).toHaveBeenCalledWith(CHAIR)
  })
})
