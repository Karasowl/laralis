import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reloadOnFailure, useDialogSave } from './use-dialog-save'

const onSave = vi.fn<(changes: { name: string }, newId?: string) => Promise<boolean>>()
const onClose = vi.fn()

const openDialog = () => renderHook(({ open }) => useDialogSave(open, onSave, onClose), { initialProps: { open: true } })
const sentIds = () => onSave.mock.calls.map(([, id]) => id)

beforeEach(() => {
  onClose.mockReset()
  onSave.mockReset().mockResolvedValue(true)
})

describe('useDialogSave', () => {
  it('closes the dialog only when it was saved', async () => {
    const { result } = openDialog()
    onSave.mockResolvedValueOnce(false)
    await act(() => result.current({ name: 'Sillón' }))
    expect(onClose).not.toHaveBeenCalled()
    await act(() => result.current({ name: 'Sillón' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('repeats the id when the same is saved again, so the server does not store it twice', async () => {
    const { result } = openDialog()
    onSave.mockResolvedValue(false)
    await act(() => result.current({ name: 'Sillón' }))
    await act(() => result.current({ name: 'Sillón' }))
    await act(() => result.current({ name: 'Sillón azul' }))
    const [first, second, corrected] = sentIds()
    expect(first).toMatch(/^[0-9a-f-]{36}$/)
    expect(second).toBe(first)
    expect(corrected).not.toBe(first)
  })

  it('gives another id to an equal item that is added later', async () => {
    const { result, rerender } = openDialog()
    await act(() => result.current({ name: 'Sillón' }))
    rerender({ open: false })
    rerender({ open: true })
    await act(() => result.current({ name: 'Sillón' }))
    expect(new Set(sentIds()).size).toBe(2)
  })

  it('does not close the next form when a slow save of the previous one ends', async () => {
    let finish: (saved: boolean) => void = () => {}
    onSave.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    const { result, rerender } = openDialog()
    const saving = result.current({ name: 'Sillón' })
    rerender({ open: false })
    rerender({ open: true })
    await act(async () => { finish(true); await saving })
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('reloadOnFailure', () => {
  it('reads the list again when the change failed, because it may have arrived without its answer', async () => {
    const reload = vi.fn(async () => {})
    expect(await reloadOnFailure(Promise.resolve(true), reload)).toBe(true)
    expect(reload).not.toHaveBeenCalled()
    expect(await reloadOnFailure(Promise.resolve(false), reload)).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
