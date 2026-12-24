import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useBookingStep, type BookingStep } from './use-booking-step'

const start = (furthest: BookingStep = 'info') =>
  renderHook(({ last }) => useBookingStep(last), { initialProps: { last: furthest } })

afterEach(() => vi.restoreAllMocks())

describe('useBookingStep', () => {
  it('starts over after a reload, even if the browser remembers a later step', () => {
    window.history.replaceState({ bookingStep: 'info', keptByTheRouter: true }, '')
    const { result } = start()
    expect(result.current.step).toBe('service')
    expect(window.history.state).toEqual({ bookingStep: 'service', keptByTheRouter: true })
  })

  it('never shows a step that is missing something', () => {
    const { result, rerender } = start('info')
    act(() => result.current.goTo('info'))
    expect(result.current.step).toBe('info')
    rerender({ last: 'datetime' })
    expect(result.current.step).toBe('datetime')
  })

  it('goes back one step on a double touch, instead of leaving the page', async () => {
    const go = vi.spyOn(window.history, 'go')
    const { result } = start()
    act(() => result.current.goTo('datetime'))
    act(() => result.current.goTo('info'))
    act(() => {
      result.current.goBackFrom('info')
      result.current.goBackFrom('info')
    })
    await waitFor(() => expect(result.current.step).toBe('datetime'))
    expect(go).toHaveBeenCalledTimes(1)
  })

  it('stays when the person already went back with the button of the phone', async () => {
    const { result } = start()
    act(() => result.current.goTo('datetime'))
    act(() => result.current.goTo('info'))
    act(() => window.history.back())
    await waitFor(() => expect(result.current.step).toBe('datetime'))

    const go = vi.spyOn(window.history, 'go')
    act(() => result.current.goBackFrom('info'))
    expect(go).not.toHaveBeenCalled()
  })

  describe('when the browser is on a step that is missing something', () => {
    // The time was refused and the person went forward again: the entry says info, the screen says datetime
    const startAhead = () => {
      const hook = start('info')
      act(() => hook.result.current.goTo('datetime'))
      act(() => hook.result.current.goTo('info'))
      hook.rerender({ last: 'datetime' })
      expect(hook.result.current.step).toBe('datetime')
      return hook
    }

    it('still goes back to the step before the one on the screen', async () => {
      const { result } = startAhead()
      act(() => result.current.goBackFrom('datetime'))
      await waitFor(() => expect(result.current.step).toBe('service'))
    })

    it('does not need to go back twice after choosing again', async () => {
      const { result, rerender } = startAhead()
      act(() => result.current.goTo('info'))
      rerender({ last: 'info' })
      expect(result.current.step).toBe('info')

      act(() => result.current.goBackFrom('info'))
      await waitFor(() => expect(result.current.step).toBe('datetime'))
    })
  })
})
