import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KeepPlace } from './KeepPlace'

/** How far the page can be scrolled, which grows when the rows are drawn */
let end = 0
const scrollTo = vi.fn()
const moveTo = (y: number) => Object.defineProperty(window, 'scrollY', { value: Math.min(y, end), configurable: true })
const nextFrames = () => act(() => { vi.advanceTimersByTime(50) })

beforeEach(() => {
  vi.useFakeTimers()
  end = 5000
  moveTo(0)
  scrollTo.mockReset().mockImplementation(({ top }) => moveTo(top))
  vi.stubGlobal('scrollTo', scrollTo)
  Object.defineProperty(document.documentElement, 'scrollHeight', { get: () => end + 800, configurable: true })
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
    moveTo(2100)
    fireEvent.click(document.body)
    first.unmount()
    expect(window.history.state).toMatchObject({ __NA: true })
    expect(scrollTo).not.toHaveBeenCalled()

    moveTo(0)
    const back = render(<KeepPlace ready={false} />)
    nextFrames()
    expect(scrollTo).not.toHaveBeenCalled()
    back.rerender(<KeepPlace ready />)
    expect(window.scrollY).toBe(2100)
  })

  it('waits for the cards of a phone, which are drawn one step after the data arrives', () => {
    window.history.replaceState({ listPlace: 4000 }, '')
    end = 700
    render(<KeepPlace ready />)
    expect(window.scrollY).toBe(700)
    end = 9000
    nextFrames()
    expect(window.scrollY).toBe(4000)
  })

  it('lets the person move when the list is shorter than it was', () => {
    window.history.replaceState({ listPlace: 4000 }, '')
    end = 700
    render(<KeepPlace ready />)
    nextFrames()
    moveTo(100)
    nextFrames()
    expect(window.scrollY).toBe(100)
  })

  it('moves the person only on arrival, not every time the list is loaded again', () => {
    window.history.replaceState({ listPlace: 900 }, '')
    const { rerender } = render(<KeepPlace ready />)
    moveTo(300)
    rerender(<KeepPlace ready={false} />)
    rerender(<KeepPlace ready />)
    nextFrames()
    expect(window.scrollY).toBe(300)
  })

  it('starts at the top when the list is opened from the menu', () => {
    render(<KeepPlace ready />)
    nextFrames()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('stays in the same place when the page is loaded again', () => {
    render(<KeepPlace ready />)
    moveTo(1500)
    window.dispatchEvent(new Event('pagehide'))
    expect(window.history.state).toMatchObject({ listPlace: 1500 })
  })
})
