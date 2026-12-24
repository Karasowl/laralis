import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { untilFreeToLeave } from './leave-page'

const hold = (event: Event) => event.preventDefault()

describe('leaving the page', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => {
    window.removeEventListener('beforeunload', hold)
    vi.useRealTimers()
  })

  it('does not wait when nothing holds it', async () => {
    const left = vi.fn()
    void untilFreeToLeave().then(left)
    await vi.advanceTimersByTimeAsync(0)
    expect(left).toHaveBeenCalledOnce()
  })

  it('goes on after ten seconds, because the session may never finish renewing', async () => {
    window.addEventListener('beforeunload', hold)
    const left = vi.fn()
    void untilFreeToLeave().then(left)
    await vi.advanceTimersByTimeAsync(9_000)
    expect(left).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1_500)
    expect(left).toHaveBeenCalledOnce()
  })
})
