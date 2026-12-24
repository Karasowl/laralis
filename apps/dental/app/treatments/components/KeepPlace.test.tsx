import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KeepPlace } from './KeepPlace'

const scrollTo = vi.fn()
const scrollOf = (y: number) => {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
  act(() => {
    window.dispatchEvent(new Event('scroll'))
    vi.runAllTimers()
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  scrollTo.mockClear()
  vi.stubGlobal('scrollTo', scrollTo)
  // What the router keeps there has to survive
  window.history.replaceState({ __NA: true }, '')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('KeepPlace', () => {
  it('goes back to the row the person left from, once the rows are there', () => {
    const first = render(<KeepPlace ready />)
    expect(scrollTo).not.toHaveBeenCalled()
    scrollOf(2100)
    first.unmount()
    expect(window.history.state).toMatchObject({ __NA: true })

    const back = render(<KeepPlace ready={false} />)
    // The browser tries to go back on its own and only gets as far as the page is long
    scrollOf(700)
    expect(scrollTo).not.toHaveBeenCalled()
    back.rerender(<KeepPlace ready />)
    expect(scrollTo).toHaveBeenCalledWith({ top: 2100, behavior: 'instant' })
  })

  it('moves the person only on arrival, not every time the list is loaded again', () => {
    window.history.replaceState({ listPlace: 900 }, '')
    const { rerender } = render(<KeepPlace ready />)
    rerender(<KeepPlace ready={false} />)
    rerender(<KeepPlace ready />)
    expect(scrollTo).toHaveBeenCalledTimes(1)
  })

  it('starts at the top when the list is opened from the menu', () => {
    render(<KeepPlace ready />)
    expect(scrollTo).not.toHaveBeenCalled()
  })
})
