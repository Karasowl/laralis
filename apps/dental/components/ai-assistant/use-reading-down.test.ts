import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useReadingDown } from './use-reading-down'

const scrollTo = (y: number) => act(() => {
  vi.stubGlobal('scrollY', y)
  window.dispatchEvent(new Event('scroll'))
})

beforeEach(() => {
  vi.stubGlobal('scrollY', 0)
  vi.stubGlobal('innerHeight', 800)
  Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 3000 })
})

it('gets out of the way going down, and comes back going up or at the end', () => {
  const { result } = renderHook(() => useReadingDown())
  scrollTo(300)
  expect(result.current).toBe(true)
  scrollTo(290)
  expect(result.current).toBe(true)
  scrollTo(250)
  expect(result.current).toBe(false)
  scrollTo(900)
  expect(result.current).toBe(true)
  scrollTo(2190)
  expect(result.current).toBe(false)
  scrollTo(0)
  expect(result.current).toBe(false)
})
