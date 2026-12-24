import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const toast = vi.hoisted(() => ({ loading: vi.fn(() => 'notice'), error: vi.fn(), dismiss: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

import { useLateWindows } from './use-late-windows'

const WINDOWS = { Form: () => null }
const failure = new Error('Loading chunk 1 failed')
const download = vi.fn<() => Promise<typeof WINDOWS>>()
const onFail = vi.fn()

const LOADING = { isListShown: false, isAsked: false }
const SHOWN = { isListShown: true, isAsked: false }
const ASKED = { isListShown: true, isAsked: true }

const start = (initialProps: typeof LOADING) =>
  renderHook((state: typeof LOADING) => useLateWindows(download, { ...state, onFail }), { initialProps })
/** Whatever was on its way has come, or failed */
const settle = () => act(async () => { await Promise.resolve() })

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  download.mockReset().mockResolvedValue(WINDOWS)
})
afterEach(() => vi.useRealTimers())

describe('the windows of a list', () => {
  it('leave the way free until the list is on screen, and then come by themselves', async () => {
    const { result, rerender } = start(LOADING)
    await settle()
    expect(download).not.toHaveBeenCalled()

    rerender(SHOWN)
    await settle()
    expect(result.current).toBe(WINDOWS)
    expect(download).toHaveBeenCalledTimes(1)
  })

  it('come before the list when somebody asks for one', async () => {
    const { result, rerender } = start(LOADING)
    rerender({ ...LOADING, isAsked: true })
    await settle()
    expect(result.current).toBe(WINDOWS)
  })

  it('say nothing when they could not come and nobody asked, and come when somebody does', async () => {
    download.mockRejectedValueOnce(failure)
    const { result, rerender } = start(SHOWN)
    await settle()
    expect(result.current).toBeNull()
    expect(toast.error).not.toHaveBeenCalled()

    rerender(ASKED)
    await settle()
    expect(result.current).toBe(WINDOWS)
    expect(onFail).not.toHaveBeenCalled()
  })

  it('say it when the one that was asked for could not come, and can be asked for again', async () => {
    download.mockRejectedValue(failure)
    const { result, rerender } = start(ASKED)
    await settle()
    expect(toast.error).toHaveBeenCalledWith('couldNotLoad')
    expect(onFail).toHaveBeenCalledTimes(1)

    rerender(SHOWN)
    await settle()
    expect(toast.error).toHaveBeenCalledTimes(1)

    download.mockResolvedValue(WINDOWS)
    rerender(ASKED)
    await settle()
    expect(result.current).toBe(WINDOWS)
  })

  it('say it once when it was asked for with them on their way', async () => {
    let fail: (reason: Error) => void = () => {}
    download.mockImplementation(() => new Promise((_resolve, reject) => { fail = reject }))
    const { rerender } = start(SHOWN)
    const failFirst = fail
    rerender(ASKED)
    failFirst(failure)
    fail(failure)
    await settle()
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(onFail).toHaveBeenCalledTimes(1)
  })

  it('show that they are coming only when it takes a while', async () => {
    let arrive: (windows: typeof WINDOWS) => void = () => {}
    download.mockImplementation(() => new Promise((resolve) => { arrive = resolve }))
    start(ASKED)
    act(() => { vi.advanceTimersByTime(200) })
    expect(toast.loading).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(200) })
    expect(toast.loading).toHaveBeenCalledWith('loading')

    arrive(WINDOWS)
    await settle()
    expect(toast.dismiss).toHaveBeenCalledWith('notice')
  })

  it('do not speak once the person left', async () => {
    download.mockRejectedValue(failure)
    start(ASKED).unmount()
    await settle()
    act(() => { vi.advanceTimersByTime(1000) })
    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.loading).not.toHaveBeenCalled()
    // Without a notice of its own it would take away the ones of others
    expect(toast.dismiss).not.toHaveBeenCalled()
  })
})
